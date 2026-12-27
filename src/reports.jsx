import React, { useState } from "react";
import {
  ArrowRight,
  Plus,
  CalendarDays,
  MousePointerClick,
  Eye,
  Goal,
  Users,
  Download,
  ArrowDownRight,
  ArrowUpRight,
} from "lucide-react";
import { useData, Table, Heading, Empty } from "./ui";
const metrics = [
  ["sessions", "Sessions", MousePointerClick],
  ["users", "Daily active users", Users],
  ["views", "Page views", Eye],
  ["conversions", "Key events", Goal],
];
const colors = ["#395ff5", "#16b69b", "#9364ef", "#f6a442", "#f0718d"];
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const short = (date) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
function curve(data, w, h, max) {
  const per = w / (data.length - 1);
  const y = (i) => h - (h * data[i]) / max;
  return (
    "M0 " +
    y(0) +
    data
      .slice(1)
      .map(
        (v, i) =>
          " C" +
          (i + 0.45) * per +
          " " +
          y(i) +
          " " +
          (i + 0.55) * per +
          " " +
          y(i + 1) +
          " " +
          (i + 1) * per +
          " " +
          y(i + 1),
      )
      .join("")
  );
}
function Chart({ data, prev, dates, color, metric }) {
  const [idx, hover] = useState(null);
  const max = Math.ceil(Math.max(...data, ...prev, 1) / 4 / 100) * 400;
  const scale =
    Math.max(...data, ...prev) < 100
      ? Math.max(4, Math.ceil(Math.max(...data, ...prev) / 4) * 4)
      : max;
  const line = curve(data, 680, 200, scale);
  const x = (idx * 100) / (data.length - 1);
  return (
    <div className="chart">
      {[4, 3, 2, 1, 0].map((n) => (
        <div className="axis" key={n} style={{ top: (4 - n) * 25 + "%" }}>
          <small>{fmt((n * scale) / 4)}</small>
        </div>
      ))}
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 680 200"
        preserveAspectRatio="none"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          hover(
            Math.max(
              0,
              Math.min(
                data.length - 1,
                Math.round(
                  ((e.clientX - rect.left) / rect.width) * (data.length - 1),
                ),
              ),
            ),
          );
        }}
        onPointerLeave={() => hover(null)}
      >
        <defs>
          <linearGradient id="wash" x2="0" y2="1">
            <stop stopColor={color} stopOpacity=".2" />
            <stop offset="1" stopColor={color} stopOpacity=".01" />
          </linearGradient>
        </defs>
        <path d={line + " L680 200 H0 Z"} fill="url(#wash)" />
        <path
          d={curve(prev, 680, 200, scale)}
          fill="none"
          stroke="#b9c2d4"
          strokeDasharray="5 5"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth="2.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="between">
        {Array.from({ length: 6 }, (_, i) => (
          <small key={i}>
            {short(dates[Math.round((i * (dates.length - 1)) / 5)])}
          </small>
        ))}
      </div>
      {idx !== null && (
        <div className="pointer" style={{ left: x + "%" }}>
          <span
            style={{
              top: 100 - (data[idx] * 100) / scale + "%",
              background: color,
            }}
          />
          <div style={x > 55 ? { right: 10 } : { left: 10 }}>
            {short(dates[idx])}
            <br />
            {fmt(data[idx])} {metric.toLowerCase()}
          </div>
        </div>
      )}
    </div>
  );
}
function Sources({ items }) {
  const data = items.slice(0, 4);
  if (items.length > 4)
    data.push({
      name: items.length === 5 ? items[4].name : "Other",
      value: items.slice(4).reduce((a, b) => a + b.value, 0),
    });
  const total = data.reduce((n, x) => n + x.value, 0);
  let at = 0;
  const stops = data
    .map(({ value }, i) => {
      const start = at;
      at += (100 * value) / total;
      return (
        colors[i] +
        " " +
        start +
        "% " +
        (at - 0.45) +
        "%,white " +
        (at - 0.45) +
        "% " +
        at +
        "%"
      );
    })
    .join(",");
  return (
    <section className="box channels">
      <h2>Traffic sources</h2>
      {!total ? (
        <Empty>No channel data</Empty>
      ) : (
        <>
          <div
            className="ring"
            style={{ background: "conic-gradient(" + stops + ")" }}
          >
            <div>
              <b>{fmt(total)}</b>
              <small>Sessions</small>
            </div>
          </div>
          {data.map(({ name, value }, i) => (
            <div key={i} className="source row">
              <i style={{ background: colors[i] }} />
              {name}
              <div className="spacer" />
              <b>{((100 * value) / total).toFixed(1)}%</b>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
function csv(rows) {
  const quoted = (x) =>
    '"' +
    String(x)
      .replace(/^[=+@\-\s]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return (
    "data:text/csv;charset=utf-8," +
    encodeURIComponent(
      [Object.keys(rows[0]), ...rows.map(Object.values)]
        .map((row) => row.map(quoted).join(","))
        .join("\r\n"),
    )
  );
}
export function Reports({ overview, status }) {
  const [days, range] = useState(30),
    [selected, select] = useState(0);
  const [r, , error] = useData("report?days=" + days);
  const [pages] = useData(overview ? "pages" : null);
  const points = r?.points;
  const stats =
    points &&
    metrics.map(([key, name, Icon], i) => {
      const numbers = points.map((p) => p[key]),
        data = numbers.slice(days),
        prev = numbers.slice(0, days);
      const sum = (a) =>
        a.reduce((t, v) => t + v, 0) / (key === "users" ? days : 1);
      const value = sum(data),
        diff = sum(prev) ? (value / sum(prev) - 1) * 100 : 0;
      return { name, Icon, data, prev, value, diff, color: colors[i] };
    });
  return (
    <>
      <Heading
        title={overview ? "Overview" : "Google reports"}
        sub={
          status.demo
            ? "Sample analytics for Aurelium Studio"
            : "Aurelium Studio · Google Analytics and Search Console"
        }
      >
        <label className="range">
          <CalendarDays size={16} />
          <select
            aria-label="Date range"
            value={days}
            onChange={(e) => range(+e.target.value)}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
        </label>
        {overview ? (
          <a href="#new" className="btn primary">
            <Plus />
            New page
          </a>
        ) : (
          points && (
            <a
              className="btn"
              download="traffic.csv"
              href={csv(points.slice(days))}
            >
              <Download />
              Export CSV
            </a>
          )
        )}
      </Heading>
      {!r && (
        <section className="box pad">
          {error ? <a href="#integrations">{error} →</a> : <Empty />}
        </section>
      )}
      {r?.errors.map((msg) => (
        <p className="notice" key={msg}>
          {msg}
        </p>
      ))}
      {stats && (
        <>
          <div className="metrics">
            {stats.map(({ name, Icon, data, value, diff, color }, i) => (
              <button
                className={"box metric " + (selected === i ? "selected" : "")}
                key={name}
                onClick={() => select(i)}
              >
                <div className="row">
                  <span style={{ background: color + "14", color }}>
                    <Icon size={17} />
                  </span>
                  {name}
                </div>
                <div className="between">
                  <strong>{fmt(value)}</strong>
                  <svg
                    width="35%"
                    height="44"
                    viewBox="0 0 100 40"
                    preserveAspectRatio="none"
                  >
                    <path
                      d={curve(
                        data.slice(-14),
                        100,
                        36,
                        Math.max(...data.slice(-14), 1),
                      )}
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                      stroke={color}
                      strokeWidth="2"
                    />
                  </svg>
                </div>
                <small>
                  <b className={diff < 0 ? "down" : "up"}>
                    {diff < 0 ? <ArrowDownRight /> : <ArrowUpRight />}
                    {Math.abs(diff).toFixed(1)}%
                  </b>{" "}
                  vs previous {days} days
                </small>
              </button>
            ))}
          </div>
          <div className="charts">
            <section className="box graph">
              <div className="between">
                <h2>Traffic overview</h2>
                <div className="legend row">
                  <i style={{ background: colors[selected] }} />
                  {stats[selected].name}
                  <i />
                  Previous
                </div>
              </div>
              <Chart
                {...stats[selected]}
                metric={stats[selected].name}
                dates={points.slice(days).map((p) => p.date)}
              />
            </section>
            <Sources items={r.sources || []} />
          </div>
        </>
      )}
      {overview && pages && (
        <section className="box">
          <div className="between boxTitle">
            <h2>
              Website pages <small>{pages.length}</small>
            </h2>
            <a href="#pages" className="link">
              View all <ArrowRight size={15} />
            </a>
          </div>
          <Table
            items={[...pages]
              .sort((a, b) => (b.updated || 0) - (a.updated || 0))
              .slice(0, 5)}
          />
        </section>
      )}
      {(!overview || !points) && r?.queries && (
        <section className="box scroll">
          <div className="between boxTitle">
            <h2>Search Console · Top queries</h2>
            {!!r.queries.length && (
              <a className="link" download="queries.csv" href={csv(r.queries)}>
                Export CSV
              </a>
            )}
          </div>
          <table>
            <thead>
              <tr>
                {["Query", "Clicks", "Impressions", "CTR", "Position"].map(
                  (x) => (
                    <th key={x}>{x}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {r.queries.map((q) => (
                <tr key={q.name}>
                  <td>{q.name}</td>
                  <td>{fmt(q.clicks)}</td>
                  <td>{fmt(q.impressions)}</td>
                  <td>
                    {((q.clicks * 100) / (q.impressions || 1)).toFixed(1)}%
                  </td>
                  <td>{q.position.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!r.queries.length && <Empty>No queries in this period</Empty>}
        </section>
      )}
    </>
  );
}
