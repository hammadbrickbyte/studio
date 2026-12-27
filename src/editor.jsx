import { align } from "./alignment.js";
import React, { useState, useEffect } from "react";
import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  ChevronLeft,
  Plus,
  Eye,
  Upload,
  Sparkles,
  Save,
  Quote,
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Link,
  Undo2,
  Redo2,
  Underline,
  Trash,
  Download,
  Mail,
  FileText,
  History,
  Search,
} from "lucide-react";
import {
  confirmAction,
  Button,
  Heading,
  Empty,
  Modal,
  api,
  notify,
  useData,
  languages,
  date,
  pageUrl,
} from "./ui";

function Ai({ status, text, apply, insert, close }) {
  const [instruction, set] = useState(""),
    [result, out] = useState("");
  const controller = React.useRef(null);
  const [busy, pending] = useState(false),
    [error, fail] = useState("");
  useEffect(() => () => controller.current?.abort(), []);
  const generate = async () => {
    const c = (controller.current = new AbortController());
    pending(true);
    fail("");
    try {
      out((await api("ai", { instruction, text }, "POST", c.signal)).html);
    } catch (e) {
      fail(c.signal.aborted ? "Cancelled" : e.message);
    } finally {
      pending(false);
    }
  };
  return (
    <Modal title="AI writing assistant" close={close}>
      <div className="stack">
        {!status.ai && (
          <p className="notice">
            AI is off. Configure OPENAI_API_KEY in your live workspace to
            generate copy.
          </p>
        )}
        <div className="row">
          {[
            "Improve clarity",
            "Shorten",
            "Fix grammar",
            "Write a call to action",
            "Expand",
            "Match the brand voice",
            "Localize for…",
            "SEO title",
            "Meta description",
            "FAQs",
            "Article outline",
            "Subject lines",
            "Email body",
            "Draft from a brief",
          ].map((p) => (
            <button key={p} onClick={() => set(p)}>
              {p}
            </button>
          ))}
        </div>
        <label>
          Instructions
          <textarea
            rows={4}
            placeholder="Describe the copy you need…"
            value={instruction}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <small>
          Only your instructions and the following {text.length} characters will
          be shared with OpenAI. Remove private information first.
        </small>
        <details>
          <summary>Original text</summary>
          <p className="result">{text || "No source text"}</p>
        </details>
        {error && <p role="alert">{error}</p>}
        {busy && (
          <button onClick={() => controller.current.abort()}>Cancel</button>
        )}
        <Button
          primary
          icon={Sparkles}
          action={generate}
          disabled={!status.ai || !instruction.trim()}
        >
          {result ? "Regenerate" : "Generate"}
        </Button>
        {result && (
          <>
            <div
              className="result"
              dangerouslySetInnerHTML={{ __html: result }}
            />
            <div className="row">
              <button onClick={close}>Discard</button>
              <Button
                action={() => navigator.clipboard.writeText(plain(result))}
              >
                Copy
              </Button>
              {insert && (
                <button
                  onClick={() => {
                    insert(result);
                    close();
                  }}
                >
                  Insert
                </button>
              )}
            </div>
            <Button
              action={() => {
                apply(result);
                close();
              }}
              primary
            >
              Apply suggestion
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
const plain = (html) =>
  new DOMParser().parseFromString(html, "text/html").body.textContent;
function Rich({ value, change, status }) {
  const [ai, ask] = useState(null);
  const [url, link] = useState(null);
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } })],
    content: value,
    editorProps: {
      attributes: {
        "aria-label": "Rich text editor",
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor }) => change(editor.getHTML()),
  });
  useEditorState({ editor, selector: (ctx) => ctx.transactionNumber });
  useEffect(() => {
    if (editor && value !== editor.getHTML())
      editor.commands.setContent(value, { emitUpdate: false });
  }, [value, editor]);
  if (!editor) return null;
  const tools = [
    [Quote, "blockquote", "toggleBlockquote"],
    [Bold, "bold", "toggleBold"],
    [Italic, "italic", "toggleItalic"],
    [Underline, "underline", "toggleUnderline"],
    [Heading2, "heading", "toggleHeading", { level: 2 }],
    [List, "bulletList", "toggleBulletList"],
    [ListOrdered, "orderedList", "toggleOrderedList"],
    [Undo2, "undo", "undo"],
    [Redo2, "redo", "redo"],
  ];
  const select = () => {
    const { from, to } = editor.state.selection;
    ask({
      text:
        from === to
          ? editor.getText()
          : editor.state.doc.textBetween(from, to, " "),
      insert: (html) => editor.chain().focus().insertContentAt(to, html).run(),
      apply: (html) =>
        from === to
          ? editor.commands.setContent(html)
          : editor.chain().focus().insertContentAt({ from, to }, html).run(),
    });
  };
  return (
    <div className="rich">
      <div className="toolbar row">
        {tools.map(([Icon, name, cmd, opt]) => (
          <button
            key={name}
            aria-label={name}
            title={name}
            className={editor.isActive(name, opt) ? "active" : "bare"}
            onClick={() => editor.chain().focus()[cmd](opt).run()}
          >
            <Icon size={16} />
          </button>
        ))}
        <button
          aria-label="Edit link"
          title="Edit link"
          className="bare"
          onClick={() => link(editor.getAttributes("link").href || "https://")}
        >
          <Link size={16} />
        </button>
        <div className="spacer" />
        <Button icon={Sparkles} action={select}>
          Ask AI
        </Button>
      </div>
      {url !== null && (
        <Modal title="Edit link" close={() => link(null)}>
          <label>
            URL
            <input value={url} onChange={(e) => link(e.target.value)} />
          </label>
          <button
            disabled={
              !!url && !/^(https?:\/\/[^/]+|mailto:.+|\/(?!\/)|#.+)/i.test(url)
            }
            onClick={() => {
              const chain = editor.chain().focus().extendMarkRange("link");
              url
                ? chain.setLink({ href: url }).run()
                : chain.unsetLink().run();
              link(null);
            }}
          >
            {url ? "Apply link" : "Remove link"}
          </button>
        </Modal>
      )}
      <EditorContent editor={editor} />
      <small>
        {editor.getText().split(/\s+/).filter(Boolean).length} words ·{" "}
        {Math.ceil(editor.getText().split(/\s+/).length / 220)} min read ·
        Select text to edit just that passage with AI
      </small>
      {ai && <Ai {...ai} status={status} close={() => ask(null)} />}
    </div>
  );
}
function useDirty(dirty) {
  useEffect(() => {
    if (!dirty) return;
    function unload(e) {
      e.preventDefault();
      e.returnValue = true;
    }
    const current = location.hash;
    async function stay(e) {
      const next = location.hash;
      if (current === next) return;
      e.stopImmediatePropagation();
      window.history.replaceState(null, "", current);
      if (await confirmAction("Discard unsaved changes and leave this page?")) {
        window.removeEventListener("hashchange", stay, true);
        location.hash = next;
      }
    }
    window.addEventListener("beforeunload", unload);
    window.addEventListener("hashchange", stay, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("hashchange", stay, true);
    };
  }, [dirty]);
}
export function Writing({ id, status }) {
  const [drafts, , err] = useData(id ? null : "drafts");
  const [saved, reload, error, setSaved] = useData(
    id && id !== "new" ? "drafts/" + id : null,
  );
  const [edit, set] = useState(null);
  const data = edit || saved || (id === "new" ? { title: "", html: "" } : null);
  const [history, show] = useState(false);
  useDirty(!!edit);
  const [problem, fail] = useState(""),
    [saving, busy] = useState(false);
  const lock = React.useRef(false);
  const save = async (auto = false) => {
    if (!data?.title.trim() || lock.current) return;
    lock.current = true;
    busy(true);
    try {
      const result = await api(
        id === "new" ? "drafts" : "drafts/" + id,
        { title: data.title, html: data.html, updated: data.updated },
        id === "new" ? "POST" : "PUT",
      );
      if (id === "new") {
        set(null);
        setTimeout(() => (location.hash = "editor?id=" + result.id), 0);
      } else {
        const history =
          saved.updated === result.updated
            ? saved.history
            : [
                { ...saved, history: undefined, id: saved.updated },
                ...saved.history,
              ];
        setSaved({ ...result, history });
        set((v) =>
          v === data ? null : v ? { ...v, updated: result.updated } : null,
        );
      }
      if (!auto) notify("Draft saved");
      fail("");
    } catch (e) {
      fail(e.message);
    } finally {
      lock.current = false;
      busy(false);
    }
  };
  useEffect(() => {
    if (!id) return;
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", key);
    const timer =
      edit &&
      !problem &&
      !saving &&
      saved &&
      setTimeout(() => save(true), 2400);
    return () => {
      window.removeEventListener("keydown", key);
      clearTimeout(timer);
    };
  }, [data, problem, saving]);
  if (!id)
    return (
      <>
        <Heading
          title={
            location.hash === "#templates" ? "Email templates" : "AI editor"
          }
          sub="Write and refine copy for your pages and emails."
        >
          <a href="#editor?id=new" className="btn primary">
            <Plus />
            New draft
          </a>
        </Heading>
        <section className="box">
          {drafts?.map((d) => (
            <a className="pageRow" key={d.id} href={"#editor?id=" + d.id}>
              <span className="file">
                <FileText />
              </span>
              <div className="grow">
                <b>{d.title}</b>
                <small>{date(d.updated)}</small>
              </div>
            </a>
          ))}
          {!drafts?.length && (
            <Empty>{err || (drafts ? "Create your first draft." : "")}</Empty>
          )}
        </section>
      </>
    );
  if (!data) return <Empty>{error}</Empty>;
  return (
    <>
      <a href="#editor" className="link">
        <ChevronLeft size={16} />
        All drafts
      </a>
      <Heading
        title="AI editor"
        sub={saving ? "Saving…" : edit ? "Unsaved changes" : "Draft"}
      >
        <Button
          icon={History}
          disabled={!saved?.history?.length}
          action={() => show(true)}
        >
          History
        </Button>
        <Button
          primary
          icon={Save}
          action={() => save()}
          disabled={saving || !data.title.trim()}
        >
          Save draft
        </Button>
      </Heading>
      {problem && (
        <p className="notice" role="alert">
          {problem}
        </p>
      )}
      <div className="box pad stack">
        <input
          aria-label="Draft title"
          className="title"
          placeholder="Draft title"
          value={data.title}
          onChange={(e) => set({ ...data, title: e.target.value })}
        />
        <Rich
          status={status}
          value={data.html}
          change={(html) =>
            set((v) => ({ ...(v || saved || { title: "" }), html }))
          }
        />
        <div className="row">
          {saved && !edit && (
            <>
              <Button
                action={async () => {
                  const copy = await api("drafts", {
                    title: (data.title + " (copy)").slice(0, 180),
                    html: data.html,
                  });
                  location.hash = "editor?id=" + copy.id;
                }}
              >
                Duplicate
              </Button>
              <ExportCopy type="draft" data={data} />
              <a className="btn" href={"#campaigns?draft=" + id}>
                <Mail />
                Use in campaign
              </a>
              <a className="btn" href={"#new?draft=" + id}>
                <Plus />
                Use in page
              </a>
            </>
          )}
          <a
            className="btn"
            download="draft.html"
            href={
              "data:text/html;charset=utf-8," + encodeURIComponent(data.html)
            }
          >
            <Download />
            Export HTML
          </a>
          <div className="spacer" />
          {saved && (
            <Button
              action={async () => {
                if (await confirmAction("Delete this draft and its history?")) {
                  await api("drafts/" + id, null, "DELETE");
                  set(null);
                  setTimeout(() => (location.hash = "editor"), 0);
                }
              }}
              icon={Trash}
            >
              Delete
            </Button>
          )}
        </div>
      </div>
      {history && (
        <Modal title="Restore an earlier draft" close={() => show(false)}>
          {saved.history.map((v) => (
            <button
              key={v.id}
              onClick={() => {
                set({ ...data, title: v.title, html: v.html });
                show(false);
              }}
            >
              {date(v.updated)} · {v.title}
            </button>
          ))}
        </Modal>
      )}
    </>
  );
}
const endpoint = (p) => "page?path=" + encodeURIComponent(p);
const slugify = (s) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
function New({ start }) {
  const query = new URLSearchParams(location.hash.split("?")[1]),
    draft = query.get("draft");
  const [form, set] = useState({
    lang: query.get("lang") || "en",
    title: "",
    slug: "",
    type: "Standard",
    group: "",
    parent: "",
    copy: query.get("copy") || "",
  });
  const [all] = useData("pages"),
    [error, fail] = useState(""),
    [manual, custom] = useState(false);
  const path =
    (form.lang === "en" ? "" : "/" + form.lang) +
    "/" +
    [form.parent, form.slug].filter(Boolean).join("/");
  const field = (key, label, options) => {
    const props = {
      value: form[key],
      onChange: (e) => {
        let value = e.target.value;
        if (key === "slug") custom(true);
        set({
          ...form,
          [key]: value,
          ...(key === "title" && !manual ? { slug: slugify(value) } : {}),
          ...(key === "lang" ? { copy: "" } : {}),
        });
        fail("");
      },
    };
    return (
      <label>
        {label}
        {options ? (
          <select aria-label={label} {...props}>
            {options.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        ) : (
          <input aria-label={label} {...props} />
        )}
      </label>
    );
  };
  const create = async () => {
    try {
      const d = await api(endpoint(path));
      if (d.version || d.existing) throw Error("That URL already exists.");
      if (d.lang !== form.lang) throw Error("Set the prefix using Language.");
      if (draft) d.html = (await api("drafts/" + draft)).html;
      if (form.copy) {
        const copy = await api(endpoint(form.copy));
        if (copy.lang !== d.lang)
          throw Error("Duplicate within the same language.");
        d.html = copy.html;
        d.desc = copy.desc;
        d.sections = [
          ...copy.fields
            .filter((v, i) => /^h[23]$|^p$/.test(copy.labels[i]))
            .map((text, i) => ({ kind: "Paragraph", text })),
          ...copy.sections,
        ];
        if (d.sections.length > 100)
          throw Error("This page is too long to duplicate as sections.");
      } else
        d.sections = {
          Standard: [],
          Landing: ["Heading", "Paragraph", "CTA"],
          Guide: ["Heading", "Paragraph", "List", "FAQ"],
          Service: ["Paragraph", "FAQ", "CTA"],
        }[form.type].map((kind) => ({
          kind,
          text: "",
          url: (d.lang === "en" ? "" : "/" + d.lang) + "/contact",
          answer: "",
        }));
      start({ ...d, title: form.title, group: form.group, type: form.type });
    } catch (e) {
      fail(e.message);
    }
  };
  return (
    <section className="box pad stack limited">
      <h2>Page setup</h2>
      <div className="cards">
        {field("lang", "Language", Object.entries(languages))}
        {field(
          "type",
          "Template",
          ["Standard", "Landing", "Guide", "Service"].map((v) => [v, v]),
        )}
      </div>
      {field("title", "Page title")}
      {field("copy", "Copy body text and sections from", [
        ["", "Start with the selected template"],
        ...(all || [])
          .filter((p) => p.lang === form.lang)
          .map((p) => [p.path, p.path]),
      ])}
      <div className="cards">
        {field("parent", "Parent path without leading /")}
        {field("slug", "Page slug")}
      </div>
      <code>https://aureliumstudio.com{path}</code>
      {field("group", "Translation group (optional shared slug)")}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <Button
        primary
        disabled={!form.title.trim() || !form.slug}
        action={create}
      >
        Continue to editor
      </Button>
    </section>
  );
}
function Sections({ items, set }) {
  const [picker, pick] = useState(null),
    [q, find] = useState("");
  const [media] = useData(
    picker === null && !items.some((b) => b.kind === "Image") ? null : "media",
  );
  const patch = (i, x) =>
    set(items.map((v, j) => (i === j ? { ...v, ...x } : v)));
  const move = (i, j) => {
    const next = [...items];
    next.splice(j, 0, ...next.splice(i, 1));
    set(next);
  };
  return (
    <section className="box pad stack">
      <h2>Sections</h2>
      {items.map((b, i) => (
        <div key={i} className="sectionEdit stack">
          <div className="between">
            <b>
              {i + 1} · {b.kind}
            </b>
            <div className="row">
              <button disabled={!i} onClick={() => move(i, i - 1)}>
                Up
              </button>
              <button
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
              >
                Down
              </button>
              <button
                onClick={() =>
                  set([...items.slice(0, i), { ...b }, ...items.slice(i)])
                }
              >
                Duplicate
              </button>
              <Button
                action={async () => {
                  if (await confirmAction("Remove this section?"))
                    set(items.filter((_, j) => i !== j));
                }}
              >
                Remove
              </Button>
            </div>
          </div>
          {b.kind === "Image" && (
            <>
              <button onClick={() => pick(i)}>Choose image</button>
              {b.url && (
                <>
                  <label>
                    Image fit and compression
                    <select
                      value={b.size || "original"}
                      onChange={(e) => patch(i, { size: e.target.value })}
                    >
                      <option value="original">Original WebP</option>
                      <option value="compact">
                        Compress · fit within 800 px
                      </option>
                      <option value="wide">
                        Compress · center crop up to 1200 × 675
                      </option>
                    </select>
                  </label>
                  <img
                    width="180"
                    src={media?.find((m) => m.url === b.url)?.[b.size] || b.url}
                    alt={b.text}
                  />
                  <small>
                    Check the focal point after cropping. The source file stays
                    unchanged.
                  </small>
                </>
              )}
            </>
          )}
          <label>
            {{
              FAQ: "Question",
              Image: "Alt text",
              List: "One item per line",
              CTA: "Button label",
            }[b.kind] || b.kind}
            <textarea
              value={b.text}
              onChange={(e) => patch(i, { text: e.target.value })}
            />
          </label>
          {b.kind === "CTA" && (
            <label>
              Destination
              <input
                value={b.url}
                onChange={(e) => patch(i, { url: e.target.value })}
              />
            </label>
          )}
          {b.kind === "FAQ" && (
            <label>
              Answer
              <textarea
                value={b.answer}
                onChange={(e) => patch(i, { answer: e.target.value })}
              />
            </label>
          )}
        </div>
      ))}
      <select
        aria-label="Add section"
        value=""
        onChange={(e) =>
          set([
            ...items,
            { kind: e.target.value, text: "", answer: "", url: "" },
          ])
        }
      >
        <option value="" disabled>
          Add section…
        </option>
        {["Heading", "Paragraph", "Quote", "List", "FAQ", "CTA", "Image"].map(
          (k) => (
            <option key={k}>{k}</option>
          ),
        )}
      </select>
      {picker !== null && (
        <Modal title="Website media" close={() => pick(null)}>
          <input
            aria-label="Search media"
            value={q}
            placeholder="Search by filename"
            onChange={(e) => find(e.target.value)}
          />
          <p>Optimized WebP · Images fit the content width without cropping.</p>
          <div className="cards">
            {media
              ?.filter((m) => m.url.includes(q))
              .map((m) => (
                <button
                  className="asset stack"
                  key={m.url}
                  onClick={() => {
                    patch(picker, { url: m.url });
                    pick(null);
                  }}
                >
                  <img loading="lazy" width="155" src={m.url} alt={m.url} />
                  {m.url.slice(8)}
                  <small>
                    {m.width} × {m.height} · {Math.ceil(m.bytes / 1024)} KB
                    <br />
                    {m.uses.length} pages · {m.uses.slice(0, 2).join(", ")}
                  </small>
                </button>
              ))}
          </div>
        </Modal>
      )}
    </section>
  );
}
function ExportCopy({ type, data }) {
  const fields =
    type === "page"
      ? [
          "path",
          "title",
          "desc",
          "html",
          "fields",
          "version",
          "source",
          "attributes",
          "sections",
          "type",
          "group",
          "nav",
          "noindex",
          "social",
        ]
      : ["title", "html"];
  const payload = JSON.stringify(
    { type, data: Object.fromEntries(fields.map((k) => [k, data[k]])) },
    null,
    2,
  );
  return (
    <a
      className="btn"
      download={"studio-" + type + ".json"}
      href={
        "data:application/json;charset=utf-8," + encodeURIComponent(payload)
      }
    >
      <Download />
      Export for Studio
    </a>
  );
}
function Resolve({ doc, remote, apply }) {
  const [choices, set] = useState({});
  const original = doc.base || {},
    merged = {
      ...remote,
      version: remote.version ?? doc.version,
      conflict: false,
    };
  const rows = [];
  function compare(label, old, local, next, assign) {
    if (old === local || local === next) return;
    const key = rows.length;
    rows.push(
      <div key={key} className="stack sectionEdit">
        <b>{label}</b>
        <small>Original · {old ?? "Unknown"}</small>
        <p>Upstream · {next ?? "No unique match"}</p>
        <p>Local · {local}</p>
        <div className="row">
          <button onClick={() => set({ ...choices, [key]: local })}>
            Keep mine
          </button>
          <button onClick={() => set({ ...choices, [key]: next ?? "" })}>
            Accept upstream
          </button>
        </div>
        <label>
          Merged value
          <textarea
            value={choices[key] ?? local}
            onChange={(e) => set({ ...choices, [key]: e.target.value })}
          />
        </label>
      </div>,
    );
    assign(choices[key] ?? local);
  }
  for (const k of ["sections", "nav", "noindex"]) {
    const before = JSON.stringify(original[k]),
      mine = JSON.stringify(doc[k]),
      upstream = JSON.stringify(remote[k]);
    if (mine === before || mine === upstream) continue;
    if (upstream === before) {
      merged[k] = doc[k];
      continue;
    }
    const local = choices[k] !== "remote";
    merged[k] = local ? doc[k] : remote[k];
    rows.push(
      <div key={k} className="stack">
        <b>{k}</b>
        <p>Original · {before}</p>
        <p>Upstream · {upstream}</p>
        <p>Local · {mine}</p>
        <select
          aria-label={"Choose " + k}
          value={local ? "mine" : "remote"}
          onChange={(e) => set({ ...choices, [k]: e.target.value })}
        >
          <option value="mine">Keep mine</option>
          <option value="remote">Accept upstream</option>
        </select>
      </div>,
    );
  }
  for (const k of ["title", "desc", "group", "social", "html"])
    compare(k, original[k], doc[k], remote[k], (v) => (merged[k] = v));
  for (const k of ["fields", "attributes"]) {
    merged[k] = [...remote[k]];
    const matches = align(original, remote, k);
    doc[k].forEach((v, i) => {
      const j = matches[i] ?? -1;
      compare(k + " " + (i + 1), original[k]?.[i], v, remote[k][j], (value) => {
        if (j >= 0 && j < remote[k].length) merged[k][j] = value;
        else if (value)
          merged.sections = [
            ...merged.sections,
            { kind: "Paragraph", text: value },
          ];
      });
    });
  }
  return (
    <section className="box pad stack">
      <h2>Resolve changes</h2>
      <p>
        Review each local edit. When a match is missing or ambiguous, keeping
        the text adds a separate paragraph. Move it to its intended field before
        publication.
      </p>
      {rows}
      <button onClick={() => apply(merged)}>
        Use reviewed values in draft
      </button>
    </section>
  );
}
export function PageEditor({ path, status }) {
  const [target, destination] = useState("");
  const [loaded, , err, setLoaded] = useData(path ? endpoint(path) : null);
  const [edit, set] = useState(null),
    [ai, ask] = useState(null),
    [modal, show] = useState(""),
    [q, find] = useState(""),
    [tab, select] = useState("Content"),
    [width, size] = useState("100%"),
    [review, inspect] = useState(null),
    [due, when] = useState(""),
    [busy, pending] = useState(false),
    [error, fail] = useState(""),
    [remote, conflict] = useState(null),
    [past, undo] = useState([]),
    [future, redo] = useState([]),
    [prior, compare] = useState(null);
  const data = edit || loaded,
    lock = React.useRef(false),
    autoPreview = React.useRef(location.hash.includes("&preview=1"));
  const [ref] = useData(data?.reference ? endpoint(data.reference.path) : null);
  useDirty(!!edit);
  const update = (patch) => {
    undo((p) => [...p.slice(-39), data]);
    redo([]);
    set({ ...data, ...patch });
    fail("");
    inspect(null);
  };
  const save = async (auto = false) => {
    if (lock.current || !edit || data.conflict || remote) return;
    lock.current = true;
    pending(true);
    try {
      const saved = await api("page", data);
      setLoaded(saved);
      set((v) =>
        v === data
          ? null
          : {
              ...v,
              version: saved.version,
              history: saved.history,
              job: saved.job,
            },
      );
      fail("");
      if (!auto) notify("Draft saved");
      if (!path) setTimeout(() => (location.hash = pageUrl(data.path)), 0);
    } catch (e) {
      fail(e.message);
      if (e.status === 409 && path) conflict(await api(endpoint(path)));
    } finally {
      lock.current = false;
      pending(false);
    }
  };
  const preview = async (mode) => {
    const r = await api("preview", data);
    inspect(r);
    show(mode);
  };
  useEffect(() => {
    if (loaded && autoPreview.current) {
      autoPreview.current = false;
      preview("Preview").catch((e) => fail(e.message));
    }
  }, [loaded]);
  useEffect(() => {
    if (!data) return;
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", key);
    const timer =
      path &&
      edit &&
      !error &&
      !remote &&
      !busy &&
      !data.conflict &&
      !data.removed &&
      !data.job &&
      !data.archived &&
      data.title.trim()
        ? setTimeout(() => save(true), 2400)
        : null;
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key);
    };
  }, [data, busy, error, remote]);
  if (!data)
    return path ? (
      <Empty>{err}</Empty>
    ) : (
      <>
        <Heading title="New page" />
        <New start={set} />
      </>
    );
  const release = async (action) => {
    const result = await api(action, {
      path,
      version: data.version,
      stamp: data.reference?.stamp,
      live: data.live,
      due: new Date(due).getTime(),
    });
    setLoaded(result);
    show("");
    notify(
      action === "publish"
        ? status.review
          ? "Browser preview updated"
          : "Website response verified"
        : "Page updated",
    );
  };
  const step = (from, a, to, b) => {
    a(from.slice(0, -1));
    b([...to, data]);
    set({
      ...from.at(-1),
      version: data.version,
      live: data.live,
      history: data.history,
    });
    inspect(null);
  };
  const textAi = (text, apply) =>
    ask({
      text,
      apply: (html) => apply(plain(html)),
      insert: (html) => apply(text + " " + plain(html)),
    });
  const change = (name, i, v) =>
    update({ [name]: data[name].map((old, j) => (i === j ? v : old)) });
  const headings = data.labels
    .map((l, i) => (/^h[1-6]$/.test(l) ? i : -1))
    .filter((i) => i !== -1);
  const actionsDisabled =
    busy || !!edit || !data.version || data.conflict || data.removed;
  const changed = [
    "title",
    "desc",
    "social",
    "html",
    "fields",
    "attributes",
    "sections",
    "noindex",
    "nav",
  ].filter((k) => JSON.stringify(data[k]) !== JSON.stringify(data.base?.[k]));
  const seo = review && (
    <div className="stack">
      <p>
        {review.missing} images with empty or missing alt text ·{" "}
        {review.links.length} unresolved internal paths
      </p>
      {review.links.map((x) => (
        <code key={x}>{x}</code>
      ))}
      <small>
        JSON-LD · {review.schema.join(", ") || "Missing"} · Alternates{" "}
        {review.alternates.join(", ") || "None"}
      </small>
      {review.issues.map((issue, i) => (
        <p key={i} className="notice">
          {issue}
        </p>
      ))}
      {review.links.length > 0 && (
        <p>
          Correct the paths in Links &amp; image descriptions or publish the
          destination pages.
        </p>
      )}
      {review.duplicates.length > 0 && (
        <p>
          Choose a distinct title. Also used by {review.duplicates.join(", ")}
        </p>
      )}
      {review.headings.filter((h) => h.startsWith("h1 ")).length !== 1 && (
        <p>Use one main heading. Review the outline.</p>
      )}
      {review.missing > 0 && (
        <p>
          Check Content → Links & image descriptions. Leave decorative images
          empty.
        </p>
      )}
      <details>
        <summary>Heading outline</summary>
        {review.headings.map((h, i) => (
          <p key={i}>{h}</p>
        ))}
      </details>
    </div>
  );
  return (
    <>
      <a className="link" href="#pages">
        <ChevronLeft size={16} />
        Website pages
      </a>
      <Heading
        title={data.title || "Untitled page"}
        sub={
          <>
            <code>{data.path}</code> · {languages[data.lang]} ·{" "}
            {busy
              ? "Saving…"
              : edit
                ? "Unsaved changes"
                : data.live === data.version
                  ? "Published"
                  : data.version
                    ? "Saved draft #" + data.version
                    : "Synced"}{" "}
            {data.live && data.version !== data.live
              ? "· Published #" + data.live
              : ""}
          </>
        }
      >
        <Button icon={Eye} action={() => preview("Preview")}>
          Preview
        </Button>
        <Button
          icon={Save}
          disabled={!edit || busy || data.conflict || !!remote || data.removed}
          action={() => save()}
        >
          Save draft
        </Button>
        <Button
          icon={Upload}
          primary
          disabled={
            actionsDisabled ||
            data.live === data.version ||
            data.redirect ||
            data.archived ||
            !!(data.approval && data.approval !== "Approved")
          }
          action={() => preview("Review publication")}
        >
          Publish
        </Button>
      </Heading>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {data.removed && (
        <p className="notice">
          Removed upstream. Review this snapshot and duplicate the text to a new
          URL.
        </p>
      )}
      {data.job && (
        <div className="notice between">
          {data.job.state} · {date(data.job.due)} {data.job.reason}
          <Button disabled={actionsDisabled} action={() => release("cancel")}>
            Clear schedule
          </Button>
        </div>
      )}
      {data.approval && (
        <div className="between box pad">
          {data.approval} · English source{" "}
          <button onClick={() => select("Translate")}>Compare languages</button>
        </div>
      )}
      {(remote || data.conflict) && !data.removed ? (
        <Resolve
          doc={remote ? { ...data, base: loaded } : data}
          remote={
            remote || {
              ...data,
              ...data.upstream,
              base: data.upstream,
              version: data.version,
            }
          }
          apply={(v) => {
            set(v);
            conflict(null);
            fail("");
          }}
        />
      ) : (
        <div className="editGrid">
          <section className="stack canvas">
            <div className="box pad stack">
              <div className="between">
                <h2>Page content</h2>
                <div className="row">
                  <button
                    title="Undo page edit"
                    disabled={!past.length}
                    onClick={() => step(past, undo, future, redo)}
                  >
                    <Undo2 size={16} />
                  </button>
                  <button
                    title="Redo page edit"
                    disabled={!future.length}
                    onClick={() => step(future, redo, past, undo)}
                  >
                    <Redo2 size={16} />
                  </button>
                </div>
              </div>
              <label>
                Page title
                <input
                  value={data.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              {!!data.fields.length && (
                <>
                  <label className="search">
                    <Search size={16} />
                    <input
                      aria-label="Find text"
                      placeholder={
                        "Search " + data.fields.length + " text blocks"
                      }
                      value={q}
                      onChange={(e) => find(e.target.value)}
                    />
                  </label>
                  <div className="blocks">
                    {data.fields.map(
                      (v, i) =>
                        v.toLowerCase().includes(q.toLowerCase()) && (
                          <div key={i} className="block" id={"block" + i}>
                            <small>
                              {{
                                p: "Body",
                                a: "Link",
                                button: "Button",
                                li: "List item",
                              }[data.labels[i]] || data.labels[i]}{" "}
                              · {i + 1}
                            </small>
                            <textarea
                              aria-label={"Block " + (i + 1)}
                              rows={Math.min(12, Math.ceil(v.length / 46) || 1)}
                              className={
                                /^h/.test(data.labels[i]) ? "headline" : ""
                              }
                              value={v}
                              onChange={(e) =>
                                change("fields", i, e.target.value)
                              }
                            />
                            <Button
                              icon={Sparkles}
                              title="AI rewrite"
                              action={() =>
                                textAi(v, (out) => change("fields", i, out))
                              }
                            />
                          </div>
                        ),
                    )}
                  </div>
                </>
              )}
            </div>
            <section className="box pad stack">
              <h2>{data.existing ? "Additional copy" : "Rich text"}</h2>
              <Rich
                status={status}
                value={data.html}
                change={(html) => update({ html })}
              />
            </section>
            <Sections
              items={data.sections}
              set={(sections) => update({ sections })}
            />
          </section>
          <aside className="box pad stack inspector">
            <div className="row tabs">
              {[
                "Content",
                "SEO",
                "AI",
                "History",
                ...(ref ? ["Translate"] : []),
              ].map((t) => (
                <button
                  key={t}
                  className={tab === t ? "active" : "bare"}
                  aria-pressed={tab === t}
                  onClick={() => select(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {tab === "Content" && (
              <>
                <h2>Page details</h2>
                <small>
                  {data.type} · {languages[data.lang]} ·{" "}
                  {data.revision?.slice(0, 7)}
                </small>
                {headings.length > 0 && (
                  <details open>
                    <summary>Outline · {headings.length}</summary>
                    <div className="outline">
                      {headings.map((i) => (
                        <button
                          className="bare"
                          key={i}
                          onClick={() => {
                            find("");
                            requestAnimationFrame(() =>
                              document
                                .querySelector("#block" + i + " textarea")
                                ?.focus(),
                            );
                          }}
                        >
                          {data.fields[i]}
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                {!!data.attributes.length && (
                  <details>
                    <summary>Links & image descriptions</summary>
                    {data.attributes.map((v, i) => (
                      <label key={i}>
                        {data.attrLabels[i]} {i + 1}
                        <input
                          value={v}
                          onChange={(e) =>
                            change("attributes", i, e.target.value)
                          }
                        />
                      </label>
                    ))}
                  </details>
                )}
                {!data.existing && (
                  <>
                    <label>
                      Translation group
                      <input
                        value={data.group}
                        onChange={(e) => update({ group: e.target.value })}
                      />
                    </label>
                    <label className="row">
                      <input
                        type="checkbox"
                        checked={data.nav}
                        onChange={(e) => update({ nav: e.target.checked })}
                      />
                      Add to footer on publication
                    </label>
                  </>
                )}
                {path && (
                  <a
                    className="btn"
                    href={
                      "#new?lang=" +
                      data.lang +
                      "&copy=" +
                      encodeURIComponent(path)
                    }
                  >
                    Duplicate body
                  </a>
                )}
                {!data.existing &&
                  path &&
                  !data.live &&
                  !data.job &&
                  !data.removed && (
                    <details>
                      <summary>
                        {data.redirect
                          ? "Redirect to " + data.redirect
                          : "Redirect this old URL"}
                      </summary>
                      {!data.redirect && (
                        <label>
                          Published replacement path
                          <input
                            placeholder="/new-path"
                            value={target}
                            onChange={(e) => destination(e.target.value)}
                          />
                        </label>
                      )}
                      <Button
                        disabled={
                          actionsDisabled || (!target && !data.redirect)
                        }
                        action={async () => {
                          if (
                            await confirmAction(
                              data.redirect
                                ? "Remove this permanent redirect?"
                                : "Redirect " +
                                    path +
                                    " permanently to " +
                                    target +
                                    "?",
                            )
                          )
                            setLoaded(
                              await api("redirect", {
                                path,
                                version: data.version,
                                target: data.redirect ? "" : target,
                              }),
                            );
                        }}
                      >
                        {data.redirect ? "Remove redirect" : "Approve redirect"}
                      </Button>
                    </details>
                  )}
                {data.live ? (
                  <Button
                    disabled={actionsDisabled}
                    action={async () => {
                      if (
                        await confirmAction(
                          "Remove the published snapshot and return to the source or a 404?",
                        )
                      )
                        await release("unpublish");
                    }}
                  >
                    Unpublish
                  </Button>
                ) : (
                  !data.existing &&
                  path && (
                    <Button
                      disabled={actionsDisabled || !!data.job}
                      action={async () => {
                        if (
                          data.archived ||
                          (await confirmAction(
                            "Archive this unpublished page?",
                          ))
                        )
                          await release(data.archived ? "restore" : "archive");
                      }}
                    >
                      {data.archived ? "Restore page" : "Archive"}
                    </Button>
                  )
                )}
              </>
            )}
            {tab === "SEO" && (
              <>
                <h2>Search preview</h2>
                <code>https://aureliumstudio.com{data.path}</code>
                <b className="snippet">{data.title}</b>
                <p>{data.desc || "Add a description below."}</p>
                <small>{data.title.length} title characters · URL locked</small>
                <label>
                  Meta description · {data.desc.length}
                  <textarea
                    rows={5}
                    value={data.desc}
                    onChange={(e) => update({ desc: e.target.value })}
                  />
                </label>
                <label>
                  Social title
                  <input
                    value={data.social}
                    placeholder={data.title}
                    onChange={(e) => update({ social: e.target.value })}
                  />
                </label>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={data.noindex}
                    onChange={(e) => update({ noindex: e.target.checked })}
                  />
                  Exclude from indexing
                </label>
                <Button action={() => preview("")}>Check SEO & links</Button>
                {seo}
              </>
            )}
            {tab === "AI" && (
              <>
                <h2>Writing assistant</h2>
                <p>
                  Use the sparkle beside a block to revise that passage. Review
                  every suggestion before applying it.
                </p>
                {["title", "desc"].map((k) => (
                  <Button
                    key={k}
                    icon={Sparkles}
                    action={() =>
                      textAi(data[k] || data.title, (v) => update({ [k]: v }))
                    }
                  >
                    {k === "title" ? "Rewrite title" : "Write description"}
                  </Button>
                ))}
              </>
            )}
            {tab === "History" && (
              <>
                <h2>Revision history</h2>
                {data.version > 0 && !edit && (
                  <ExportCopy type="page" data={data} />
                )}
                {[
                  ...(data.existing ? [{ id: 0 }] : []),
                  ...(data.history || []),
                ].map((h) => (
                  <Button
                    key={h.id}
                    action={async () =>
                      compare(
                        await api(
                          h.id
                            ? endpoint(path) + "&id=" + h.id
                            : "source?path=" + encodeURIComponent(path),
                        ),
                      )
                    }
                  >
                    {h.id
                      ? "#" + h.id + " · " + date(h.created)
                      : "Original source"}
                  </Button>
                ))}
                {prior && (
                  <>
                    <small>{data.author} · Selected revision</small>
                    <b>{prior.title}</b>
                    <p>{prior.desc}</p>
                    <p>
                      {
                        prior.fields.filter((v, i) => v !== data.fields[i])
                          .length
                      }{" "}
                      text changes
                    </p>
                    <div className="result">
                      {prior.fields.map(
                        (v, i) =>
                          v !== data.fields[i] && (
                            <p key={i}>
                              <del>{data.fields[i]}</del>
                              <br />
                              {v}
                            </p>
                          ),
                      )}
                      {plain(prior.html)}
                    </div>
                    <Button
                      disabled={prior.source !== data.source}
                      action={() => {
                        update({
                          ...prior,
                          version: data.version,
                          live: data.live,
                          history: data.history,
                        });
                        compare(null);
                      }}
                    >
                      Restore as draft
                    </Button>
                  </>
                )}
              </>
            )}
            {tab === "Translate" && ref && (
              <>
                <h2>English reference</h2>
                <b>{ref.title}</b>
                <p>{ref.desc}</p>
                <div className="result">
                  {ref.fields.map((v, i) => (
                    <p key={i}>
                      {i + 1}. {v}
                    </p>
                  ))}
                  {plain(ref.html)}
                  {ref.sections.map((v, i) => (
                    <p key={i}>{v.text}</p>
                  ))}
                </div>
                <Button
                  disabled={actionsDisabled}
                  action={() => release("approve")}
                >
                  Approve {languages[data.lang]}
                </Button>
              </>
            )}
          </aside>
        </div>
      )}
      {ai && <Ai {...ai} status={status} close={() => ask(null)} />}
      {modal && review && (
        <Modal wide={modal === "Preview"} title={modal} close={() => show("")}>
          {modal === "Preview" ? (
            <>
              <div className="row">
                {[
                  ["Desktop", "100%"],
                  ["Tablet", "768px"],
                  ["Mobile", "390px"],
                ].map(([t, w]) => (
                  <button
                    key={w}
                    className={width === w ? "active" : ""}
                    onClick={() => size(w)}
                  >
                    {t}
                  </button>
                ))}
                <small>Forms, scripts and navigation disabled</small>
              </div>
              <iframe
                title="Website preview"
                style={{ width, maxWidth: "100%", margin: "auto" }}
                sandbox="allow-same-origin"
                srcDoc={review.html.replace(
                  "</head>",
                  "<style>[data-reveal],main,body{opacity:1!important;visibility:visible!important;transform:none!important}a,button,form{pointer-events:none!important}</style></head>",
                )}
              />
            </>
          ) : (
            <>
              <code>
                {status.site}
                {data.path}
              </code>
              <p>
                {languages[data.lang]} · Revision #{data.version} ·{" "}
                {changed.join(", ") || "Original copy"}
              </p>
              {seo}
              <p>
                {status.review
                  ? "Only this browser receives the update. Scheduled jobs run while Studio is open."
                  : "Only the integrated website receives this release."}{" "}
                Saving a later draft cancels the scheduled publication.
              </p>
              <label>
                Optional release time ·{" "}
                {Intl.DateTimeFormat().resolvedOptions().timeZone}
                <input
                  type="datetime-local"
                  value={due}
                  onChange={(e) => when(e.target.value)}
                />
              </label>
              <Button
                primary
                action={() => release(due ? "schedule" : "publish")}
              >
                {due
                  ? "Schedule release"
                  : status.review
                    ? "Publish in preview"
                    : "Publish now"}
              </Button>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
