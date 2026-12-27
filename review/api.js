import init from "sql.js/dist/sql-asm.js";
import { workspace } from "../server/workspace.js";
import { pageService } from "../server/pages.js";
import { draftRoutes } from "../server/drafts.js";
import { mail } from "../server/mail.js";
import { report, clarity } from "../server/integrations.js";
import { loadEdition, check } from "./platform.js";
const name = "aurelium-review";
const status = {
  demo: true,
  review: true,
  site: "Browser preview · ",
  environment: "Review",
};
const ephemeral = new Map();
function temporary() {
  return {
    put(kind, id, value, ttl) {
      ephemeral.set(kind + id, { value, until: Date.now() + ttl });
    },
    get(kind, id) {
      const record = ephemeral.get(kind + id);
      if (record?.until > Date.now()) return record.value;
    },
    drop(kind, id) {
      ephemeral.delete(kind + id);
    },
  };
}
function adapter(raw) {
  return {
    exec(sql) {
      raw.run(sql);
    },
    prepare(sql) {
      return {
        all(...args) {
          const st = raw.prepare(sql);
          try {
            st.bind(args);
            const rows = [];
            while (st.step()) rows.push(st.getAsObject());
            return rows;
          } finally {
            st.free();
          }
        },
        get(...args) {
          return this.all(...args)[0];
        },
        run(...args) {
          raw.run(sql, args);
          return {
            changes: raw.getRowsModified(),
            lastInsertRowid: raw.exec("SELECT last_insert_rowid()")[0]
              .values[0][0],
          };
        },
      };
    },
  };
}
function mount(raw) {
  const s = {
    ...workspace(adapter(raw), true, temporary),
    config: {},
    base: location.origin,
  };
  const site = pageService(s),
    email = mail(s);
  const routes = new Map(),
    app = {};
  for (const method of ["GET", "POST", "PUT", "DELETE"]) {
    app[method.toLowerCase()] = (path, fn) => {
      if (typeof path === "string") routes.set(method + " " + path, fn);
    };
  }
  draftRoutes(app, s);
  site.mount(app);
  email.admin(app);
  app.get("/api/report", async (req, res) =>
    res.json(await report(s, Number(req.query.days), req.query)),
  );
  app.get("/api/clarity", async (_, res) => res.json(await clarity(s)));
  app.get("/api/grants", (_, res) => res.json([]));
  return async (path, body, method) => {
    if (path === "tick") {
      const now = Date.now();
      if (
        !s.one("SELECT 1 FROM jobs WHERE state='Scheduled' AND due<=?", now) &&
        !s.one(
          "SELECT 1 FROM deliveries d JOIN campaigns c ON c.id=d.campaign WHERE d.status='queued' AND c.due<=? AND c.paused=0 AND c.cancelled=0",
          now,
        )
      )
        return false;
      await site.tick();
      await email.tick();
      return true;
    }
    const url = new URL("/api/" + path, location.origin);
    const key = method + " " + url.pathname;
    if (key === "POST /api/contact")
      check(
        body.emails.every((email) => /@example\.(com|org|net)$/i.test(email)),
        "Use only sample addresses such as test@example.com here.",
      );
    const fn = routes.get(key) || routes.get(key.replace(/\/\d+$/, "/:id"));
    check(fn, "This action needs the private Studio server.");
    let result;
    await fn(
      {
        params: { id: url.pathname.split("/").pop() },
        body,
        query: Object.fromEntries(url.searchParams),
      },
      {
        json(value) {
          result = value;
        },
      },
    );
    return structuredClone(result);
  };
}
function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("state");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function storage(db, bytes) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state", bytes ? "readwrite" : "readonly");
    const store = tx.objectStore("state");
    const op = bytes ? store.put(bytes, "workspace") : store.get("workspace");
    tx.oncomplete = () => resolve(op.result);
    tx.onabort = () => reject(tx.error);
  });
}
const ready = Promise.all([init(), open(), loadEdition()]);
let raw, dispatch, last;
export async function requestLocal(path, data, method, signal) {
  if (path === "status") {
    check(
      navigator.locks && globalThis.indexedDB,
      "Open this link in a current browser with site storage enabled.",
    );
    return status;
  }
  const [SQL, db] = await ready;
  return navigator.locks.request(name, async () => {
    signal?.throwIfAborted();
    const snapshot = await storage(db);
    if (!dispatch || snapshot?.id !== last) {
      raw?.close();
      raw = new SQL.Database(snapshot?.data);
      dispatch = mount(raw);
      last = snapshot?.id;
    }
    try {
      const result = await dispatch(path, data, method);
      if (
        !last ||
        (method !== "GET" && path !== "tick") ||
        (path === "tick" && result)
      ) {
        const id = crypto.randomUUID();
        await storage(db, { id, data: raw.export() });
        raw.run("PRAGMA foreign_keys=ON");
        last = id;
      }
      return result;
    } catch (error) {
      dispatch = null;
      if (error.issues)
        throw Error(
          error.issues[0].path.join(".") + " " + error.issues[0].message,
        );
      throw error;
    }
  });
}
ready
  .then(() =>
    setInterval(() => {
      if (!document.hidden)
        requestLocal("tick", null, "POST").catch(() =>
          window.dispatchEvent(
            new CustomEvent("toast", {
              detail: {
                message:
                  "Check browser storage and reload to resume scheduled jobs.",
                error: true,
              },
            }),
          ),
        );
    }, 5000),
  )
  .catch(() => {});
