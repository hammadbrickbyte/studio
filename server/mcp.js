import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidScopeError,
  InvalidTargetError,
  InvalidTokenError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { check, token } from "./store.js";
import { report } from "./integrations.js";

export function mountMcp(app, s, auth) {
  const { put, get, drop, base } = s;
  const scope = "studio:read",
    resource = new URL("/mcp", base);
  const target = (url) => {
    if (url && url.href !== resource.href)
      throw new InvalidTargetError("Wrong resource");
  };
  const validate = (scopes) => {
    if (scopes?.some((x) => x !== scope))
      throw new InvalidScopeError("Only studio:read is supported");
  };
  function load(kind, id, client) {
    const data = get(kind, id);
    if (!data || data.clientId !== client.client_id)
      throw new InvalidGrantError("Invalid grant");
    return data;
  }
  function issue(clientId) {
    const access_token = token(),
      refresh_token = token();
    put(
      "access",
      access_token,
      { clientId, expiresAt: Math.floor(Date.now() / 1000) + 3600 },
      3600000,
    );
    put("refresh", refresh_token, { clientId }, 30 * 86400000);
    return {
      access_token,
      refresh_token,
      token_type: "Bearer",
      expires_in: 3600,
      scope,
    };
  }
  const provider = {
    clientsStore: {
      getClient: (id) => get("client", id),
      registerClient(client) {
        for (const uri of client.redirect_uris) {
          const url = new URL(uri);
          const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
            url.hostname,
          );
          if (
            url.username ||
            url.password ||
            url.hash ||
            !(
              url.protocol === "https:" ||
              (loopback && url.protocol === "http:")
            )
          )
            throw new InvalidClientMetadataError(
              "Use HTTPS or loopback redirects",
            );
        }
        put("client", client.client_id, client, 90 * 86400000);
        return client;
      },
    },
    authorize(client, params, res) {
      validate(params.scopes);
      target(params.resource);
      const id = token();
      put(
        "consent",
        id,
        {
          ...params,
          clientId: client.client_id,
          name: client.client_name || "Unknown app",
        },
        600000,
      );
      res.redirect("/#consent/" + id);
    },
    challengeForAuthorizationCode(client, code) {
      return load("code", code, client).codeChallenge;
    },
    exchangeAuthorizationCode(client, code, verifier, redirect, url) {
      target(url);
      const grant = load("code", code, client);
      if (grant.redirectUri !== redirect)
        throw new InvalidGrantError("Redirect mismatch");
      drop("code", code);
      return issue(client.client_id);
    },
    exchangeRefreshToken(client, id, scopes, url) {
      validate(scopes);
      target(url);
      load("refresh", id, client);
      drop("refresh", id);
      return issue(client.client_id);
    },
    verifyAccessToken(id) {
      const data = get("access", id);
      if (!data) throw new InvalidTokenError("Invalid token");
      return { ...data, token: id, scopes: [scope], resource };
    },
    revokeToken(client, { token: id }) {
      for (const kind of ["access", "refresh"])
        if (get(kind, id)?.clientId === client.client_id) drop(kind, id);
    },
  };
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(base),
      resourceServerUrl: resource,
      scopesSupported: [scope],
      resourceName: "Studio",
    }),
  );
  app.get("/api/consent/:id", auth, (req, res) => {
    const grant = get("consent", req.params.id);
    check(grant, "Request expired", 404);
    res.json({ name: grant.name, redirect: grant.redirectUri });
  });
  app.post("/api/consent/:id", auth, (req, res) => {
    const grant = get("consent", req.params.id);
    check(grant, "Request expired", 404);
    drop("consent", req.params.id);
    const url = new URL(grant.redirectUri);
    if (req.body.approve === true) {
      const code = token();
      put("code", code, grant, 120000);
      url.searchParams.set("code", code);
    } else url.searchParams.set("error", "access_denied");
    if (grant.state) url.searchParams.set("state", grant.state);
    res.json({ url: url.href });
  });
  app.delete("/api/grants", auth, (_, res) => {
    s.run(
      "DELETE FROM secrets WHERE kind IN ('consent','code','access','refresh')",
    );
    res.json({});
  });
  app.all(
    "/mcp",
    requireBearerAuth({
      verifier: provider,
      requiredScopes: [scope],
      resourceMetadataUrl: base + "/.well-known/oauth-protected-resource/mcp",
    }),
    async (req, res) => {
      if (req.method !== "POST") return res.sendStatus(405);
      const server = new McpServer({ name: "studio", version: "1.0.0" });
      const wrap = (fn) => async (args) => ({
        content: [{ type: "text", text: JSON.stringify(await fn(args)) }],
      });
      server.registerTool(
        "google_report",
        {
          description: "Read GA4 and Search Console data",
          inputSchema: { days: z.enum(["7", "30", "90"]).default("30") },
        },
        wrap(({ days }) => report(s, Number(days))),
      );
      server.registerTool(
        "list_drafts",
        { description: "List saved content" },
        wrap(() =>
          s.all("SELECT id,title,updated FROM drafts ORDER BY updated DESC"),
        ),
      );
      server.registerTool(
        "read_draft",
        {
          description: "Read a draft by ID",
          inputSchema: { id: z.number().int().positive() },
        },
        wrap(
          ({ id }) =>
            s.one("SELECT title,html FROM drafts WHERE id=?", id) || null,
        ),
      );
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      res.on("close", () => server.close());
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    },
  );
}
