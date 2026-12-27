import test from "node:test";
import assert from "node:assert/strict";
import { createStore, token } from "../server/store.js";
import {
  report,
  generate,
  clarity,
  checkScopes,
} from "../server/integrations.js";
test("Google fixtures, independent errors, cache, missing scope, manual fallback, AI limits and Clarity", async (t) => {
  const s = createStore({
    ADMIN_PASSWORD: token(),
    APP_SECRET: token(),
    MEMORY: true,
    GA4_PROPERTY_ID: "123",
    GSC_SITE_URL: "sc-domain:aureliumstudio.com",
    CLARITY_API_TOKEN: token(),
  });
  t.after(() => s.db.close());
  await assert.rejects(
    generate(s, { text: "", instruction: "hello" }),
    /OPENAI/,
  );
  assert.equal(
    s.save({ title: "Manual", html: "<p>Copy</p>" }).title,
    "Manual",
  );
  assert.throws(
    () => checkScopes("https://www.googleapis.com/auth/analytics.readonly"),
    /both/,
  );
  s.put("google", "account", { refresh_token: token() });
  let count = 0,
    partial = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    count++;
    if (url.includes("oauth2")) return Response.json({ access_token: token() });
    if (url.includes("clarity"))
      return Response.json([{ metricName: "Traffic" }]);
    const body = JSON.parse(options.body);
    if (url.includes("openai")) {
      assert.equal(body.store, false);
      assert.equal(body.model, "fixture");
      assert.ok(!body.input.includes(s.config.ADMIN_PASSWORD));
      return Response.json({
        status: "completed",
        output: [
          {
            content: [
              { type: "output_text", text: "**Hello**<script>bad()</script>" },
            ],
          },
        ],
      });
    }
    if (url.includes("webmasters"))
      return partial
        ? new Response("", { status: 429 })
        : Response.json({
            rows: [
              {
                keys: [
                  body.dimensions[0] === "page"
                    ? "https://aureliumstudio.com/fr/about"
                    : "topic",
                ],
                clicks: 4,
                impressions: 9,
                ctr: 4 / 9,
                position: 2,
              },
            ],
          });
    const dim = body.dimensions[0].name;
    return Response.json({
      rows: [
        {
          dimensionValues: [
            {
              value:
                dim === "date"
                  ? "20260107"
                  : dim === "pagePath"
                    ? "/fr/about"
                    : "Direct",
            },
          ],
          metricValues: [6, 4, 8, 1].map((value) => ({ value: String(value) })),
        },
      ],
    });
  });
  const query = { end: "2026-01-07", device: "mobile", country: "PK" };
  const r = await report(s, 7, query);
  assert.equal(r.points.length, 14);
  assert.equal(r.points.at(-1).users, 4);
  assert.equal(r.points[0].sessions, 0);
  assert.equal(r.search[0].path, r.traffic[0].path);
  assert.equal(r.queries[0].name, "topic");
  const n = count;
  await report(s, 7, query);
  assert.equal(count, n);
  partial = true;
  const ga = await report(s, 30, query);
  assert.ok(ga.points);
  assert.match(ga.errors[0], /429/);
  assert.equal((await clarity(s)).items[0].metricName, "Traffic");
  const after = count;
  await clarity(s);
  assert.equal(count, after);
  Object.assign(s.config, {
    OPENAI_API_KEY: token(),
    OPENAI_MODEL: "fixture",
    AI_DAILY_REQUESTS: "1",
  });
  const input = { text: "Source", instruction: "Improve clarity" };
  const result = await generate(s, input);
  assert.match(result.html, /<strong>Hello/);
  assert.doesNotMatch(result.html, /script|bad/);
  await assert.rejects(generate(s, input), /budget/);
});
test("Production safeguards, report dates, zero-safe samples and request cost limits", async (t) => {
  assert.throws(
    () => createStore({ NODE_ENV: "production", MEMORY: true }),
    /ADMIN_PASSWORD/,
  );
  const demo = createStore({ MEMORY: true });
  t.after(() => demo.db.close());
  const data = await report(demo, 90, { end: "2026-01-01" });
  assert.equal(data.points.at(-1).date, "2026-01-01");
  assert.ok(data.points.every((p) => p.sessions >= 0));
  assert.equal(
    data.points.slice(90).reduce((a, p) => a + p.sessions, 0),
    data.sources.reduce((a, r) => a + r.value, 0),
  );
  const s = createStore({
    MEMORY: true,
    ADMIN_PASSWORD: token(),
    APP_SECRET: token(),
    OPENAI_API_KEY: token(),
    OPENAI_MODEL: "fixture",
    AI_DAILY_USD: "0.00001",
    AI_INPUT_USD_PER_MILLION: "1",
    AI_OUTPUT_USD_PER_MILLION: "1",
    GOOGLE_CLIENT_SECRET: token(),
  });
  t.after(() => s.db.close());
  await assert.rejects(
    generate(s, { instruction: "Edit", text: s.config.GOOGLE_CLIENT_SECRET }),
    /secrets/,
  );
  await assert.rejects(
    generate(s, { instruction: "Edit", text: "Review" }),
    /cost limit/,
  );
});
