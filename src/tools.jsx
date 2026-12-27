import React, { useState } from "react";
import {
  Button,
  confirmAction,
  Heading,
  Modal,
  Empty,
  useData,
  notify,
  api,
  date,
} from "./ui";
import {
  Plus,
  Copy,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Mail,
  ChartNoAxesCombined,
  Activity,
  Sparkles,
  Workflow,
  Globe2,
} from "lucide-react";
export function Settings({ status: s, reload, mcp }) {
  const [clients, refresh] = useData(mcp ? "grants" : null);
  if (mcp && s.review)
    return (
      <>
        <Heading title="Remote MCP" sub="Available on the Studio server" />
        <section className="box pad stack">
          <h2>Connect a read-only client</h2>
          <p>
            On the private Node server, copy the endpoint from this screen and
            add it to your MCP client. Sign in and review the requested access
            before approving. Revoke it here at any time.
          </p>
          <p>
            This preview has no OAuth endpoint or client access to your local
            drafts.
          </p>
          <a className="link" href="#integrations">
            Back to integrations
          </a>
        </section>
      </>
    );
  if (mcp)
    return (
      <>
        <Heading
          title="Remote MCP"
          sub="Connect a compatible AI client using OAuth 2.1."
        />
        <section className="box pad stack">
          <h2>Streamable HTTP endpoint</h2>
          <div className="row">
            <input value={s.mcp} readOnly />
            <Button
              icon={Copy}
              action={async () => {
                await navigator.clipboard.writeText(s.mcp);
                notify("Endpoint copied");
              }}
            >
              Copy
            </Button>
          </div>
          <p>
            Add this URL to your client, sign in to Studio and verify the
            redirect address before approving. Remote connections require a
            public HTTPS host.
          </p>
          <h2>Read-only access</h2>
          {[
            "google_report",
            "list_drafts",
            "read_draft",
            "list_pages",
            "read_page",
          ].map((name) => (
            <code key={name}>{name}</code>
          ))}
          <h2>Connected clients · studio:read</h2>
          {clients?.map((c) => (
            <div className="between" key={c.id}>
              <div>
                <b>{c.name}</b>
                <p>
                  <code>{c.redirect}</code>
                </p>
                <small>Last use · {c.used ? date(c.used) : "Never"}</small>
              </div>
              <Button
                action={async () => {
                  if (await confirmAction("Revoke this client?")) {
                    await api(
                      "grants/" + encodeURIComponent(c.id),
                      null,
                      "DELETE",
                    );
                    refresh();
                  }
                }}
              >
                Revoke
              </Button>
            </div>
          ))}
          {!clients?.length && <p>No approvals yet.</p>}
          <Button
            action={async () => {
              if (
                await confirmAction(
                  "Revoke access for all connected MCP clients?",
                )
              ) {
                await api("grants", null, "DELETE");
                refresh();
                notify("All MCP access revoked");
              }
            }}
          >
            Revoke all access
          </Button>
        </section>
      </>
    );
  const cards = [
    [
      Globe2,
      "Aurelium website",
      true,
      s.review
        ? "Reviewed Aurelium snapshot. All edits stay in this browser."
        : "Pages come from hammadbrickbyte/aurelium. Published versions are served by the Studio website process.",
      "#pages",
    ],
    [
      ChartNoAxesCombined,
      "Google reports",
      s.google,
      "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GA4_PROPERTY_ID or GSC_SITE_URL.",
      "#reports",
    ],
    [
      Sparkles,
      "OpenAI",
      s.ai,
      "Configure OPENAI_API_KEY for generation, rewriting and translation.",
      "#editor",
    ],
    [
      Activity,
      "Microsoft Clarity",
      s.tracking || s.clarity,
      "Set CLARITY_PROJECT_ID for consent-based tracking and CLARITY_API_TOKEN for insights.",
      "#clarity",
    ],
    [
      Mail,
      "Resend",
      s.mail,
      "Set RESEND_API_KEY, MAIL_FROM and MAIL_ADDRESS to enable delivery.",
      "#campaigns",
    ],
    [
      Workflow,
      "Remote MCP",
      !s.review,
      "OAuth and read-only tools for AI clients.",
      "#mcp",
    ],
  ];
  return (
    <>
      <Heading
        title="Integrations"
        sub="Manage services for Aurelium Studio."
      />
      {s.review ? (
        <p className="notice">
          Private preview · Changes stay in this browser and are lost if you
          clear site data. Reports are samples. Only use test addresses. No
          external services are connected.
        </p>
      ) : (
        s.demo && (
          <p className="notice">
            Local demo · Real Aurelium pages, sample reports and simulated
            email. Set ADMIN_PASSWORD and APP_SECRET in .env to start a separate
            live workspace.
          </p>
        )
      )}
      <div className="cards">
        {cards.map(([Icon, name, ready, desc, url]) => (
          <section className="box pad stack" key={name}>
            <div className="between">
              <Icon color="#395ff5" />
              <span className={"pill " + (ready ? "Synced" : "Draft")}>
                {ready ? "Configured" : "Setup needed"}
              </span>
            </div>
            <h2>{name}</h2>
            <p>{desc}</p>
            <div className="between">
              <a className="link" href={url}>
                Open <ArrowRight size={15} />
              </a>
              {url === "#reports" && (
                <Button
                  disabled={!s.googleReady}
                  action={async () => {
                    if (s.google) {
                      await api("google", null, "DELETE");
                      reload();
                    } else location.assign((await api("google/start", {})).url);
                  }}
                >
                  {s.google ? "Disconnect" : "Connect Google"}
                </Button>
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
export function Consent({ id }) {
  const [client, , error] = useData("consent/" + id);
  if (!client) return <Empty>{error}</Empty>;
  const answer = async (approve) =>
    location.assign((await api("consent/" + id, { approve })).url);
  return (
    <div className="box pad stack limited">
      <ShieldCheck />
      <h1>Allow read access?</h1>
      <p>
        {client.name} wants to read all writing drafts, pages (including
        unpublished copy) and Google reports using studio:read. Only approve a
        redirect you trust.
      </p>
      <code>{client.redirect}</code>
      <div className="row">
        <Button action={() => answer(false)}>Deny</Button>
        <Button primary action={() => answer(true)}>
          Allow access
        </Button>
      </div>
    </div>
  );
}
export function Clarity({ status }) {
  const [report, set] = useState(null),
    items = report?.items;
  return (
    <>
      <Heading
        title="Microsoft Clarity"
        sub={
          status.tracking
            ? "Website tracking requires visitor consent."
            : "Tracking is off."
        }
      >
        <Button icon={RefreshCw} action={async () => set(await api("clarity"))}>
          Load insights
        </Button>
      </Heading>
      <p className="notice">
        {status.demo ? "Sample insights" : "Clarity data"} · Last 3 days. Each
        export is cached for four hours.{" "}
        {report && "Last refreshed " + date(report.refreshed)}{" "}
        <a
          className="link"
          href={
            status.project
              ? "https://clarity.microsoft.com/projects/view/" +
                status.project +
                "/dashboard"
              : "https://clarity.microsoft.com/"
          }
          target="_blank"
          rel="noreferrer"
        >
          Open Clarity ↗
        </a>
      </p>
      <div className="cards">
        {items?.map(({ metricName, information }, i) => (
          <section key={i} className="box pad stack">
            <h2>{metricName}</h2>
            {information?.map((obj, j) => (
              <div className="stack" key={j}>
                {Object.entries(obj).map(([key, v]) => (
                  <div key={key} className="between">
                    <span>
                      {key.replace(/[A-Z]/g, (x) => " " + x.toLowerCase())}
                    </span>
                    <b>{String(v)}</b>
                  </div>
                ))}
              </div>
            ))}
          </section>
        ))}
      </div>
      {items && !items.length && <Empty>No recent sessions</Empty>}
    </>
  );
}
function Automations({ data, reload, drafts }) {
  const [f, set] = useState(data.automation);
  const change = (patch) => set({ ...f, ...patch });
  return (
    <>
      <Heading
        title="Automations"
        sub="Only new verified opt-ins enter the sequence."
      />
      <div className="box pad stack limited">
        <h2>
          Welcome and follow-up · {data.automation.enabled ? "On" : "Off"}
        </h2>
        <p>
          Draft titles become subject lines. Saving takes a snapshot of both
          messages. Unsubscribes, complaints and bounces stop pending messages.
          Switching off cancels queued steps.
        </p>
        {["welcome", "follow"].map((k) => (
          <label key={k}>
            {k === "welcome" ? "Welcome email" : "Follow-up email"}
            <select
              value={f[k] || ""}
              onChange={(e) => change({ [k]: +e.target.value })}
            >
              <option value="">Choose a template</option>
              {drafts?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Delay in hours
          <input
            type="number"
            min="1"
            max="720"
            value={f.hours}
            onChange={(e) => change({ hours: +e.target.value })}
          />
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={f.test}
            disabled={!data.enabled}
            onChange={(e) => change({ test: e.target.checked })}
          />
          Test sink only
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={f.enabled}
            onChange={(e) => change({ enabled: e.target.checked })}
          />
          Enable sequence
        </label>
        <Button
          primary
          disabled={!f.welcome || !f.follow}
          action={async () => {
            if (
              !(await confirmAction(
                f.enabled
                  ? (f.test ? "Simulate" : "Send live") +
                      " a welcome message to each future opt-in and follow up after " +
                      f.hours +
                      " hours?"
                  : "Disable the sequence and cancel pending steps?",
              ))
            )
              return;
            await api("automation", { ...f, confirm: true });
            reload();
            notify("Sequence saved");
          }}
        >
          Save automation
        </Button>
      </div>
    </>
  );
}
export function Marketing({ section, audience, draft }) {
  const [data, reload, error] = useData("mail"),
    [drafts] = useData("drafts");
  const blank = {
    emails: "",
    source: "",
    evidence: "",
    consent: false,
    draft: +draft || 0,
    subject: "",
    preheader: "",
    reply: "",
    segment: "",
    test: true,
    due: "",
  };
  const [form, set] = useState(blank),
    [open, toggle] = useState(!!draft),
    [review, show] = useState(null),
    [problem, fail] = useState("");
  if (!data) return <Empty>{error}</Empty>;
  if (section === "automations")
    return <Automations data={data} drafts={drafts} reload={reload} />;
  const activity = section === "activity",
    active = data.contacts.filter((c) => c.active && c.evidence).length;
  const change = (patch) => {
    set({ ...form, ...patch });
    show(null);
    fail("");
  };
  const field = (k, label, type = "text") => (
    <label>
      {label}
      <input
        type={type}
        value={form[k]}
        onChange={(e) => change({ [k]: e.target.value })}
      />
    </label>
  );
  const save = async () => {
    try {
      const emails = form.emails.split(/[\s,;]+/).filter(Boolean),
        due = new Date(form.due).getTime();
      if (!review) {
        if (!audience && !(due > Date.now()))
          throw Error("Choose a future delivery time.");
        show(
          await api(
            audience ? "contact" : "campaign/preview",
            audience ? { ...form, emails, commit: false } : { ...form, due },
          ),
        );
        return;
      }
      if (audience)
        await api("contact", {
          ...form,
          emails,
          commit: true,
          count: review.included,
        });
      else
        await api("campaign", {
          key: review.key,
          count: review.included,
          confirm: true,
        });
      toggle(false);
      change(blank);
      reload();
      notify(audience ? "Audience updated" : "Campaign scheduled");
    } catch (e) {
      fail(e.message);
      show(null);
    }
  };
  return (
    <>
      <Heading
        title={activity ? "Activity" : audience ? "Audience" : "Campaigns"}
        sub={
          active +
          " eligible contacts · " +
          (data.enabled ? "Verified sender configured" : "Test delivery only")
        }
      >
        <Button icon={RefreshCw} action={reload}>
          Refresh
        </Button>
        {!activity && (
          <Button icon={Plus} primary action={() => toggle(true)}>
            {audience ? "Import contacts" : "New campaign"}
          </Button>
        )}
      </Heading>
      {!data.enabled && (
        <p className="notice">
          Email stays in the local test sink. Simulated jobs never contact a
          provider.
        </p>
      )}
      <section className="box">
        {activity ? (
          <>
            {data.activity.map((a, i) => (
              <div key={i} className="pageRow">
                <div className="grow">
                  <b>
                    #{a.campaign} · {a.subject}
                  </b>
                  <small>
                    {a.updated ? date(a.updated) : "Legacy"} · {a.attempts}{" "}
                    attempts
                  </small>
                  {a.failure && (
                    <p>
                      {a.failure}
                      {a.status === "queued" ? " · Retry " + date(a.retry) : ""}
                    </p>
                  )}
                </div>
                <span className="pill">{a.status}</span>
              </div>
            ))}
            {!data.activity.length && <Empty>No queued deliveries</Empty>}
          </>
        ) : audience ? (
          <>
            {data.contacts.map((c) => (
              <div key={c.email} className="pageRow">
                <div className="grow">
                  <b>{c.email}</b>
                  <small>
                    {date(c.joined)} · {c.source || "Missing evidence"}
                  </small>
                  <p>{c.evidence}</p>
                </div>
                {c.active ? (
                  <Button
                    action={async () => {
                      if (
                        await confirmAction(
                          "Unsubscribe this address and suppress pending mail?",
                        )
                      ) {
                        await api("contact", { email: c.email }, "DELETE");
                        reload();
                      }
                    }}
                  >
                    Unsubscribe
                  </Button>
                ) : (
                  <small>Suppressed</small>
                )}
              </div>
            ))}
            {!data.contacts.length && (
              <Empty>Import subscribers with explicit opt-in evidence.</Empty>
            )}
          </>
        ) : (
          <>
            {data.campaigns.map((c) => (
              <div className="pageRow row" key={c.id}>
                <div className="grow">
                  <b>{c.subject}</b>
                  <small>
                    {date(c.due)} · {c.test ? "Test sink" : "Live"}{" "}
                    {c.triggered ? "· Automation" : ""}
                  </small>
                  <p>
                    {[
                      "queued",
                      "accepted",
                      "delivered",
                      "simulated",
                      "failed",
                      "suppressed",
                      "bounced",
                      "complained",
                    ]
                      .filter((k) => c[k])
                      .map((k) => c[k] + " " + k)
                      .join(" · ")}
                  </p>
                </div>
                {c.cancelled ? (
                  <small>Cancelled</small>
                ) : c.queued ? (
                  <div className="row">
                    <Button
                      action={async () => {
                        await api("campaign/" + c.id, { pause: !c.paused });
                        reload();
                      }}
                    >
                      {c.paused ? "Resume" : "Pause"}
                    </Button>
                    <Button
                      action={async () => {
                        if (await confirmAction("Cancel queued deliveries?")) {
                          await api("campaign/" + c.id, null, "DELETE");
                          reload();
                        }
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <small>Processed</small>
                )}
              </div>
            ))}
            {!data.campaigns.length && (
              <Empty>
                Choose a saved template to schedule your first campaign.
              </Empty>
            )}
          </>
        )}
      </section>
      {open && (
        <Modal
          title={audience ? "Import subscribers" : "Schedule campaign"}
          close={() => toggle(false)}
        >
          {audience ? (
            <>
              <label>
                Email addresses · one per line, up to 1,000{" "}
                {import.meta.env.MODE === "review" &&
                  "· Test addresses only, e.g. test@example.com"}
                <textarea
                  rows={4}
                  value={form.emails}
                  onChange={(e) => change({ emails: e.target.value })}
                />
              </label>
              {field("source", "Opt-in source / segment")}
              {field("evidence", "Consent evidence and date")}
              <label className="row">
                <input
                  type="checkbox"
                  checked={form.consent}
                  onChange={(e) => change({ consent: e.target.checked })}
                />
                I verified marketing opt-in for every address.
              </label>
              {data.automation.enabled && (
                <p className="notice">
                  New subscribers will enter the{" "}
                  {data.automation.test ? "test" : "live"} welcome sequence.
                </p>
              )}
            </>
          ) : (
            <>
              <small>
                From {data.sender} · {data.address}
              </small>
              <label>
                Template
                <select
                  value={form.draft}
                  onChange={(e) => change({ draft: +e.target.value })}
                >
                  <option value={0}>Select saved draft</option>
                  {drafts?.map((d) => (
                    <option value={d.id} key={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </label>
              <a className="link" href="#editor?id=new">
                Write a new draft
              </a>
              {field("subject", "Subject")}
              {field("preheader", "Preheader")}
              {field("reply", "Reply-to (optional)", "email")}
              <label>
                Segment
                <select
                  value={form.segment}
                  onChange={(e) => change({ segment: e.target.value })}
                >
                  <option value="">All eligible subscribers</option>
                  {[
                    ...new Set(
                      data.contacts.map((c) => c.source).filter(Boolean),
                    ),
                  ].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {field(
                "due",
                "Send time · " +
                  Intl.DateTimeFormat().resolvedOptions().timeZone,
                "datetime-local",
              )}
              <label className="row">
                <input
                  type="checkbox"
                  checked={form.test}
                  disabled={!data.enabled}
                  onChange={(e) => change({ test: e.target.checked })}
                />
                Test sink only
              </label>
            </>
          )}
          {problem && (
            <p role="alert" className="notice">
              {problem}
            </p>
          )}
          {review && (
            <>
              <b>
                {review.included} included · {review.excluded} excluded
              </b>
              {review.html && (
                <>
                  <iframe
                    title="Email preview"
                    sandbox=""
                    srcDoc={review.html}
                    style={{ width: "100%", border: "1px solid #e3e7ef" }}
                  />
                  <details>
                    <summary>Plain text</summary>
                    <p style={{ whiteSpace: "pre-wrap" }}>{review.text}</p>
                  </details>
                  <p>
                    {form.test ? "Simulate" : "Send live"} to {review.included}{" "}
                    at {date(form.due)} ·{" "}
                    {Intl.DateTimeFormat().resolvedOptions().timeZone}
                  </p>
                </>
              )}
            </>
          )}
          <Button
            primary
            action={save}
            disabled={
              review ? !review.included : audience ? !form.consent : !form.draft
            }
          >
            {!review
              ? "Review audience"
              : audience
                ? "Confirm import"
                : form.test
                  ? "Schedule test"
                  : "Confirm live delivery"}
          </Button>
        </Modal>
      )}
    </>
  );
}
