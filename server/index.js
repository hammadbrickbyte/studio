import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { timingSafeEqual, scryptSync } from "node:crypto";
import { ZodError } from "zod";
import { createStore, check, hash, token } from "./store.js";
import { mail } from "./mail.js";
import { mountMcp } from "./mcp.js";
import { pageService } from "./pages.js";
import { googleRoutes, generate, report, clarity } from "./integrations.js";
export function create(env) {
  const s = createStore(env),
    app = express(),
    site = pageService(s),
    email = mail(s);
  const { config: c, demo, base, get, put, drop, one, all, run } = s;
  const salt = token();
  const verifier = !demo && scryptSync(c.ADMIN_PASSWORD, salt, 64);
  const sessionStamp = () => hash(c.APP_SECRET + "|" + c.ADMIN_PASSWORD);
  const secure = base.startsWith("https:");
  const cookie = { httpOnly: true, sameSite: "lax", secure, path: "/" };
  app.use(
    helmet({
      strictTransportSecurity: secure,
      contentSecurityPolicy: {
        directives: {
          "upgrade-insecure-requests": secure ? [] : null,
          "frame-src": ["'self'"],
        },
      },
    }),
  );
  app.use((req, res, next) => {
    res.set("X-Robots-Tag", "noindex");
    if (req.headers.host !== new URL(base).host)
      return res.status(403).send("Open Studio at its configured BASE_URL.");
    next();
  });
  app.get("/healthz", (_, res) => res.json({ ok: true }));
  app.get("/readyz", (_, res) =>
    res.sendStatus(site.sync.index.size && one("SELECT 1") ? 200 : 503),
  );
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, res, buf) => {
        if (req.path === "/webhooks/resend") req.rawBody = buf;
      },
    }),
  );
  email.mount(app);
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET")
      check(req.get("Origin") === base, "Origin mismatch", 403);
    next();
  });
  const auth = (req, res, next) => {
    if (!demo) {
      const id = req.headers.cookie?.match(/(?:^|; )studio=([\w-]+)/)?.[1];
      check(
        id && get("session", id) === sessionStamp(),
        "Sign in required",
        401,
      );
      req.session = id;
    }
    next();
  };
  app.post(
    "/api/login",
    rateLimit({ limit: 10, windowMs: 900000 }),
    (req, res) => {
      check(
        !demo &&
          typeof req.body?.password === "string" &&
          timingSafeEqual(scryptSync(req.body.password, salt, 64), verifier),
        "Incorrect password",
        401,
      );
      const id = token();
      s.audit("owner.login");
      put("session", id, sessionStamp(), 43200000);
      res.cookie("studio", id, { ...cookie, maxAge: 43200000 }).json({});
    },
  );
  mountMcp(app, s, auth, site);
  app.use("/api", auth);
  app.post("/api/logout", (req, res) => {
    if (req.session) drop("session", req.session);
    res.clearCookie("studio", cookie).json({});
  });
  app.get("/api/status", (_, res) =>
    res.json({
      demo,
      environment: c.PUBLIC_SITE === "1" ? "Public" : "Staging",
      site: c.SITE_URL || "http://localhost:" + (env.SITE_PORT || 3100),
      ai: !!(c.OPENAI_API_KEY && c.OPENAI_MODEL),
      google: !!get("google", "account"),
      googleReady: !!(c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET),
      mail: email.enabled,
      project: c.CLARITY_PROJECT_ID,
      tracking:
        !!c.CLARITY_PROJECT_ID &&
        c.PUBLIC_SITE === "1" &&
        c.CLARITY_ENABLED === "1",
      clarity: !!c.CLARITY_API_TOKEN,
      mcp: base + "/mcp",
    }),
  );
  googleRoutes(app, s);
  site.mount(app);
  email.admin(app);
  app.get("/api/report", async (req, res) => {
    const days = Number(req.query.days);

    res.json(await report(s, days, req.query));
  });
  app.get("/api/clarity", async (_, res) => res.json(await clarity(s)));
  app.post(
    "/api/ai",
    rateLimit({ limit: 30, windowMs: 600000 }),
    async (req, res) => {
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      res.json(await generate(s, req.body, controller.signal));
    },
  );
  app.get("/api/drafts", (_, res) =>
    res.json(all("SELECT id,title,updated FROM drafts ORDER BY updated DESC")),
  );
  app.get("/api/drafts/:id", (req, res) => {
    const value = one("SELECT * FROM drafts WHERE id=?", req.params.id);
    check(value, "Draft not found", 404);
    res.json({
      ...value,
      history: all(
        "SELECT * FROM versions WHERE draft=? ORDER BY id DESC",
        value.id,
      ),
    });
  });
  app.post("/api/drafts", (req, res) => res.json(s.save(req.body)));
  app.put("/api/drafts/:id", (req, res) =>
    res.json(s.save(req.body, req.params.id)),
  );
  app.delete("/api/drafts/:id", (req, res) => {
    run("DELETE FROM drafts WHERE id=?", req.params.id);
    res.json({});
  });
  app.use("/assets", express.static(".site/assets"));
  app.use(express.static("dist"));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof ZodError)
      return res.status(400).json({
        error: err.issues[0].path.join(".") + " " + err.issues[0].message,
      });
    if (!err.public)
      console.error(
        JSON.stringify({
          event: "request.failed",
          status: err.status || 500,
          at: new Date().toISOString(),
        }),
      );
    res.status(err.status || 500).json({
      error: err.public ? err.message : "Could not complete request.",
    });
  });
  return { app, s, site, email };
}
if (import.meta.main) {
  if (!process.env.ADMIN_PASSWORD) {
    delete process.env.ENQUIRY_WEBHOOK;
    process.env.PUBLIC_SITE = "0";
    process.env.DATA_DIRECTORY =
      (process.env.STUDIO_DATA || "data") + "/demo-enquiries";
  } else
    process.env.DATA_DIRECTORY ||=
      (process.env.STUDIO_DATA || "data") + "/enquiries";
  const { app, s, site, email } = create(process.env);
  setInterval(async () => {
    try {
      await site.tick();
    } catch {
      console.error(JSON.stringify({ event: "release.worker.failed" }));
    }
  }, 1000);
  const host = s.local ? "127.0.0.1" : process.env.HOST || "127.0.0.1";
  app.listen(Number(process.env.PORT || 3000), host, () =>
    console.log("Studio", s.base, s.demo ? "(demo)" : ""),
  );
  site.server.listen(Number(process.env.SITE_PORT || 3100), host, () =>
    console.log("Aurelium", site.list().length, "pages"),
  );
  setInterval(
    () => email.tick().catch(() => console.error("Mail worker error")),
    1000,
  );
  setInterval(
    () =>
      s.run("DELETE FROM secrets WHERE expires>0 AND expires<=?", Date.now()),
    60000,
  );
}
