import { createRoot } from "react-dom/client";
import { useState, useRef, useEffect } from "react";
import {
  ChevronLeft,
  Search as SearchIcon,
  X,
  Printer,
  Undo2,
  Redo2,
  Settings2,
  Download,
  ChevronDown,
  Check,
  Copy,
  Trash2,
  Plus,
  FileText,
  Pencil,
  Upload,
  CodeXml,
  Braces,
  CheckCheck,
  FolderOpen,
} from "lucide-react";
import {
  clone,
  newMetadata,
  patchMeta,
  visible,
  travel,
  ordered,
  type Doc,
  type Library,
} from "./model";
import {
  download,
  initial,
  Saver,
  importDocument,
  exportDocument,
} from "./api";
import { Menu, Text } from "./ui";
import { Preview } from "./Preview";
import { Editor } from "./Editor";
import "./style.css";
import "./library.css";
import { Gallery, createResume } from "./Gallery";
import { Home, Dialog } from "./Home";
import { Appearance, persistSettings, type Mode } from "./Appearance";
import { desktop, useCommands, nativeFile, press } from "./desktop";

function App({ state }: { state: Library }) {
  const [lib, set] = useState(state),
    [saved, status] = useState("Saved");
  const [saver] = useState(() => new Saver(state.revision, status));
  const [mode, theme] = useState<Mode>(
    ["dark", "light"].includes(localStorage.theme)
      ? localStorage.theme
      : "system",
  );
  const [editing, edit] = useState(
    !!state.active &&
      state.metadata[state.active].trashed === null &&
      location.hash === "#doc/" + state.active,
  );
  const latest = useRef(state);
  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.body.classList.toggle(
        "dark",
        mode === "dark" || (mode === "system" && system.matches),
      );
    apply();
    localStorage.theme = mode;
    persistSettings();
    desktop?.postMessage({ action: "theme", mode });
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [mode]);
  useEffect(() => {
    window.studioFlush = async () => {
      document.querySelector<HTMLInputElement>("input.selector:focus")?.blur();
      return saver.flush();
    };
    desktop?.postMessage({
      action: "ready",
      view: editing ? "editor" : "library",
    });
  }, [editing, saver]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (saver.pending) {
        void saver.flush();
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [saver]);
  function commit(next: Library) {
    latest.current = next;
    set(next);
    saver.queue(next);
  }
  async function navigate(
    id: string | null,
    added?: Doc,
    folder: string | null = null,
    trash?: string,
  ) {
    const root = document.getElementById("root")!;
    if (root.inert) return;
    root.inert = true;
    try {
      if (!(await saver.flush())) return;
      let next = latest.current;
      if (added) {
        next = {
          ...next,
          docs: [...next.docs, added],
          metadata: {
            ...next.metadata,
            [added.id]: { ...newMetadata(), folder },
          },
        };
      }
      if (trash) next = patchMeta(next, trash, { trashed: Date.now() });
      if (id && next.metadata[id]?.trashed !== null) return;
      if (id) next = patchMeta(next, id, { opened: Date.now() });
      if (id || trash) commit({ ...next, active: id });
      window.history.replaceState(null, "", id ? "#doc/" + id : "/");
      edit(!!id);
    } finally {
      root.inert = false;
    }
  }
  async function restore(next: Library) {
    const root = document.getElementById("root")!;
    root.inert = true;
    try {
      if (await saver.restore(next)) {
        latest.current = next;
        set(next);
        return true;
      }
      return false;
    } finally {
      root.inert = false;
    }
  }
  const shared = { lib, saved, saver, mode, theme, navigate, commit };
  return editing && lib.active ? (
    <Workspace key={lib.active} {...shared} />
  ) : (
    <Home {...shared} restore={restore} />
  );
}
export type Shared = {
  lib: Library;
  saved: string;
  saver: Saver;
  mode: Mode;
  theme: (v: Mode) => void;
  navigate: (
    id: string | null,
    added?: Doc,
    folder?: string | null,
    trash?: string,
  ) => Promise<void>;
  commit: (next: Library) => void;
};
function Workspace({
  lib,
  saved,
  saver,
  mode,
  theme,
  navigate,
  commit,
}: Shared) {
  const past = useRef<Doc[]>([]),
    future = useRef<Doc[]>([]),
    typing = useRef({ key: "", time: 0 });
  const [compiled, ready] = useState<{ doc: Doc; pdf: Blob }>(),
    [target, focus] = useState<{ id: string }>();
  const [full, screen] = useState(false);
  const [quick, popup] = useState<{ id: string; x: number; y: number }>();
  const [split, resize] = useState(Number(localStorage.split) || 39);
  const current = lib.docs.find((d) => d.id === lib.active)!;
  const [finding, find] = useState(false),
    [query, search] = useState(""),
    [match, index] = useState(0);
  const hits = query.trim()
    ? ordered(current).filter((f) =>
        f.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
      )
    : [];
  function jump(n: number) {
    if (!hits.length) return;
    const i = (Math.max(-1, n) + hits.length) % hits.length;
    screen(false);
    index(i);
    focus({ id: hits[i].id });
  }
  function setWidth(value: number) {
    const width = Math.min(70, Math.max(28, value));
    localStorage.split = width;
    persistSettings();
    resize(width);
  }
  const input = useRef<HTMLInputElement>(null);
  const [renaming, rename] = useState(false);
  const pdf = compiled?.doc === current ? compiled.pdf : undefined;
  const draft = structuredClone(current);
  const selected = quick && ordered(draft).find((f) => f.id === quick.id);
  function replace(doc: Doc) {
    commit(
      patchMeta(
        { ...lib, docs: lib.docs.map((d) => (d.id === doc.id ? doc : d)) },
        doc.id,
        { modified: Date.now() },
      ),
    );
  }
  function save(key = "") {
    if (
      !key ||
      typing.current.key !== key ||
      Date.now() - typing.current.time > 800
    ) {
      past.current.push(current);
      if (past.current.length > 100) past.current.shift();
    }
    typing.current = { key, time: Date.now() };
    future.current = [];
    // Apply the same address synchronization in the sidebar and quick editor.
    for (const c of draft.contacts) {
      if (c.label.id !== key) continue;
      const old = current.contacts.find((item) => item.id === c.id);
      if (old && c.url === "mailto:" + old.label.text)
        c.url = "mailto:" + c.label.text;
    }
    replace(draft);
  }
  function history(redo = false) {
    typing.current.key = "";
    const next = redo
      ? travel(future.current, current, past.current)
      : travel(past.current, current, future.current);
    if (next !== current) replace(next);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        if (finding) find(false);
        else if (quick) popup(undefined);
        else screen(false);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function add(doc: Doc) {
    void navigate(doc.id, doc, lib.metadata[current.id].folder);
  }
  const [creating, create] = useState(false);
  const [titleText, setTitle] = useState("");
  const [kind, choose] = useState("blank");
  function newResume() {
    setTitle("Untitled résumé");
    choose("blank");
    create(true);
  }
  function name(action: "Rename" | "Duplicate") {
    const title = prompt(
      action + " résumé",
      action === "Rename" ? current.title : current.title + " copy",
    )?.trim();
    if (!title) return;
    if (title.length > 120) return alert("Use at most 120 characters.");
    if (action === "Rename") {
      draft.title = title;
      save();
    } else add({ ...clone(current), title });
  }
  async function upload(file: File) {
    try {
      const doc = await importDocument(file);
      if (doc) add(doc);
    } catch (e: any) {
      alert("Could not import. " + e.message.slice(0, 400));
    }
  }
  const filename = current.title.replace(/[/\\:]/g, "-");
  const print = () =>
    pdf
      ? nativeFile(pdf, filename + ".pdf", "print")
      : alert("Wait for a successful compilation before printing.");
  useCommands({
    undo: () => history(),
    redo: () => history(true),
    save: () => void window.studioFlush?.(),
    new: newResume,
    import: () => input.current?.click(),
    find: () => {
      find(true);
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLInputElement>(".find input");
        field?.focus();
        field?.select();
      });
    },
    settings: () => press('[aria-label="Settings"]'),
    library: () => void navigate(null),
    preview: () => screen(!full),
    zoomIn: () => press('[title="Zoom in"]'),
    zoomOut: () => press('[title="Zoom out"]'),
    page: () => window.dispatchEvent(new Event("fit-page")),
    width: () => window.dispatchEvent(new Event("fit-width")),
    print,
    pdf: () =>
      pdf
        ? download(pdf, filename + ".pdf")
        : alert("Wait for a successful compilation before exporting."),
    tex: () => void exportDocument(current, "tex"),
    json: () => void exportDocument(current, "json"),
  });
  const failed = saved.startsWith("Save failed");
  return (
    <>
      {creating && (
        <Dialog
          title="New résumé"
          busy={false}
          close={() => create(false)}
          submit={() => {
            if (!titleText.trim()) return alert("Enter a name.");
            add(createResume(kind, titleText.trim(), lib.docs));
          }}
        >
          <label>
            Document name
            <input
              required
              maxLength={120}
              value={titleText}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <Gallery
            kind={kind}
            choose={choose}
            docs={lib.docs.filter((d) => visible(lib, d.id))}
          />
        </Dialog>
      )}
      <header>
        <button
          title="Document library"
          aria-label="Library"
          onClick={() => navigate(null)}
        >
          <ChevronLeft /> Library
        </button>
        {renaming ? (
          <input
            aria-label="Document name"
            className="selector"
            maxLength={120}
            autoFocus
            defaultValue={current.title}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") e.currentTarget.value = current.title;
              if (e.key === "Enter" || e.key === "Escape")
                e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const title = e.target.value.trim();
              rename(false);
              if (title && title !== current.title) {
                draft.title = title;
                save();
              }
            }}
          />
        ) : (
          <Menu
            label="Documents"
            cls="selector"
            face={
              <>
                <b>{current.title}</b>
                <ChevronDown />
              </>
            }
          >
            <strong>Documents</strong>
            {lib.docs
              .filter((d) => visible(lib, d.id))
              .map((d) => (
                <button
                  key={d.id}
                  onClick={() => d.id !== current.id && navigate(d.id)}
                >
                  {d.id === current.id ? <Check /> : <FileText />}
                  <b>{d.title}</b>
                </button>
              ))}
            <hr />
            <button onClick={newResume}>
              <Plus />
              New résumé
            </button>
            <button onClick={() => input.current?.click()}>
              <Upload />
              Import .tex or JSON
            </button>
            <hr />
            <button onClick={() => name("Rename")}>
              <Pencil />
              Rename
            </button>
            <button onClick={() => name("Duplicate")}>
              <Copy />
              Duplicate
            </button>
            <button
              className="bad"
              onClick={() => {
                if (confirm("Move “" + current.title + "” to Trash?")) {
                  const next = lib.docs.find(
                    (d) => d.id !== current.id && visible(lib, d.id),
                  );
                  void navigate(next?.id ?? null, undefined, null, current.id);
                }
              }}
            >
              <Trash2 />
              Delete
            </button>
          </Menu>
        )}
        {!renaming && (
          <button
            title="Rename résumé"
            aria-label="Rename résumé"
            onClick={() => rename(true)}
          >
            <Pencil />
          </button>
        )}
        <input
          hidden
          type="file"
          ref={input}
          accept=".json,.tex"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = "";
          }}
        />
        <button
          className={"saved " + (failed ? "bad" : "")}
          title={saved}
          onClick={() => saver.flush()}
        >
          <CheckCheck />
          {failed ? "Save failed · Retry" : saved}
        </button>
        <div className="spacer" />
        <button
          title="Undo (⌘Z)"
          disabled={!past.current.length}
          onClick={() => history()}
        >
          <Undo2 />
        </button>
        <button
          title="Redo (⇧⌘Z)"
          disabled={!future.current.length}
          onClick={() => history(true)}
        >
          <Redo2 />
        </button>
        <i />
        <button
          aria-label="Find"
          title="Find (⌘F)"
          onClick={() => window.studioCommand?.("find")}
        >
          <SearchIcon />
        </button>
        <Menu label="Settings" face={<Settings2 />}>
          <Appearance mode={mode} theme={theme} />
          <button
            onClick={() => {
              setWidth(39);
            }}
          >
            <FolderOpen />
            Reset pane widths
          </button>
        </Menu>
        <div className="export">
          <button
            disabled={!pdf}
            onClick={() => pdf && download(pdf, filename + ".pdf")}
          >
            <Download />
            Export PDF
          </button>
          <Menu label="More exports" face={<ChevronDown />}>
            {desktop && (
              <button disabled={!pdf} onClick={print}>
                <Printer />
                Print…
              </button>
            )}
            <button onClick={() => exportDocument(current, "tex")}>
              <CodeXml />
              Export LaTeX
            </button>
            <button
              onClick={() =>
                download(
                  new Blob([JSON.stringify(current, null, 2)]),
                  filename + ".json",
                )
              }
            >
              <Braces />
              Export JSON backup
            </button>
          </Menu>
        </div>
      </header>
      {finding && (
        <form
          className="find flex"
          onSubmit={(e) => {
            e.preventDefault();
            jump(match + 1);
          }}
        >
          <SearchIcon />
          <input
            type="search"
            aria-label="Find in résumé"
            placeholder="Find in résumé"
            autoFocus
            value={query}
            onChange={(e) => {
              search(e.target.value);
              index(-1);
            }}
          />
          <span aria-live="polite">
            {hits.length
              ? Math.min(match + 1, hits.length) + " of " + hits.length
              : "No matches"}
          </span>
          <button
            type="button"
            disabled={!hits.length}
            onClick={() => jump(match - 1)}
          >
            Previous
          </button>
          <button disabled={!hits.length}>Next</button>
          <button
            type="button"
            aria-label="Close Find"
            onClick={() => find(false)}
          >
            <X />
          </button>
        </form>
      )}
      {failed && <div className="warning">{saved}</div>}
      <main
        className={full ? "full" : ""}
        style={{
          gridTemplateColumns: full
            ? "1fr"
            : "clamp(365px, " + split + "%, calc(100% - 390px)) 1px 1fr",
        }}
      >
        <Editor key={draft.id} d={draft} save={save} target={target} />
        <div
          className="divider"
          tabIndex={0}
          role="separator"
          aria-orientation="vertical"
          aria-label="Editor width"
          aria-valuemin={28}
          aria-valuemax={70}
          aria-valuenow={Math.round(split)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              setWidth(split + (e.key === "ArrowLeft" ? -2 : 2));
            }
          }}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setWidth((e.clientX / innerWidth) * 100);
          }}
        />
        <Preview
          key={"pdf" + draft.id}
          doc={current}
          full={full}
          toggle={() => {
            popup(undefined);
            screen(!full);
          }}
          ready={(blob) =>
            ready(blob ? { doc: current, pdf: blob } : undefined)
          }
          focus={(id, x, y) => {
            if (full) popup({ id, x, y });
            else focus({ id });
          }}
        />
        {full && quick && selected && (
          <div
            className="quick"
            key={selected.id}
            style={{
              left: Math.min(innerWidth - 400, Math.max(10, quick.x - 185)),
              top: Math.min(innerHeight - 225, quick.y + 14),
            }}
            ref={(el) => {
              if (el && !el.contains(document.activeElement))
                el.querySelector("textarea")?.focus();
            }}
          >
            <div className="flex">
              Quick edit
              <div className="spacer" />
              <button className="add" onClick={() => popup(undefined)}>
                Done
              </button>
            </div>
            <Text f={selected} bullet label="Quick edit" save={save} />
          </div>
        )}
      </main>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
initial()
  .then((state) => root.render(<App state={state} />))
  .catch((e) => {
    desktop?.postMessage({ action: "error", message: e.message });
    root.render(<p>Unable to open local library. {e.message}</p>);
  });
