import React, { useEffect, useState } from "react";
import {
  X,
  ArrowUpRight,
  FileText,
  ChevronLeft,
  ChevronRight,
  Check,
} from "lucide-react";
export function notify(message, error = false) {
  window.dispatchEvent(
    new CustomEvent("toast", { detail: { message, error } }),
  );
}
export async function api(path, data, method = data ? "POST" : "GET") {
  const res = await fetch("/api/" + path, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (res.status === 401 && path !== "login")
    window.dispatchEvent(new Event("logout"));
  const out = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw Error(out.error || res.statusText);
  return out;
}
export function useData(path) {
  const [refresh, reload] = useState(0);
  const [value, set] = useState(null);
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    fail("");
    set(null);
    if (path)
      api(path)
        .then((v) => active && set(v))
        .catch((e) => active && fail(e.message));
    return () => {
      active = false;
    };
  }, [path, refresh]);
  return [value, () => reload((x) => x + 1), error, set];
}
export function Button({ children, action, primary, icon: Icon, ...rest }) {
  const [busy, set] = useState(false);
  return (
    <button
      className={primary ? "primary" : ""}
      {...rest}
      disabled={busy || rest.disabled}
      onClick={async (ev) => {
        if (!action) return;
        set(true);
        try {
          await action(ev);
        } catch (e) {
          notify(e.message, true);
        } finally {
          set(false);
        }
      }}
    >
      {Icon && <Icon size={16} />}
      {busy ? "Working…" : children}
    </button>
  );
}
export function Heading({ title, sub, children }) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row">{children}</div>
    </div>
  );
}
export function Modal({ title, children, close, wide }) {
  useEffect(() => {
    const handle = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [close]);
  return (
    <div className="shade">
      <section
        role="dialog"
        aria-label={title}
        aria-modal="true"
        className={"modal " + (wide ? "wide" : "")}
      >
        <div className="between">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X size={17} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export const date = (t) =>
  new Date(t).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function Empty({ children }) {
  return <p className="empty">{children || "Loading…"}</p>;
}
export const languages = {
  en: "English",
  de: "German",
  fr: "French",
  it: "Italian",
  nl: "Dutch",
  ru: "Russian",
};
export const pageUrl = (path) => "#page?path=" + encodeURIComponent(path);
export function Table({ items, limit = 12 }) {
  const [index, set] = useState(0);
  const current = Math.max(
    0,
    Math.min(index, Math.ceil(items.length / limit) - 1),
  );
  return (
    <>
      {items.slice(current * limit, (current + 1) * limit).map((p) => (
        <a key={p.path} href={pageUrl(p.path)} className="pageRow">
          <span className="file">
            <FileText size={18} />
          </span>
          <div className="grow">
            <b>{p.title}</b>
            <small>{p.path}</small>
          </div>
          <span className="language">{languages[p.lang]}</span>
          <span className={"pill " + p.status}>
            {p.status === "Synced" ? <Check size={13} /> : null}
            {p.status}
          </span>
          <ArrowUpRight size={16} />
        </a>
      ))}
      {!items.length && <Empty>No matching pages</Empty>}
      {items.length > limit && (
        <div className="pagination between">
          <small>
            {current * limit + 1} –{" "}
            {Math.min((current + 1) * limit, items.length)} of {items.length}
          </small>
          <div className="row">
            <Button
              aria-label="Previous"
              disabled={!current}
              icon={ChevronLeft}
              action={() => set(current - 1)}
            />
            <Button
              aria-label="Next"
              disabled={(current + 1) * limit >= items.length}
              icon={ChevronRight}
              action={() => set(current + 1)}
            />
          </div>
        </div>
      )}
    </>
  );
}
