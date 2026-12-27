import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Webhook } from "svix";
import express from "express";
import { mail } from "../server/mail.js";
import { createStore, token } from "../server/store.js";
test("Opt-in, deduplicated preview, atomic claim, retry, signed receipts, suppression and automation exits", async (t) => {
  const secret = "whsec_" + Buffer.from(token()).toString("base64");
  const s = createStore({
    ADMIN_PASSWORD: token(),
    APP_SECRET: token(),
    MEMORY: true,
    BASE_URL: "https://studio.example.org",
    RESEND_WEBHOOK_SECRET: secret,
    MAIL_LIVE: "1",
    MAIL_VERIFIED: "1",
    RESEND_API_KEY: token(),
    MAIL_ADDRESS: "Test address",
    MAIL_FROM: "fixture@example.org",
  });
  const service = mail(s),
    app = express();
  app.use(express.json({ verify: (req, res, buf) => (req.rawBody = buf) }));
  service.admin(app);
  service.mount(app);
  app.use((e, req, res, next) => res.sendStatus(e.status || 400));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    s.db.close();
  });
  const local = globalThis.fetch,
    base = "http://127.0.0.1:" + server.address().port;
  const post = (url, data, headers = {}, method = "POST") =>
    local(base + url, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(data),
    });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(options);
    return calls.length === 1
      ? new Response("", { status: 503 })
      : Response.json({ id: "receipt-" + calls.length });
  });
  const email = "fixture@example.org",
    contacts = {
      emails: [email, email.toUpperCase()],
      source: "Form",
      evidence: "Test consent",
      commit: false,
      consent: true,
    };
  const add = (body) => post("/api/contact", { ...contacts, ...body });
  assert.equal((await add({ consent: false })).status, 400);
  assert.deepEqual(await (await add({})).json(), { included: 1, excluded: 1 });
  assert.equal((await add({ commit: true, count: 1 })).status, 200);
  const draft = s.save({ title: "Welcome", html: "<p>This is a test</p>" }).id;
  const queue = async () => {
    const p = await (
      await post("/api/campaign/preview", {
        draft,
        due: Date.now() + 60000,
        subject: "Hello",
        test: false,
      })
    ).json();
    assert.equal(p.included, 1);
    assert.match(p.text, /Unsubscribe/);
    const schedule = () =>
      post("/api/campaign", { key: p.key, confirm: true, count: 1 }).then((r) =>
        r.json(),
      );
    const { id } = await schedule();
    assert.equal((await schedule()).id, id);
    s.run("UPDATE campaigns SET due=0");
    return id;
  };
  const id = await queue();
  const state = () =>
    s.one("SELECT status FROM deliveries WHERE campaign=?", id).status;
  await post("/api/campaign/" + id, { pause: true });
  await service.tick();
  assert.equal(calls.length, 0);
  await post("/api/campaign/" + id, { pause: false });
  await Promise.all([service.tick(), service.tick()]);
  assert.equal(calls.length, 1);
  assert.equal(state(), "queued");
  s.run("UPDATE deliveries SET retry=0");
  await service.tick();
  assert.equal(state(), "accepted");
  assert.equal(
    calls[0].headers["Idempotency-Key"],
    calls[1].headers["Idempotency-Key"],
  );
  const hook = async (type, key, invalid = false) => {
    const data = { type: "email." + type, data: { email_id: "receipt-2" } },
      now = new Date();
    return post("/webhooks/resend", data, {
      "svix-id": key,
      "svix-timestamp": String(Math.floor(+now / 1000)),
      "svix-signature": invalid
        ? "bad"
        : new Webhook(secret).sign(key, now, JSON.stringify(data)),
    });
  };
  assert.equal((await hook("delivered", "a", true)).status, 401);
  for (let i = 0; i < 2; i++)
    assert.equal((await hook("delivered", "a")).status, 204);
  assert.equal(state(), "delivered");
  assert.equal(s.one("SELECT count(*) n FROM mail_events").n, 1);
  const cancel = await queue();
  await post("/api/campaign/" + cancel, undefined, {}, "DELETE");
  await service.tick();
  assert.equal(calls.length, 2);
  await queue();
  await hook("bounced", "b");
  await service.tick();
  assert.equal(calls.length, 2);
  assert.equal(state(), "bounced");
  assert.equal((await (await add({})).json()).included, 0);
  await post("/api/automation", {
    welcome: draft,
    follow: draft,
    enabled: true,
    test: true,
    hours: 2,
  });
  await add({ emails: ["new@example.org"], commit: true, count: 1 });
  await service.tick();
  assert.equal(
    s.one("SELECT count(*) n FROM deliveries WHERE status='simulated'").n,
    1,
  );
  const slug =
    "/unsubscribe/" +
    s.one("SELECT unsubscribe FROM contacts WHERE active=1").unsubscribe;
  assert.equal((await local(base + slug)).status, 200);
  assert.equal((await post(slug, {})).status, 200);
  assert.equal(
    s.one("SELECT count(*) n FROM deliveries WHERE status='queued'").n,
    0,
  );
  assert.equal(calls.length, 2);
});
