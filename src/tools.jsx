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
      "Pages come from hammadbrickbyte/aurelium. Published versions are served by the Studio website process.",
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
      true,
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
      {s.demo && (
        <p className="notice">
          Local demo · Real Aurelium pages, sample reports and simulated email.
          Set ADMIN_PASSWORD and APP_SECRET in .env to start a separate live
          workspace.
        </p>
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
export function Marketing({ audience, draft, status }) {
  const [data, reload, error] = useData("mail");
  const [drafts] = useData("drafts");
  const [open, toggle] = useState(!!draft),
    [email, set] = useState(""),
    [consent, agree] = useState(false),
    [id, pick] = useState(draft || ""),
    [subject, title] = useState(""),
    [due, when] = useState("");
  const [copy] = useData(id ? "drafts/" + id : null);
  const active = data?.contacts.filter((c) => c.active).length;
  async function save() {
    if (audience) {
      await api("contact", { email, consent });
      set("");
      agree(false);
    } else {
      const time = new Date(due).getTime();
      if (!(time > Date.now())) throw Error("Choose a time in the future");
      if (
        !(await confirmAction(
          "Schedule for " + active + " subscribed contacts?",
        ))
      )
        return;
      await api("campaign", { draft: +id, due: time, subject });
      pick("");
      title("");
      when("");
    }
    toggle(false);
    reload();
    notify(audience ? "Contact added" : "Campaign scheduled");
  }
  if (!data) return <Empty>{error}</Empty>;
  return (
    <>
      <Heading
        title={audience ? "Audience" : "Campaigns"}
        sub={active + " subscribed contacts"}
      >
        <Button icon={RefreshCw} action={reload}>
          Refresh
        </Button>
        <Button primary icon={Plus} action={() => toggle(true)}>
          {audience ? "Add contact" : "New campaign"}
        </Button>
      </Heading>
      {status.demo && (
        <p className="notice">
          Email delivery is simulated. No messages leave this workspace.
        </p>
      )}
      {audience ? (
        <section className="box">
          {data.contacts.map((c) => (
            <div className="pageRow" key={c.email}>
              <div className="grow">
                <b>{c.email}</b>
                <small>Added {date(c.joined)}</small>
              </div>
              {c.active ? (
                <Button
                  action={async () => {
                    if (
                      await confirmAction(
                        "Unsubscribe this address from marketing emails?",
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
                <small>Unsubscribed</small>
              )}
            </div>
          ))}
          {!data.contacts.length && (
            <Empty>
              Add a contact with permission to receive marketing emails.
            </Empty>
          )}
        </section>
      ) : (
        <section className="box">
          {data.campaigns.map((c) => (
            <div className="pageRow" key={c.id}>
              <div className="grow">
                <b>{c.subject}</b>
                <small>
                  {date(c.due)} · {c.sent} sent · {c.queued} queued ·{" "}
                  {c.skipped} skipped · {c.failed} failed
                </small>
              </div>
              {c.cancelled ? (
                <small>Cancelled</small>
              ) : c.queued ? (
                <Button
                  action={async () => {
                    if (await confirmAction("Cancel pending deliveries?")) {
                      await api("campaign/" + c.id, null, "DELETE");
                      reload();
                    }
                  }}
                >
                  Cancel
                </Button>
              ) : (
                <span className="pill">Finished</span>
              )}
            </div>
          ))}
          {!data.campaigns.length && (
            <Empty>
              No campaigns yet. Write a draft in the AI editor, then schedule
              delivery.
            </Empty>
          )}
        </section>
      )}
      {open && (
        <Modal
          title={audience ? "Add contact" : "Schedule campaign"}
          close={() => toggle(false)}
        >
          <div className="stack">
            {audience ? (
              <>
                <label>
                  Email address
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => agree(e.target.checked)}
                  />
                  This contact opted in to marketing emails.
                </label>
              </>
            ) : (
              <>
                <label>
                  Saved email
                  <select value={id} onChange={(e) => pick(e.target.value)}>
                    <option value="">Choose a draft</option>
                    {drafts?.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </label>
                <a className="link" href="#editor?id=new">
                  Write a new draft →
                </a>
                <label>
                  Subject
                  <input
                    value={subject}
                    onChange={(e) => title(e.target.value)}
                  />
                </label>
                <label>
                  Delivery time (
                  {Intl.DateTimeFormat().resolvedOptions().timeZone})
                  <input
                    type="datetime-local"
                    value={due}
                    onChange={(e) => when(e.target.value)}
                  />
                </label>
                {copy && (
                  <div
                    className="result"
                    dangerouslySetInnerHTML={{ __html: copy.html }}
                  />
                )}
              </>
            )}
            <Button
              primary
              action={save}
              disabled={
                audience
                  ? !consent || !email
                  : !subject || !due || !id || !active
              }
            >
              {audience
                ? "Add contact"
                : "Schedule for " + active + " contacts"}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
