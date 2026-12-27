import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Library,
  Files,
  Mail,
  ChartNoAxesCombined,
  Plug,
  PanelLeft,
  ChevronRight,
  Sparkles,
  LogOut,
  Globe2,
  Search,
  Plus,
  Users,
  Workflow,
  ExternalLink,
  ArrowRight,
  RefreshCw,
  X,
  Activity,
} from "lucide-react";
import {
  api,
  useData,
  Heading,
  Button,
  Empty,
  Table,
  languages,
  notify,
} from "./ui";
import { Reports } from "./reports";
import { Sync } from "./sync";
const PageEditor = React.lazy(() =>
  import("./editor").then((m) => ({ default: m.PageEditor })),
);
const Writing = React.lazy(() =>
  import("./editor").then((m) => ({ default: m.Writing })),
);
import { Marketing, Settings, Consent, Clarity } from "./tools";
import "@fontsource-variable/inter";
import "./style.css";
const routes = {
  overview: ["Overview", LayoutDashboard],
  pages: ["Website pages", Files],
  sync: ["Source sync", RefreshCw],
  templates: ["Templates", Library],
  automations: ["Automations", Workflow],
  activity: ["Activity", Activity],
  editor: ["AI editor", Sparkles],
  reports: ["Google reports", ChartNoAxesCombined],
  clarity: ["Microsoft Clarity", Activity],
  campaigns: ["Campaigns", Mail],
  audience: ["Audience", Users],
  mcp: ["Remote MCP", Workflow],
  integrations: ["Integrations", Plug],
};
const groups = [
  ["Workspace", "overview", "pages", "sync", "editor"],
  ["Analytics", "reports", "clarity"],
  [
    "Email marketing",
    "campaigns",
    "audience",
    "templates",
    "automations",
    "activity",
  ],
  ["Settings", "mcp", "integrations"],
];
function Brand() {
  return (
    <a className="brand" href="#overview">
      <svg width="31" height="32" viewBox="0 0 32 32" fill="currentColor">
        <path d="M1 9 17 1h14L15 9zm0 11 16-8h14l-16 8zm0 11 16-8h14l-16 8z" />
      </svg>
      Studio
    </a>
  );
}
function Login({ reload }) {
  const [password, set] = useState(""),
    [error, fail] = useState("");
  return (
    <div className="center">
      <form
        className="box stack"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("login", { password });
            reload();
          } catch (e) {
            fail(e.message);
          }
        }}
      >
        <Brand />
        <h2>Sign in to Aurelium</h2>
        <label>
          Workspace password
          <input
            autoFocus
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button className="primary">Sign in</button>
        <small>{error}</small>
      </form>
    </div>
  );
}
function Pages() {
  const [q, search] = useState(""),
    [query, debounce] = useState(""),
    [type, kind] = useState(""),
    [sort, order] = useState("Recent"),
    [lang, language] = useState(""),
    [status, filter] = useState("");
  useEffect(() => {
    const t = setTimeout(() => debounce(q), 220);
    return () => clearTimeout(t);
  }, [q]);
  const [items, reload, error] = useData(
    "pages?q=" + encodeURIComponent(query),
  );
  const filtered = items
    ?.filter(
      (p) =>
        (!type || p.type === type) &&
        (!lang || lang === p.lang) &&
        (status ? p.status === status : p.status !== "Archived"),
    )
    .sort((a, b) =>
      sort === "Title"
        ? a.title.localeCompare(b.title)
        : sort === "URL"
          ? a.path.localeCompare(b.path)
          : (b.updated || 0) - (a.updated || 0),
    );
  return (
    <>
      <Heading
        title="Website pages"
        sub={
          items &&
          items.length +
            " pages across " +
            new Set(items.map((i) => i.lang)).size +
            " languages"
        }
      >
        <Button action={reload} icon={RefreshCw}>
          Refresh
        </Button>
        <a className="btn primary" href="#new">
          <Plus />
          New page
        </a>
      </Heading>
      <section className="box">
        <div className="filters row">
          <label className="search">
            <Search size={17} />
            <input
              aria-label="Search pages"
              placeholder="Title, URL or copy"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="Language"
            value={lang}
            onChange={(e) => language(e.target.value)}
          >
            <option value="">All languages</option>
            {Object.entries(languages).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All statuses</option>
            {[
              "Synced",
              "Draft",
              "Published",
              "Pending changes",
              "Conflict",
              "Scheduled",
              "Failed",
              "Archived",
              "Removed",
              "Redirect",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="Page type"
            value={type}
            onChange={(e) => kind(e.target.value)}
          >
            <option value="">All types</option>
            {[
              "Standard",
              "Guide",
              "Landing",
              "Service",
              "Case study",
              "Policy",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            {["Recent", "Title", "URL"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button
            className="bare"
            onClick={() => {
              search("");
              language("");
              kind("");
              filter("");
              order("Recent");
            }}
          >
            Clear filters
          </button>
        </div>
        {items ? (
          <Table key={query + lang + status + type + sort} items={filtered} />
        ) : (
          <Empty>{error}</Empty>
        )}
      </section>
    </>
  );
}
function App() {
  const [status, reload, error, setStatus] = useData("status");
  const [hash, go] = useState(location.hash);
  const [open, toggle] = useState(false);
  const [expired, expire] = useState(false),
    [offline, disconnect] = useState(!navigator.onLine);
  const menu = React.useRef(null),
    work = React.useRef(null);
  useEffect(() => {
    const change = () => disconnect(!navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
  }, []);
  useEffect(() => {
    if (!open || !menu.current || innerWidth > 950) return;
    const main = work.current,
      button = document.querySelector("[aria-label='Toggle navigation']");
    main.inert = true;
    menu.current.querySelector("a").focus();
    const key = (e) => {
      if (e.key === "Escape") toggle(false);
      if (e.key !== "Tab") return;
      const links = [...menu.current.querySelectorAll("a,button")];
      const first = links[0],
        last = links.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      main.inert = false;
      button?.focus();
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    const change = () => {
      go(location.hash);
      toggle(false);
      window.scrollTo(0, 0);
    };
    const logout = () => {
      document
        .querySelectorAll("dialog[open]")
        .forEach((d) =>
          d.dispatchEvent(new Event("cancel", { cancelable: true })),
        );
      expire(true);
    };
    let timer;
    const show = (e) => {
      clearTimeout(timer);
      setToast(e.detail);
      timer = setTimeout(() => setToast(null), 5000);
    };
    window.addEventListener("hashchange", change);
    window.addEventListener("logout", logout);
    window.addEventListener("toast", show);
  }, []);
  if (status === false || error === "Sign in required")
    return (
      <Login
        reload={() => {
          expire(false);
          reload();
        }}
      />
    );
  if (!status)
    return error ? (
      <div className="empty">
        <p role="alert">{error}</p>
        <button onClick={reload}>Try again</button>
      </div>
    ) : (
      <Empty />
    );
  const [key, query] = hash.slice(1).split("?");
  const section = key?.split("/")[0] || "overview";
  const active = ["new", "page"].includes(section) ? "pages" : section;
  const args = new URLSearchParams(query);
  const content = () => {
    switch (section) {
      case "overview":
      case "reports":
        return <Reports overview={section === "overview"} status={status} />;
      case "pages":
        return <Pages />;
      case "page":
      case "new":
        return <PageEditor status={status} path={args.get("path")} />;
      case "editor":
        return <Writing id={args.get("id")} status={status} />;
      case "sync":
        return <Sync />;
      case "templates":
        return <Writing status={status} />;
      case "automations":
      case "activity":
      case "campaigns":
      case "audience":
        return (
          <Marketing
            section={section}
            audience={section === "audience"}
            draft={args.get("draft")}
            status={status}
          />
        );
      case "clarity":
        return <Clarity status={status} />;
      case "consent":
        return <Consent id={hash.split("/")[1]} />;
      default:
        return (
          <Settings status={status} reload={reload} mcp={section === "mcp"} />
        );
    }
  };
  return (
    <div className={open ? "app toggled" : "app"}>
      <aside className="sidebar" ref={menu}>
        <Brand />
        <a
          className="site"
          href="https://aureliumstudio.com"
          target="_blank"
          rel="noreferrer"
        >
          <span className="monogram">a</span>
          <div className="grow">
            <b>Aurelium</b>
            <small>aureliumstudio.com</small>
          </div>
          <ExternalLink size={14} />
        </a>
        {groups.map(([name, ...keys]) => (
          <nav key={name}>
            <strong>{name}</strong>
            {keys.map((k) => {
              const [label, Icon] = routes[k];
              return (
                <a
                  className={active === k ? "active" : ""}
                  key={k}
                  aria-current={active === k ? "page" : undefined}
                  href={"#" + k}
                >
                  <Icon size={18} />
                  {label}
                </a>
              );
            })}
          </nav>
        ))}
        <footer>
          <div className="avatar">
            <Users size={16} />
          </div>
          <div className="grow">
            <b>
              {status.review
                ? "Browser storage"
                : status.demo
                  ? "Local demo"
                  : "Owner"}
            </b>
            <small>Aurelium Studio</small>
          </div>
          {status.review && (
            <a
              href="/signout-with-chatgpt?return_to=/"
              target="_top"
              className="bare"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </a>
          )}
          {!status.demo && (
            <Button
              aria-label="Sign out"
              icon={LogOut}
              action={async () => {
                await api("logout", {});
                expire(false);
                reload();
              }}
            />
          )}
        </footer>
      </aside>
      {open && <div className="veil" onClick={() => toggle(false)} />}
      <div ref={work} className="work">
        <header>
          <button
            className="bare"
            aria-label="Toggle navigation"
            onClick={() => toggle(!open)}
          >
            <PanelLeft size={18} />
          </button>
          <i />
          <span>Aurelium</span>
          <ChevronRight size={14} />
          <b>{routes[active]?.[0] || "Authorize"}</b>
          <div className="spacer" />
          {status.demo ? (
            <a className="demo" href="#integrations">
              <span />
              {status.review ? "Private preview" : "Demo mode"}
            </a>
          ) : (
            <b className="pill">{status.environment}</b>
          )}
          <a className="bare" title="Integrations" href="#integrations">
            <Plug size={18} />
          </a>
        </header>
        {offline && (
          <p className="notice" role="alert">
            Offline. Keep this tab open until your changes are saved.
          </p>
        )}
        <main key={hash}>
          <React.Suspense fallback={<Empty />}>{content()}</React.Suspense>
        </main>
        {expired && <Login reload={() => expire(false)} />}
      </div>
      {toast && (
        <div role="status" className={"toast " + (toast.error ? "error" : "")}>
          {toast.message}
          <button
            aria-label="Dismiss notification"
            className="bare"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
