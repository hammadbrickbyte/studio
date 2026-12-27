import React from "react";
import {
  Heading,
  Button,
  Empty,
  useData,
  api,
  date,
  pageUrl,
  notify,
} from "./ui";
import { RefreshCw } from "lucide-react";
export function Sync() {
  const [r, reload, error] = useData("sync");
  return (
    <>
      <Heading title="Source sync" sub="Aurelium · Reviewed Git checkout">
        <Button
          icon={RefreshCw}
          action={async () => {
            const data = await api("sync", {});
            reload();
            notify(data.changed ? "Index updated" : "Already up to date");
          }}
        >
          Refresh local index
        </Button>
      </Heading>
      <p className="notice">
        {import.meta.env.MODE === "review"
          ? "Refresh checks this private preview’s bundled files against the reviewed commit. Your drafts and releases stay in this browser."
          : "Git provides layouts, media and original text. Studio stores private drafts and serves published versions in its integrated website process. A separate deployment cannot see these edits."}
      </p>
      {!r ? (
        <Empty>{error}</Empty>
      ) : (
        <>
          <section className="box pad stack">
            <div className="between">
              <h2>
                {Object.values(r.counts).reduce((a, b) => a + b, 0)} validated
                routes
              </h2>
              <small>Indexed {date(r.created)}</small>
            </div>
            <a
              className="link"
              href={
                "https://github.com/hammadbrickbyte/aurelium/commit/" +
                r.revision
              }
              target="_blank"
              rel="noreferrer"
            >
              <code>{r.revision}</code>
            </a>
            <div className="row">
              {Object.entries(r.counts).map(([k, n]) => (
                <span className="pill" key={k}>
                  {k.toUpperCase()} · {n}
                </span>
              ))}
            </div>
            <p>
              To update from GitHub, review the new commit, update the pin, stop
              Studio, run <code>npm run site:sync</code> and restart. If
              validation fails, inspect the error and retry with the previous
              pin and backup.
            </p>
            {r.previous && (
              <small>Previous revision · {r.previous.revision}</small>
            )}
            {["conflicts", "removed", "changed", "added"].map((k) => (
              <details key={k}>
                <summary>
                  {k[0].toUpperCase() + k.slice(1)} · {r[k].length}
                </summary>
                <div className="stack result">
                  {r[k].map((p) => (
                    <a className="link" key={p} href={pageUrl(p)}>
                      {p}
                    </a>
                  ))}
                </div>
              </details>
            ))}
          </section>
          <section className="box pad stack">
            <h2>Release queue</h2>
            {!r.jobs.length && <p>No pending releases.</p>}
            {r.jobs.map((j) => (
              <a key={j.path} href={pageUrl(j.path)}>
                {j.path} · {j.state} · {date(j.due)} {j.reason}
              </a>
            ))}
          </section>
          <section className="box pad stack">
            <h2>Recent events</h2>
            {r.events.map((e) => (
              <div key={e.id} className="between">
                <code>
                  {e.event} {e.subject}
                </code>
                <small>{date(e.created)}</small>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}
