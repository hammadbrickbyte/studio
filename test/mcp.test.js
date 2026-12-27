import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createServer } from "node:http";
import { once } from "node:events";
import { create } from "../server/index.js";
import { hash, token } from "../server/store.js";
test("MCP SDK, consent, exact redirect, PKCE, token rotation and revocation", async (t) => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const password = token(),
    { app, s } = create({
      MEMORY: true,
      ADMIN_PASSWORD: password,
      APP_SECRET: token(),
      BASE_URL: base,
    });
  server.on("request", app);
  t.after(() => {
    server.close();
    s.db.close();
  });
  const resource = base + "/mcp",
    redirect_uri = "http://localhost:4567/callback";
  let cookie = "";
  const post = (path, data) =>
    fetch(base + path, {
      method: "POST",
      headers: { origin: base, cookie, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  assert.equal((await fetch(base + "/api/pages")).status, 401);
  assert.equal(
    (await fetch(resource, { headers: { origin: "https://example.org" } }))
      .status,
    403,
  );
  const metadata = await (
    await fetch(base + "/.well-known/oauth-authorization-server")
  ).json();
  assert.equal(metadata.token_endpoint, base + "/token");
  assert.equal(
    (
      await (
        await fetch(base + "/.well-known/oauth-protected-resource/mcp")
      ).json()
    ).resource,
    resource,
  );
  const login = await post("/api/login", { password });
  cookie = login.headers.get("set-cookie").split(";")[0];
  const { client_id } = await (
    await post("/register", {
      client_name: "Studio fixture",
      redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    })
  ).json();
  assert.ok(client_id);
  const code_verifier = token();
  const authorize = (uri = redirect_uri) =>
    fetch(
      base +
        "/authorize?" +
        new URLSearchParams({
          resource,
          client_id,
          response_type: "code",
          state: "fixture",
          scope: "studio:read",
          redirect_uri: uri,
          code_challenge: hash(code_verifier),
          code_challenge_method: "S256",
        }),
      { redirect: "manual" },
    );
  assert.doesNotMatch(
    (await authorize(redirect_uri + "x")).headers.get("location") || "",
    /consent/,
  );
  const approve = async (approve) => {
    const id = (await authorize()).headers.get("location").split("/").at(-1);
    const { url } = await (
      await post("/api/consent/" + id, { approve })
    ).json();
    assert.equal((await post("/api/consent/" + id, { approve })).status, 404);
    return new URL(url).searchParams;
  };
  assert.equal((await approve(false)).get("error"), "access_denied");
  const code = (await approve(true)).get("code");
  assert.ok(code);
  const exchange = (params) =>
    fetch(base + "/token", {
      method: "POST",
      body: new URLSearchParams({ client_id, resource, ...params }),
    });
  const grant = {
    grant_type: "authorization_code",
    code,
    redirect_uri,
    code_verifier,
  };
  assert.equal(
    (await exchange({ ...grant, code_verifier: token() })).status,
    400,
  );
  assert.equal(
    (await exchange({ ...grant, resource: base + "/other" })).status,
    400,
  );
  const tokens = await (await exchange(grant)).json();
  assert.ok(tokens.access_token, JSON.stringify(tokens));
  assert.equal((await exchange(grant)).status, 400);
  const client = new Client({ name: "Studio tests", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: {
        headers: { Authorization: "Bearer " + tokens.access_token },
      },
    }),
  );
  const { tools } = await client.listTools();
  assert.equal(tools.length, 5);
  const result = await client.callTool({
    name: "list_pages",
    arguments: { locale: "fr", limit: 2 },
  });
  assert.deepEqual(
    JSON.parse(result.content[0].text).map((x) => x.lang),
    ["fr", "fr"],
  );
  const refresh = {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  };
  const fresh = await (await exchange(refresh)).json();
  assert.ok(fresh.access_token);
  assert.equal((await exchange(refresh)).status, 400);
  const probe = (access) =>
    fetch(resource, { headers: { authorization: "Bearer " + access } });
  s.run(
    "UPDATE secrets SET expires=1 WHERE kind='access' AND id=?",
    hash(tokens.access_token),
  );
  assert.equal((await probe(tokens.access_token)).status, 401);
  await client.close();
  assert.equal(
    (
      await fetch(base + "/api/grants/" + client_id, {
        method: "DELETE",
        headers: { cookie, origin: base },
      })
    ).status,
    200,
  );
  assert.equal((await probe(fresh.access_token)).status, 401);
  assert.equal(
    (await exchange({ ...refresh, refresh_token: fresh.refresh_token })).status,
    400,
  );
});
