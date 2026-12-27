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
  const active = document.querySelector("dialog[open]");
  if (active && error) {
    let alert = active.querySelector("[data-error]");
    if (!alert) {
      alert = document.createElement("p");
      alert.dataset.error = "1";
      alert.className = "notice";
      alert.setAttribute("role", "alert");
      active.append(alert);
    }
    alert.textContent = message;
    alert.scrollIntoView({ block: "nearest" });
    return;
  }
  window.dispatchEvent(
    new CustomEvent("toast", { detail: { message, error } }),
  );
}
export async function api(path, data, method = data ? "POST" : "GET", signal) {
  if (import.meta.env.MODE === "review")
    return (await import("../review/api.js")).requestLocal(
      path,
      data,
      method,
      signal,
    );
  const res = await fetch("/api/" + path, {
    signal,
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (res.status === 401 && path !== "login")
    window.dispatchEvent(new Event("logout"));
  const out = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok)
    throw Object.assign(Error(out.error || res.statusText), {
      status: res.status,
    });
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
      aria-label={rest["aria-label"] || rest.title}
      title={rest.title || rest["aria-label"]}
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
  const ref = React.useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className={"modal " + (wide ? "wide" : "")}
    >
      <div className="between">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X size={17} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function confirmAction(message) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "modal";
    d.setAttribute("aria-label", "Confirm action");
    const p = document.createElement("p");
    p.textContent = message;
    d.append(p);
    const row = document.createElement("div");
    row.className = "row";
    for (const label of ["Cancel", "Confirm"]) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = () => d.close(label);
      if (label === "Confirm") b.className = "primary";
      row.append(b);
    }
    d.append(row);
    document.body.append(d);
    d.onclose = () => {
      resolve(d.returnValue === "Confirm");
      d.remove();
    };
    d.showModal();
  });
}
export const date = (t) =>
  new Date(t).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function Empty({ children }) {
  return children ? (
    <p role="status" className="empty">
      {children}
    </p>
  ) : (
    <div className="skeleton" role="status" aria-label="Loading">
      <i />
      <i />
      <i />
    </div>
  );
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
        <div key={p.path} className="pageRow routeRow">
          <a className="grow row routeLink" href={pageUrl(p.path)}>
            <span className="file">
              <FileText size={18} />
            </span>
            <div className="grow">
              <b>{p.title}</b>
              <small>
                <code>{p.path}</code>
              </small>
            </div>
          </a>
          <small className="meta">
            {languages[p.lang]} · {p.type}
            <br />
            {p.updated
              ? p.editor + " · " + date(p.updated)
              : "Source " + p.revision?.slice(0, 7)}
          </small>
          <span className={"pill " + p.status}>
            {p.status === "Synced" ? <Check size={13} /> : null}
            {p.status}
          </span>
          <a
            className="bare"
            title={"Preview " + p.path}
            href={pageUrl(p.path) + "&preview=1"}
          >
            <ArrowUpRight size={16} />
          </a>
        </div>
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
