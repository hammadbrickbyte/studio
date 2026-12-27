import { z } from "zod";
import { Webhook } from "svix";
import { parseFragment } from "parse5";
import { check, token, clean } from "./store.js";
import { esc } from "./content.js";
const address = z.email().max(254).toLowerCase();
const header = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[^\r\n]+$/);
const campaign = z.object({
  subject: header,
  draft: z.number().int().positive(),
  preheader: z.string().max(240).default(""),
  reply: z.union([address, z.literal("")]).default(""),
  segment: z.string().max(100).default(""),
  test: z.boolean().default(true),
});
const sequence = z.object({
  enabled: z.boolean(),
  test: z.boolean().default(true),
  welcome: z.number().int().positive(),
  follow: z.number().int().positive(),
  hours: z.number().int().min(1).max(720),
});
function migrate(s) {
  s.transaction(() => {
    const columns = {
      contacts: { source: "TEXT", evidence: "TEXT", suppressed: "INTEGER" },
      campaigns: {
        paused: "INTEGER DEFAULT 0",
        test: "INTEGER DEFAULT 1",
        preheader: "TEXT",
        reply: "TEXT",
        triggered: "INTEGER DEFAULT 0",
        requestKey: "TEXT",
        sender: "TEXT",
        postal: "TEXT",
      },
      deliveries: {
        provider: "TEXT",
        claimed: "INTEGER",
        updated: "INTEGER",
        job: "TEXT",
        failure: "TEXT",
      },
    };
    for (const [table, fields] of Object.entries(columns)) {
      const names = s
        .all("PRAGMA table_info(" + table + ")")
        .map((x) => x.name);
      for (const [name, type] of Object.entries(fields))
        if (!names.includes(name))
          s.db.exec(
            "ALTER TABLE " + table + " ADD COLUMN " + name + " " + type,
          );
    }
    s.db
      .exec(`CREATE TABLE IF NOT EXISTS mail_events(id TEXT PRIMARY KEY,received INTEGER,kind TEXT);
 CREATE TABLE IF NOT EXISTS automation(id INTEGER PRIMARY KEY,config TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS campaign_request ON campaigns(requestKey);
 CREATE INDEX IF NOT EXISTS queue ON deliveries(status,retry);
 CREATE UNIQUE INDEX IF NOT EXISTS receipt ON deliveries(provider);
 UPDATE deliveries SET status='accepted' WHERE status='sent';
 UPDATE deliveries SET status='suppressed' WHERE status='skipped';`);
    if (s.demo)
      s.run(
        "UPDATE contacts SET source='Sample',evidence='Local fixture' WHERE source IS NULL",
      );
  });
}
function plain(node) {
  if (node.nodeName === "#text") return node.value;
  const text = (node.childNodes || []).map(plain).join("");
  if (node.tagName === "a")
    return (
      text + " " + (node.attrs.find((a) => a.name === "href")?.value || "")
    );
  return (
    text + (/^(p|h[1-3]|li|br|blockquote)$/.test(node.tagName) ? "\n" : "")
  );
}
function render(row, link) {
  const body = clean(row.html),
    postal = row.postal || "Local test only";
  return {
    html:
      '<div style="max-width:620px;margin:auto;padding:20px;font:16px/1.6 Arial,sans-serif;overflow-wrap:anywhere"><div style="display:none">' +
      esc(row.preheader || "") +
      "</div>" +
      body +
      "<hr><p>" +
      esc(postal) +
      ' · <a href="' +
      link +
      '">Unsubscribe</a></p></div>',
    text: plain(parseFragment(body)) + "\n" + postal + "\nUnsubscribe " + link,
  };
}
export function mail(s) {
  const { one, run, all, transaction, config: c } = s;
  migrate(s);
  const enabled = Boolean(
    !s.demo &&
    c.MAIL_LIVE === "1" &&
    c.MAIL_VERIFIED === "1" &&
    c.RESEND_API_KEY &&
    address.safeParse(c.MAIL_FROM).success &&
    c.MAIL_ADDRESS?.trim() &&
    c.RESEND_WEBHOOK_SECRET &&
    s.base.startsWith("https://"),
  );
  const flow = () =>
    JSON.parse(
      one("SELECT config FROM automation WHERE id=1")?.config ||
        '{"enabled":false,"test":true,"hours":48}',
    );
  function suppress(email) {
    run(
      "UPDATE contacts SET active=0,suppressed=COALESCE(suppressed,?) WHERE email=?",
      Date.now(),
      email,
    );
    run(
      "UPDATE deliveries SET status='suppressed',updated=? WHERE email=? AND status='queued'",
      Date.now(),
      email,
    );
  }
  function unsubscribe(id) {
    const row = one("SELECT email FROM contacts WHERE unsubscribe=?", id);
    check(row, "Invalid link", 404);
    transaction(() => suppress(row.email));
  }
  function webhook(req, res) {
    check(c.RESEND_WEBHOOK_SECRET, "Webhook unavailable", 404);
    let event;
    try {
      new Webhook(c.RESEND_WEBHOOK_SECRET).verify(req.rawBody, req.headers);
      event = req.body;
    } catch {
      check(false, "Invalid signature", 401);
    }
    const state = {
      "email.delivered": "delivered",
      "email.bounced": "bounced",
      "email.complained": "complained",
      "email.failed": "failed",
    }[event.type];
    if (state && event.data?.email_id)
      transaction(() => {
        const recipient = one(
          "SELECT * FROM deliveries WHERE provider=?",
          event.data.email_id,
        );
        check(recipient, "Unknown receipt. Retry later.", 409);
        if (
          !run(
            "INSERT OR IGNORE INTO mail_events VALUES(?,?,?)",
            req.get("svix-id"),
            Date.now(),
            event.type,
          ).changes
        )
          return;
        if (["bounced", "complained"].includes(state))
          suppress(recipient.email);
        if (!["bounced", "complained"].includes(recipient.status))
          run(
            "UPDATE deliveries SET status=?,updated=? WHERE provider=?",
            state,
            Date.now(),
            event.data.email_id,
          );
      });
    res.sendStatus(204);
  }
  function mount(app) {
    app.post("/webhooks/resend", webhook);
    app.get("/unsubscribe/:id", (_, res) =>
      res.send(
        '<title>Unsubscribe</title><form method="post"><button>Unsubscribe from marketing emails</button></form>',
      ),
    );
    app.post("/unsubscribe/:id", (req, res) => {
      unsubscribe(req.params.id);
      res.send("You have been unsubscribed.");
    });
  }
  function prepare(input) {
    const d = one("SELECT * FROM drafts WHERE id=?", input.draft);
    check(d?.html, "Select a saved email draft");
    const recipients = all(
      "SELECT email FROM contacts WHERE active=1 AND evidence IS NOT NULL AND (?='' OR source=?) ORDER BY email",
      input.segment,
      input.segment,
    );
    return {
      ...input,
      html: d.html,
      updated: d.updated,
      recipients,
      sender: c.MAIL_FROM || "Test sink",
      postal: c.MAIL_ADDRESS || "Local test only",
    };
  }
  function enqueue(d, due, key, recipients, triggered = 0) {
    check(
      d.test || enabled,
      "Live mail is disabled. Verify sender and webhook settings.",
      409,
    );
    check(recipients.length, "No eligible contacts");
    const id = run(
      "INSERT INTO campaigns(subject,html,due,test,preheader,reply,requestKey,sender,postal,triggered) VALUES(?,?,?,?,?,?,?,?,?,?)",
      d.subject,
      d.html,
      due,
      +d.test,
      d.preheader || "",
      d.reply || "",
      key,
      d.sender,
      d.postal,
      triggered,
    ).lastInsertRowid;
    for (const { email } of recipients)
      run(
        "INSERT INTO deliveries(campaign,email,job,updated) VALUES(?,?,?,?)",
        id,
        email,
        token(),
        Date.now(),
      );
    s.audit("mail.queued", String(id));
    return id;
  }
  function trigger(email) {
    const f = flow();
    if (!f.enabled) return;
    for (const [draft, delay] of [
      [f.welcome, 0],
      [f.follow, f.hours * 3600000],
    ]) {
      const data = delay ? f.followCopy : f.welcomeCopy;
      check(data && draft, "Review automation drafts.");
      enqueue(data, Date.now() + delay, token(), [{ email }], delay ? 2 : 1);
    }
  }
  function add(req, res) {
    const { emails, source, evidence, commit } = z
      .object({
        emails: z.array(address).min(1).max(1000),
        source: z.string().trim().min(2).max(100),
        evidence: z.string().trim().min(3).max(500),
        consent: z.literal(true),
        commit: z.boolean(),
      })
      .parse(req.body);
    const eligible = [...new Set(emails)].filter(
      (e) => !one("SELECT 1 FROM contacts WHERE email=?", e),
    );
    if (commit)
      transaction(() => {
        check(
          req.body.count === eligible.length,
          "Audience changed. Preview again.",
          409,
        );
        for (const email of eligible) {
          run(
            "INSERT INTO contacts(email,joined,active,unsubscribe,source,evidence) VALUES(?,?,1,?,?,?)",
            email,
            Date.now(),
            token(),
            source,
            evidence,
          );
          trigger(email);
        }
        s.audit("mail.opt_in", String(eligible.length));
      });
    res.json({
      included: eligible.length,
      excluded: emails.length - eligible.length,
    });
  }
  function admin(app) {
    app.get("/api/mail", (_, res) => {
      const { welcomeCopy, followCopy, ...automation } = flow();
      res.json({
        automation,
        enabled,
        sender: c.MAIL_FROM || "Test sink",
        address: c.MAIL_ADDRESS || "Local test only",
        contacts: all(
          "SELECT email,active,joined,source,evidence,suppressed FROM contacts ORDER BY joined DESC",
        ),
        campaigns: all(
          `SELECT c.id,subject,due,cancelled,paused,test,triggered,count(*) total,sum(status='queued') queued,sum(status='accepted') accepted,sum(status='delivered') delivered,sum(status='failed') failed,sum(status='suppressed') suppressed,sum(status='simulated') simulated,sum(status='bounced') bounced,sum(status='complained') complained FROM campaigns c JOIN deliveries d ON d.campaign=c.id GROUP BY c.id ORDER BY c.id DESC`,
        ),
        activity: all(
          "SELECT campaign,subject,status,attempts,retry,updated,failure FROM deliveries JOIN campaigns ON campaigns.id=campaign ORDER BY updated DESC LIMIT 200",
        ),
      });
    });
    app.post("/api/contact", add);
    app.delete("/api/contact", (req, res) => {
      const row = one(
        "SELECT unsubscribe FROM contacts WHERE email=?",
        address.parse(req.body.email),
      );
      check(row, "Not found", 404);
      unsubscribe(row.unsubscribe);
      res.json({});
    });
    app.post("/api/automation", (req, res) => {
      const f = sequence.parse(req.body);
      if (f.enabled) {
        check(
          f.test || (enabled && req.body.confirm === true),
          "Confirm live automation explicitly",
        );
        for (const k of ["welcome", "follow"]) {
          const d = one("SELECT title,html FROM drafts WHERE id=?", f[k]);
          check(d?.html, "Select both emails");
          f[k + "Copy"] = {
            subject: header.parse(d.title),
            html: d.html,
            test: f.test,
            sender: c.MAIL_FROM || "Test sink",
            postal: c.MAIL_ADDRESS || "Local test only",
          };
        }
      }
      transaction(() => {
        run("INSERT OR REPLACE INTO automation VALUES(1,?)", JSON.stringify(f));
        if (!f.enabled)
          run(
            "UPDATE deliveries SET status='cancelled',updated=? WHERE status='queued' AND campaign IN (SELECT id FROM campaigns WHERE triggered>0)",
            Date.now(),
          );
        s.audit(f.enabled ? "automation.on" : "automation.off");
      });
      res.json({});
    });
    app.post("/api/campaign/preview", (req, res) => {
      const d = prepare(campaign.parse(req.body)),
        key = token();
      const due = z.number().int().positive().parse(req.body.due);
      s.put("mail-review", key, { ...d, due }, 600000);
      res.json({
        ...render(d, "#disabled"),
        key,
        included: d.recipients.length,
        excluded:
          one("SELECT count(*) n FROM contacts").n - d.recipients.length,
      });
    });
    app.post("/api/campaign", (req, res) =>
      transaction(() => {
        const key = z.string().length(43).parse(req.body.key);
        const prior = one("SELECT id FROM campaigns WHERE requestKey=?", key);
        if (prior) return res.json(prior);
        const d = s.get("mail-review", key);
        check(
          d && d.due > Date.now(),
          "Review the audience and select a future time",
        );
        check(
          req.body.confirm === true && d.recipients.length === req.body.count,
          "Confirm the recipient count",
        );
        const fresh = prepare(d);
        check(
          fresh.updated === d.updated &&
            JSON.stringify(fresh.recipients) === JSON.stringify(d.recipients),
          "Audience or draft changed. Preview again.",
          409,
        );
        const id = enqueue(d, d.due, key, d.recipients);
        s.drop("mail-review", key);
        res.json({ id });
      }),
    );
    app.post("/api/campaign/:id", (req, res) => {
      const pause = z.boolean().parse(req.body.pause);
      check(
        run(
          "UPDATE campaigns SET paused=? WHERE id=? AND cancelled=0",
          +pause,
          req.params.id,
        ).changes,
        "Campaign not available",
      );
      res.json({});
    });
    app.delete("/api/campaign/:id", (req, res) =>
      transaction(() => {
        run("UPDATE campaigns SET cancelled=1 WHERE id=?", req.params.id);
        run(
          "UPDATE deliveries SET status='cancelled',updated=? WHERE campaign=? AND status='queued'",
          Date.now(),
          req.params.id,
        );
        res.json({});
      }),
    );
  }
  function claim() {
    const now = Date.now();
    run(
      "UPDATE deliveries SET status='queued' WHERE status='sending' AND claimed<?",
      now - 120000,
    );
    const row = one(
      `SELECT d.*,c.subject,c.html,c.test,c.sender,c.postal,c.reply,c.preheader,c.triggered,u.unsubscribe FROM deliveries d JOIN contacts u ON u.email=d.email JOIN campaigns c ON c.id=d.campaign WHERE c.cancelled=0 AND c.paused=0 AND d.status='queued' AND c.due<=? AND d.retry<=? ORDER BY c.due LIMIT 1`,
      now,
      now,
    );
    if (!row) return;
    if (
      !one(
        "SELECT 1 FROM contacts WHERE email=? AND active=1 AND evidence IS NOT NULL",
        row.email,
      ) ||
      (row.triggered && !flow().enabled)
    ) {
      run(
        "UPDATE deliveries SET status='suppressed',updated=? WHERE campaign=? AND email=?",
        now,
        row.campaign,
        row.email,
      );
      return;
    }
    run(
      "UPDATE deliveries SET status='sending',attempts=attempts+1,claimed=?,updated=? WHERE campaign=? AND email=?",
      now,
      now,
      row.campaign,
      row.email,
    );
    return row;
  }
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const row = transaction(claim);
      if (!row) return;
      let status = "simulated",
        provider = null,
        failure = null;
      if (!row.test) {
        const link = s.base + "/unsubscribe/" + row.unsubscribe;
        try {
          if (!enabled || row.sender !== c.MAIL_FROM || !row.job) throw Error();
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            signal: AbortSignal.timeout(20000),
            headers: {
              authorization: "Bearer " + c.RESEND_API_KEY,
              "content-type": "application/json",
              "Idempotency-Key": "studio-" + row.job,
            },
            body: JSON.stringify({
              from: row.sender,
              to: [row.email],
              subject: row.subject,
              reply_to: row.reply || undefined,
              ...render(row, link),
              headers: {
                "List-Unsubscribe": "<" + link + ">",
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }),
          });
          if (!r.ok) throw Error();
          provider = z
            .string()
            .min(1)
            .parse((await r.json()).id);
          status = "accepted";
        } catch {
          failure = "Provider unavailable or rejected the request";
          status = row.attempts >= 3 ? "failed" : "queued";
        }
      }
      if (status === "queued") {
        if (
          !one("SELECT active FROM contacts WHERE email=?", row.email)?.active
        )
          status = "suppressed";
        if (
          one("SELECT cancelled FROM campaigns WHERE id=?", row.campaign)
            .cancelled
        )
          status = "cancelled";
      }
      run(
        "UPDATE deliveries SET status=?,provider=?,updated=?,retry=?,failure=? WHERE campaign=? AND email=? AND status='sending'",
        status,
        provider,
        Date.now(),
        Date.now() + 60000 * 2 ** row.attempts,
        failure,
        row.campaign,
        row.email,
      );
    } finally {
      busy = false;
    }
  }
  return { mount, admin, tick, enabled };
}
