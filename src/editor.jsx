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

function Ai({ status, text, apply, close }) {
  const [instruction, set] = useState(""),
    [result, out] = useState("");
  const generate = async () =>
    out((await api("ai", { instruction, text })).html);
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
            "Translate to German",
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
          {text.length} characters of source text will be shared with OpenAI.
        </small>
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
function Rich({ value, change, status }) {
  const [ai, ask] = useState(null);
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } })],
    content: value,
    onUpdate: ({ editor }) => change(editor.getHTML()),
  });
  useEditorState({ editor, selector: (ctx) => ctx.transactionNumber });
  useEffect(() => {
    if (editor && value !== editor.getHTML())
      editor.commands.setContent(value, { emitUpdate: false });
  }, [value, editor]);
  if (!editor) return null;
  const tools = [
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
            title={name}
            className={editor.isActive(name, opt) ? "active" : "bare"}
            onClick={() => editor.chain().focus()[cmd](opt).run()}
          >
            <Icon size={16} />
          </button>
        ))}
        <button
          title="Edit link"
          className="bare"
          onClick={() => {
            const href = prompt(
              "Link URL (clear to remove)",
              editor.getAttributes("link").href || "https://",
            );
            if (href !== null) {
              const chain = editor.chain().focus().extendMarkRange("link");
              href ? chain.setLink({ href }).run() : chain.unsetLink().run();
            }
          }}
        >
          <Link size={16} />
        </button>
        <div className="spacer" />
        <Button icon={Sparkles} action={select}>
          Ask AI
        </Button>
      </div>
      <EditorContent editor={editor} />
      <small>
        {editor.getText().split(/\s+/).filter(Boolean).length} words · Select
        text to edit just that passage with AI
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
    function stay(e) {
      if (
        e.target.closest('a[href^="#"]') &&
        !confirm("Discard your unsaved edits?")
      )
        e.preventDefault();
    }
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", stay);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", stay);
    };
  }, [dirty]);
}
export function Writing({ id, status }) {
  const [drafts, , err] = useData(id ? null : "drafts");
  const [saved, reload, error] = useData(
    id && id !== "new" ? "drafts/" + id : null,
  );
  const [edit, set] = useState(null);
  const data = edit || saved || (id === "new" ? { title: "", html: "" } : null);
  const [history, show] = useState(false);
  useDirty(!!edit);
  if (!id)
    return (
      <>
        <Heading
          title="AI editor"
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
  const save = async () => {
    const result = await api(
      id === "new" ? "drafts" : "drafts/" + id,
      data,
      id === "new" ? "POST" : "PUT",
    );
    set(null);
    notify("Draft saved");
    if (id === "new") location.hash = "editor?id=" + result.id;
    else reload();
  };
  return (
    <>
      <a href="#editor" className="link">
        <ChevronLeft size={16} />
        All drafts
      </a>
      <Heading title="AI editor" sub={edit ? "Unsaved changes" : "Draft"}>
        <Button
          icon={History}
          disabled={!saved?.history?.length}
          action={() => show(true)}
        >
          History
        </Button>
        <Button primary icon={Save} action={save} disabled={!data.title.trim()}>
          Save draft
        </Button>
      </Heading>
      <div className="box pad stack">
        <input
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
                if (confirm("Delete this draft and its history?")) {
                  await api("drafts/" + id, null, "DELETE");
                  location.hash = "editor";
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
function New({ start }) {
  const [slug, set] = useState(""),
    [lang, choose] = useState("en");
  const path = (lang === "en" ? "" : "/" + lang) + "/" + slug;
  const draft = new URLSearchParams(location.hash.split("?")[1]).get("draft");
  return (
    <section className="box pad stack limited">
      <h2>Choose a URL</h2>
      <label>
        Language
        <select value={lang} onChange={(e) => choose(e.target.value)}>
          {Object.entries(languages).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Page slug
        <input
          placeholder="services/design"
          value={slug}
          onChange={(e) =>
            set(e.target.value.toLowerCase().replaceAll(" ", "-"))
          }
        />
      </label>
      <small>aureliumstudio.com{path}</small>
      <Button
        primary
        disabled={!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(slug)}
        action={async () => {
          const data = await api("page?path=" + encodeURIComponent(path));
          if (data.existing || data.version)
            throw Error("This URL already exists. Choose another.");
          if (data.lang !== lang)
            throw Error("Use the language selector to set a prefix.");
          if (draft) {
            const d = await api("drafts/" + draft);
            data.html = d.html;
            data.title = d.title;
          }
          start(data);
        }}
      >
        Continue
      </Button>
    </section>
  );
}
export function PageEditor({ path, status }) {
  const [loaded, , err, setLoaded] = useData(
    path ? "page?path=" + encodeURIComponent(path) : null,
  );
  const [edit, set] = useState(null),
    [ai, ask] = useState(null),
    [preview, show] = useState(null),
    [q, find] = useState("");
  const data = edit || loaded;
  useDirty(!!edit);
  if (!data)
    return path ? (
      <Empty>{err}</Empty>
    ) : (
      <>
        <Heading title="New page" />
        <New start={set} />
      </>
    );
  const update = (patch) => set({ ...data, ...patch });
  const field = (i, value) =>
    update({ fields: data.fields.map((v, j) => (i === j ? value : v)) });
  const save = async () => {
    const saved = await api("page", data);
    setLoaded(saved);
    set(null);
    notify("Page draft saved");
    if (!path) location.hash = pageUrl(data.path);
  };
  const release = async (action) => {
    if (
      !confirm(
        action === "publish"
          ? "Publish this saved version to the connected website?"
          : "Remove this published version and fall back to the source site?",
      )
    )
      return;
    const result = await api(action, { path, version: data.version });
    setLoaded(result);
    notify(action === "publish" ? "Version published" : "Publication removed");
  };
  const restore = async (id) => {
    if (!id) return;
    const previous =
      id === "source"
        ? await api("source?path=" + encodeURIComponent(path))
        : await api("page?path=" + encodeURIComponent(path) + "&id=" + id);
    set({
      ...data,
      ...previous,
      version: data.version,
      conflict: previous.conflict || false,
    });
  };
  const textAi = (text, apply) =>
    ask({
      text,
      apply: (html) =>
        apply(
          new DOMParser().parseFromString(html, "text/html").body.textContent,
        ),
    });
  return (
    <>
      <a className="link" href="#pages">
        <ChevronLeft size={16} />
        Website pages
      </a>
      <Heading
        title={data.path}
        sub={
          languages[data.lang] +
          " · " +
          (edit
            ? "Unsaved changes"
            : data.live
              ? "Published version " + data.live
              : data.version
                ? "Draft"
                : "Synced from Aurelium")
        }
      >
        <Button
          icon={Eye}
          action={async () => show((await api("preview", data)).html)}
        >
          Preview
        </Button>
        <Button
          icon={Save}
          disabled={data.conflict || !data.title.trim()}
          action={save}
        >
          Save draft
        </Button>
        <Button
          icon={Upload}
          primary
          disabled={
            !!edit ||
            !data.version ||
            data.conflict ||
            data.live === data.version
          }
          action={() => release("publish")}
        >
          Publish
        </Button>
      </Heading>
      {data.conflict && (
        <p className="notice">
          The Aurelium source changed. Copy your edits and load the current
          source below before saving.
        </p>
      )}
      <div className="box pad stack">
        <div className="between">
          <h2>Page details</h2>
          <div className="row">
            {data.version > 0 && (
              <select
                aria-label="Restore version"
                value=""
                onChange={(e) =>
                  restore(e.target.value).catch((e) => notify(e.message, true))
                }
              >
                <option value="">Restore version</option>
                <option value="source">Current source</option>
                {data.history.map((v) => (
                  <option key={v.id} value={v.id}>
                    #{v.id} · {date(v.created)}
                  </option>
                ))}
              </select>
            )}
            {data.live && (
              <Button disabled={!!edit} action={() => release("unpublish")}>
                Unpublish
              </Button>
            )}
          </div>
        </div>
        <label>
          Page title
          <input
            placeholder="Add a title"
            value={data.title}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <label>
          Meta description
          <div className="row">
            <textarea
              rows={2}
              value={data.desc}
              onChange={(e) => update({ desc: e.target.value })}
            />
            <Button
              icon={Sparkles}
              action={() =>
                textAi(data.desc || data.title, (desc) => update({ desc }))
              }
            >
              AI
            </Button>
          </div>
        </label>
      </div>
      {!!data.fields.length && (
        <div className="box pad stack">
          <div className="between">
            <h2>
              Page copy <small>{data.fields.length} text blocks</small>
            </h2>
            <label className="search">
              <Search size={16} />
              <input
                placeholder="Find text"
                value={q}
                onChange={(e) => find(e.target.value)}
              />
            </label>
          </div>
          <div className="blocks">
            {data.fields.map(
              (v, i) =>
                v.toLowerCase().includes(q.toLowerCase()) && (
                  <div key={i} className="block">
                    <small>
                      {data.labels[i]} · {i + 1}
                    </small>
                    <textarea
                      aria-label={"Block " + (i + 1)}
                      rows={Math.min(10, Math.ceil(v.length / 75) || 1)}
                      value={v}
                      onChange={(e) => field(i, e.target.value)}
                    />
                    <Button
                      title="AI rewrite"
                      icon={Sparkles}
                      action={() => textAi(v, (out) => field(i, out))}
                    />
                  </div>
                ),
            )}
          </div>
        </div>
      )}
      <section className="box stack pad">
        <h2>{data.existing ? "Additional page content" : "Page content"}</h2>
        <Rich
          status={status}
          value={data.html}
          change={(html) => update({ html })}
        />
      </section>
      {ai && <Ai {...ai} close={() => ask(null)} status={status} />}
      {preview && (
        <Modal wide title="Website preview" close={() => show(null)}>
          <iframe
            title="Website preview"
            sandbox="allow-same-origin"
            srcDoc={preview.replace(
              "</head>",
              "<style>[data-reveal],main,body{opacity:1!important;visibility:visible!important;transform:none!important}a,button,form{pointer-events:none!important}</style></head>",
            )}
          />
        </Modal>
      )}
    </>
  );
}
