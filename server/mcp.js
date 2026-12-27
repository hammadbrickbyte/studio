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

export function mountMcp(app, s, auth, site) {
  const { put, get, drop, base } = s;
  s.db.exec(
    "CREATE TABLE IF NOT EXISTS grants(id TEXT PRIMARY KEY,name TEXT,redirect TEXT,created INTEGER,used INTEGER,serial TEXT)",
  );
  if (s.demo) s.run("DELETE FROM grants");
  const active = (clientId, serial) =>
    !!s.one("SELECT 1 FROM grants WHERE id=? AND serial=?", clientId, serial);
  const revoke = (id) => {
    s.run("DELETE FROM grants WHERE id=?", id);
    s.audit("mcp.revoked");
  };
  app.use(
    ["/mcp", "/register", "/authorize", "/token", "/revoke"],
    (req, res, next) => {
      if (req.get("origin") && req.get("origin") !== base)
        return res.sendStatus(403);
      next();
    },
  );
  const scope = "studio:read",
    resource = new URL("/mcp", base);
  const target = (url) => {
    if (!url || url.href !== resource.href)
      throw new InvalidTargetError("Wrong resource");
  };
  const validate = (scopes) => {
    if (scopes?.some((x) => x !== scope))
      throw new InvalidScopeError("Only studio:read is supported");
  };
  function load(kind, id, client) {
    const data = get(kind, id);
    if (
      !data ||
      data.clientId !== client.client_id ||
      !active(data.clientId, data.serial)
    )
      throw new InvalidGrantError("Invalid grant");
    return data;
  }
  function issue(clientId, serial) {
    s.audit("mcp.issued");
    const access_token = token(),
      refresh_token = token();
    put(
      "access",
      access_token,
      { clientId, serial, expiresAt: Math.floor(Date.now() / 1000) + 3600 },
      3600000,
    );
    put("refresh", refresh_token, { clientId, serial }, 30 * 86400000);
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
      if (
        !client.redirect_uris.includes(params.redirectUri) ||
        !/^[-_a-zA-Z0-9]{43}$/.test(params.codeChallenge)
      )
        throw new InvalidGrantError("Redirect or PKCE mismatch");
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
      return issue(client.client_id, grant.serial);
    },
    exchangeRefreshToken(client, id, scopes, url) {
      validate(scopes);
      target(url);
      const grant = load("refresh", id, client);
      drop("refresh", id);
      return issue(client.client_id, grant.serial);
    },
    verifyAccessToken(id) {
      const data = get("access", id);
      if (!data || !active(data.clientId, data.serial))
        throw new InvalidTokenError("Invalid token");
      s.run("UPDATE grants SET used=? WHERE id=?", Date.now(), data.clientId);
      return { ...data, token: id, scopes: [scope], resource };
    },
    revokeToken(client, { token: id }) {
      for (const kind of ["access", "refresh"])
        if (
          get(kind, id)?.clientId === client.client_id &&
          active(client.client_id, get(kind, id).serial)
        ) {
          drop(kind, id);
          revoke(client.client_id);
        }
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
      grant.serial = token();
      s.run(
        "INSERT OR REPLACE INTO grants VALUES(?,?,?,?,NULL,?)",
        grant.clientId,
        grant.name,
        grant.redirectUri,
        Date.now(),
        grant.serial,
      );
      s.audit("mcp.approved");
      put("code", code, grant, 120000);
      url.searchParams.set("code", code);
    } else {
      s.audit("mcp.denied");
      url.searchParams.set("error", "access_denied");
    }
    if (grant.state) url.searchParams.set("state", grant.state);
    res.json({ url: url.href });
  });
  app.get("/api/grants", auth, (_, res) =>
    res.json(s.all("SELECT id,name,redirect,created,used FROM grants")),
  );
  app.delete("/api/grants/:id", auth, (req, res) => {
    revoke(req.params.id);
    res.json({});
  });
  app.delete("/api/grants", auth, (_, res) => {
    s.run("DELETE FROM grants");
    s.audit("mcp.revoked_all");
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
      server.registerTool(
        "list_pages",
        {
          description: "List page titles, paths and statuses",
          inputSchema: {
            locale: z.enum(["en", "it", "fr", "nl", "de", "ru"]).optional(),
            offset: z.number().int().nonnegative().default(0),
            limit: z.number().int().min(1).max(100).default(25),
          },
        },
        wrap(({ locale, offset, limit }) =>
          site
            .list()
            .filter((p) => !locale || locale === p.lang)
            .slice(offset, offset + limit),
        ),
      );
      server.registerTool(
        "read_page",
        {
          description: "Read latest editorial copy by path",
          inputSchema: { path: z.string().max(220) },
        },
        wrap(({ path }) => {
          const p = site.read(path);
          if (!p.version && !p.existing) return null;
          return {
            path,
            lang: p.lang,
            title: p.title,
            description: p.desc,
            fields: p.fields,
            html: p.html,
            sections: p.sections,
          };
        }),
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
