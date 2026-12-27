import { z } from "zod";
import { check, token, clean } from "./store.js";
export function mail(s) {
  const { one, run, all, transaction, config: c } = s;
  const enabled = Boolean(c.RESEND_API_KEY && c.MAIL_FROM && c.MAIL_ADDRESS);
  const unsubscribe = (id) => {
    const result = run("UPDATE contacts SET active=0 WHERE unsubscribe=?", id);
    check(result.changes, "Invalid link", 404);
    run(
      "UPDATE deliveries SET status='skipped' WHERE status='queued' AND email IN (SELECT email FROM contacts WHERE unsubscribe=?)",
      id,
    );
  };
  function mount(app) {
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
  function admin(app) {
    app.get("/api/mail", (_, res) =>
      res.json({
        contacts: all(
          "SELECT email,active,joined FROM contacts ORDER BY joined DESC",
        ),
        campaigns: all(
          `SELECT c.id,subject,due,cancelled,count(*) total,sum(status='sent') sent,sum(status='failed') failed,sum(status='skipped') skipped,sum(status='queued') queued FROM campaigns c JOIN deliveries d ON d.campaign=c.id GROUP BY c.id ORDER BY c.id DESC`,
        ),
      }),
    );
    app.post("/api/contact", (req, res) => {
      const { email } = z
        .object({
          email: z.email().max(254).toLowerCase(),
          consent: z.literal(true),
        })
        .parse(req.body);
      check(
        run(
          "INSERT OR IGNORE INTO contacts VALUES(?,?,1,?)",
          email,
          Date.now(),
          token(),
        ).changes,
        "Already registered or unsubscribed.",
        409,
      );
      res.json({});
    });
    app.delete("/api/contact", (req, res) => {
      const row = one(
        "SELECT unsubscribe FROM contacts WHERE email=?",
        z.email().parse(req.body.email),
      );
      check(row, "Not found", 404);
      unsubscribe(row.unsubscribe);
      res.json({});
    });
    app.post("/api/campaign", (req, res) => {
      check(
        enabled || s.demo,
        "Configure Resend and sender details first.",
        409,
      );
      const { subject, due, draft } = z
        .object({
          subject: z
            .string()
            .trim()
            .min(1)
            .max(180)
            .regex(/^[^\r\n]+$/),
          due: z.number().int().nonnegative(),
          draft: z.number().int(),
        })
        .parse(req.body);
      const content = one("SELECT html FROM drafts WHERE id=?", draft);
      check(content?.html, "Select a saved email draft");
      transaction(() => {
        const id = run(
          "INSERT INTO campaigns(subject,html,due) VALUES(?,?,?)",
          subject,
          content.html,
          due,
        ).lastInsertRowid;
        check(
          run(
            "INSERT INTO deliveries(campaign,email) SELECT ?,email FROM contacts WHERE active=1",
            id,
          ).changes,
          "Add opted-in contacts first",
        );
      });
      res.json({});
    });
    app.delete("/api/campaign/:id", (req, res) => {
      run("UPDATE campaigns SET cancelled=1 WHERE id=?", req.params.id);
      run(
        "UPDATE deliveries SET status='skipped' WHERE campaign=? AND status='queued'",
        req.params.id,
      );
      res.json({});
    });
  }
  let busy = false;
  async function tick() {
    if (busy || (!s.demo && !enabled)) return;
    busy = true;
    try {
      const row = one(
        `SELECT d.*,c.subject,c.html,u.unsubscribe FROM deliveries d JOIN contacts u ON u.email=d.email JOIN campaigns c ON c.id=d.campaign WHERE u.active=1 AND c.cancelled=0 AND status='queued' AND due<=? AND retry<=? ORDER BY c.due LIMIT 1`,
        Date.now(),
        Date.now(),
      );
      if (!row) return;
      let status = "sent";
      if (!s.demo) {
        const link = s.base + "/unsubscribe/" + row.unsubscribe;
        try {
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            signal: AbortSignal.timeout(20000),
            headers: {
              authorization: "Bearer " + c.RESEND_API_KEY,
              "content-type": "application/json",
              "Idempotency-Key":
                "studio-" + row.campaign + "-" + row.unsubscribe,
            },
            body: JSON.stringify({
              from: c.MAIL_FROM,
              to: [row.email],
              subject: row.subject,
              html:
                row.html +
                "<hr><p>" +
                clean(c.MAIL_ADDRESS) +
                ' · <a href="' +
                link +
                '">Unsubscribe</a></p>',
              headers: {
                "List-Unsubscribe": "<" + link + ">",
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }),
          });
          if (!r.ok) throw Error();
        } catch {
          status = row.attempts >= 3 ? "failed" : "queued";
        }
      }
      run(
        "UPDATE deliveries SET status=?,attempts=attempts+1,retry=? WHERE campaign=? AND email=?",
        status,
        Date.now() + 60000 * 2 ** row.attempts,
        row.campaign,
        row.email,
      );
    } finally {
      busy = false;
    }
  }
  return { mount, admin, tick, enabled };
}
