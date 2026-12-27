import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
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
import { PageEditor, Writing } from "./editor";
import { Marketing, Settings, Consent, Clarity } from "./tools";
import "@fontsource-variable/inter";
import "./style.css";
const routes = {
  overview: ["Overview", LayoutDashboard],
  pages: ["Website pages", Files],
  editor: ["AI editor", Sparkles],
  reports: ["Google reports", ChartNoAxesCombined],
  clarity: ["Microsoft Clarity", Activity],
  campaigns: ["Campaigns", Mail],
  audience: ["Audience", Users],
  mcp: ["Remote MCP", Workflow],
  integrations: ["Integrations", Plug],
};
const groups = [
  ["Workspace", "overview", "pages", "editor"],
  ["Analytics", "reports", "clarity"],
  ["Email marketing", "campaigns", "audience"],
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
  const [items, reload, error] = useData("pages");
  const [q, search] = useState(""),
    [lang, language] = useState(""),
    [status, filter] = useState("");
  const filtered = items
    ?.filter(
      (p) =>
        (!lang || lang === p.lang) &&
        (!status || status === p.status) &&
        (p.title + " " + p.path).toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => (b.updated || 0) - (a.updated || 0));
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
              placeholder="Search by title or URL"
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
            {["Synced", "Draft", "Published"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {items ? (
          <Table key={q + lang + status} items={filtered} />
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
  const [toast, setToast] = useState(null);
  useEffect(() => {
    const change = () => {
      go(location.hash);
      toggle(false);
      window.scrollTo(0, 0);
    };
    const logout = () => setStatus(false);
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
    return <Login reload={reload} />;
  if (!status) return <Empty>{error}</Empty>;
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
      case "campaigns":
      case "audience":
        return (
          <Marketing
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
      <aside className="sidebar">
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
          <div className="avatar">HA</div>
          <div className="grow">
            <b>Hammad</b>
            <small>Workspace owner</small>
          </div>
          {!status.demo && (
            <Button
              aria-label="Sign out"
              icon={LogOut}
              action={async () => {
                await api("logout", {});
                reload();
              }}
            />
          )}
        </footer>
      </aside>
      {open && <div className="veil" onClick={() => toggle(false)} />}
      <div className="work">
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
              Demo mode
            </a>
          ) : (
            <span>Admin</span>
          )}
          <a className="bare" title="Integrations" href="#integrations">
            <Plug size={18} />
          </a>
        </header>
        <main key={hash}>{content()}</main>
      </div>
      {toast && (
        <div role="status" className={"toast " + (toast.error ? "error" : "")}>
          {toast.message}
          <button className="bare" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
