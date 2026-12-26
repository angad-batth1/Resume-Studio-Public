import {
  useState,
  useRef,
  useEffect,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  Files,
  Clock3,
  Star,
  Archive,
  Trash2,
  Folder,
  FolderPlus,
  Plus,
  Upload,
  Search,
  LayoutGrid,
  List,
  ChevronDown,
  Check,
  Pencil,
  Copy,
  FolderInput,
  Download,
  CodeXml,
  Braces,
  ArchiveRestore,
  Undo2,
  Tags,
  FileText,
  FilePlus2,
  Settings2,
  FolderOpen,
  X,
  HardDrive,
  FileDown,
  FileUp,
  ArrowUp,
  ArrowDown,
  CircleAlert,
  SquareArrowOutUpRight,
} from "lucide-react";
import {
  blankJake,
  clone,
  patchMeta,
  purge,
  readLibrary,
  removeFolder,
  uid,
  visible,
  type Library,
  type Doc,
  type Metadata,
} from "./model";
import { api, download, importDocument, exportDocument } from "./api";
import type { Shared } from "./main";
import { Menu } from "./ui";

import { Appearance, persistSettings, restoreSettings } from "./Appearance";
import { useCommands, press } from "./desktop";
const views = [
  ["all", "All Documents", Files],
  ["recent", "Recents", Clock3],
  ["favourites", "Favourites", Star],
  ["archive", "Archive", Archive],
  ["trash", "Trash", Trash2],
] as const;
const sorts = {
  modified: "Last modified",
  created: "Date created",
  title: "Name",
  opened: "Last opened",
};
type Sort = keyof typeof sorts;
type DialogState =
  | { action: "New résumé" | "New folder" }
  | { action: "Rename folder"; id: string }
  | {
      action:
        | "Import résumé"
        | "Duplicate"
        | "Rename"
        | "Edit tags"
        | "Move to folder";
      doc: Doc;
    };
const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});
function Stamp({ time }: { time: number }) {
  return (
    <time
      title={new Date(time).toLocaleString()}
      dateTime={new Date(time).toISOString()}
    >
      {date.format(time)}
    </time>
  );
}
function Thumb({ doc, time }: { doc: Doc; time: string }) {
  const [error, fail] = useState(false);
  return error ? (
    <span
      className="thumb-error"
      title="Open the résumé to check its compilation"
    >
      <CircleAlert />
      Preview unavailable
    </span>
  ) : (
    <img
      loading="lazy"
      draggable={false}
      alt={doc.title + " PDF preview"}
      src={"/api/thumbnail/" + doc.id + "?v=" + time}
      onError={() => fail(true)}
    />
  );
}

function Dialog({
  children,
  close,
  submit,
  title,
  busy,
}: {
  children: ReactNode;
  close: () => void;
  submit: () => void;
  title: string;
  busy: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
    dialog.current!.querySelector("input")?.select();
  }, []);
  return (
    <dialog
      className="lib-dialog"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-label={title}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2>{title}</h2>
        {children}
        <div className="flex">
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy
              ? "Working…"
              : title.startsWith("New")
                ? "Create"
                : title === "Import résumé"
                  ? "Import"
                  : title === "Duplicate"
                    ? "Duplicate"
                    : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function Home({
  lib,
  commit,
  navigate,
  restore,
  saver,
  saved,
  mode,
  theme,
}: Shared & { restore: (next: Library) => Promise<boolean> }) {
  const [selected, highlight] = useState("");
  const [generation, refresh] = useState(0);
  const [view, select] = useState("all"),
    [query, search] = useState(""),
    [list, layout] = useState(localStorage.libraryView === "list"),
    [sort, sortBy] = useState<Sort>(
      (Object.hasOwn(sorts, localStorage.librarySort)
        ? localStorage.librarySort
        : "modified") as Sort,
    ),
    [ascending, direction] = useState(localStorage.libraryOrder === "asc");
  const [dialog, show] = useState<DialogState>(),
    [value, change] = useState(""),
    [kind, choose] = useState("blank"),
    [busy, working] = useState(false),
    [error, message] = useState(""),
    [drop, over] = useState("");
  const upload = useRef<HTMLInputElement>(null),
    backup = useRef<HTMLInputElement>(null);
  const folder = lib.folders.find((f) => f.id === view);
  const title =
    folder?.name ?? views.find(([id]) => id === view)?.[1] ?? "All Documents";
  const active = lib.docs.filter((d) => visible(lib, d.id));
  function visit(id: string) {
    highlight("");
    select(id);
    search("");
    if (id === "recent") {
      sortBy("opened");
      direction(false);
    } else if (view === "recent") {
      sortBy((localStorage.librarySort || "modified") as Sort);
      direction(localStorage.libraryOrder === "asc");
    }
  }
  function ordering(key: Sort, asc: boolean) {
    sortBy(key);
    direction(asc);
    if (view !== "recent") {
      localStorage.librarySort = key;
      localStorage.libraryOrder = asc ? "asc" : "desc";
      persistSettings();
    }
  }
  const docs = lib.docs
    .filter((d) => {
      const m = lib.metadata[d.id];
      if (
        !(d.title + " " + m.tags.join(" "))
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
      )
        return false;
      if (view === "trash") return m.trashed !== null;
      if (m.trashed !== null) return false;
      if (view === "archive") return m.archived;
      if (m.archived) return false;
      return (
        view === "all" ||
        (view === "recent" && m.opened !== null) ||
        (view === "favourites" && m.favourite) ||
        m.folder === view
      );
    })
    .sort((a, b) => {
      const delta =
        sort === "title"
          ? a.title.localeCompare(b.title, undefined, {
              numeric: true,
              sensitivity: "base",
            })
          : (lib.metadata[a.id][sort] ?? 0) - (lib.metadata[b.id][sort] ?? 0);
      return (ascending ? delta : -delta) || a.title.localeCompare(b.title);
    });
  function meta(id: string, patch: Partial<Metadata>) {
    commit(patchMeta(lib, id, patch));
  }
  function promptFor(state: DialogState, initial = "") {
    change(initial);
    message("");
    choose("blank");
    show(state);
  }
  function close() {
    show(undefined);
    message("");
  }
  async function submit() {
    if (!dialog || busy) return;
    const name = value.trim();
    const action = dialog.action;
    if (!name && !["Edit tags", "Move to folder"].includes(action))
      return message("Enter a name.");
    working(true);
    try {
      if (action === "New folder" || action === "Rename folder") {
        const id = "id" in dialog ? dialog.id : uid();
        if (
          lib.folders.some(
            (f) => f.id !== id && f.name.toLowerCase() === name.toLowerCase(),
          )
        )
          return message("A folder with this name already exists.");
        const folders =
          action === "New folder"
            ? [...lib.folders, { id, name }]
            : lib.folders.map((f) => (f.id === id ? { id, name } : f));
        commit({ ...lib, folders });
      } else if (action === "New résumé") {
        const doc: Doc =
          kind === "blank"
            ? blankJake(name)
            : kind === "jake"
              ? await (await api("starter")).json()
              : clone(active.find((d) => d.id === kind)!);
        await navigate(doc.id, { ...doc, title: name }, folder?.id);
      } else if ("doc" in dialog) {
        const doc = dialog.doc;
        if (action === "Edit tags") {
          const tags = [
            ...new Set(
              name
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
            ),
          ];
          if (tags.length > 20 || tags.some((t) => t.length > 40))
            return message("Use up to 20 tags of 40 characters each.");
          meta(doc.id, { tags });
        }
        if (action === "Move to folder") meta(doc.id, { folder: name || null });
        if (action === "Rename")
          commit(
            patchMeta(
              {
                ...lib,
                docs: lib.docs.map((d) =>
                  d.id === doc.id ? { ...doc, title: name } : d,
                ),
              },
              doc.id,
              { modified: Date.now() },
            ),
          );
        if (action === "Duplicate" || action === "Import résumé") {
          const copy = clone(doc);
          await navigate(
            copy.id,
            { ...copy, title: name },
            action === "Duplicate" ? lib.metadata[doc.id].folder : folder?.id,
          );
        }
      }
      close();
    } catch (e: any) {
      message(e.message.slice(0, 250));
    } finally {
      working(false);
    }
  }
  async function load(file: File, whole = false) {
    try {
      if (whole) {
        if (file.size > 64000000) throw Error("Backup file is too large.");
        const next = readLibrary(JSON.parse(await file.text()));
        if (new Blob([JSON.stringify(next)]).size > 7999900)
          throw Error("Backup exceeds the 8 MB library limit.");
        if (
          confirm(
            "Replace this library with " +
              next.docs.length +
              " résumés and " +
              next.folders.length +
              " folders? A copy of the current library will be saved in the data folder.",
          ) &&
          (await restore(next))
        ) {
          refresh(Date.now());
          visit("all");
        }
      } else {
        if (
          file.size < 10000 &&
          file.name.toLowerCase().endsWith(".json") &&
          restoreSettings(JSON.parse(await file.text()))
        )
          return;
        const doc = await importDocument(file);
        if (doc) promptFor({ action: "Import résumé", doc }, doc.title);
      }
    } catch (e: any) {
      alert("Could not import. " + e.message.slice(0, 300));
    }
  }
  function target(id: string) {
    return {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes("application/x-studio-id")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        over(id);
      },
      onDragLeave: () => over(""),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        over("");
        const doc = e.dataTransfer.getData("application/x-studio-id");
        if (!active.some((d) => d.id === doc)) return;
        meta(
          doc,
          id === "archive"
            ? { archived: true }
            : id === "trash"
              ? { trashed: Date.now() }
              : id === "favourites"
                ? { favourite: true }
                : { folder: id === "all" ? null : id },
        );
      },
    };
  }
  const navClass = (id: string) =>
    "lib-nav" +
    (view === id ? " chosen" : "") +
    (drop === id ? " dropping" : "");
  function actions(doc: Doc) {
    const m = lib.metadata[doc.id],
      id = doc.id;
    return (
      <Menu cls="doc-options" label={"Actions for " + doc.title}>
        {m.trashed !== null ? (
          <>
            <button onClick={() => meta(id, { trashed: null })}>
              <Undo2 />
              Restore
            </button>
            <button
              className="bad"
              onClick={() => {
                if (
                  confirm(
                    "Permanently delete “" +
                      doc.title +
                      "”? This cannot be undone.",
                  )
                )
                  commit(purge(lib, id));
              }}
            >
              <Trash2 />
              Delete permanently
            </button>
          </>
        ) : (
          <>
            <button onClick={() => navigate(id)}>
              <SquareArrowOutUpRight />
              Open
            </button>
            <button
              onClick={() => promptFor({ action: "Rename", doc }, doc.title)}
            >
              <Pencil />
              Rename
            </button>
            <button
              onClick={() =>
                promptFor(
                  { action: "Duplicate", doc },
                  doc.title.slice(0, 115) + " copy",
                )
              }
            >
              <Copy />
              Duplicate
            </button>
            <button
              onClick={() =>
                promptFor({ action: "Move to folder", doc }, m.folder ?? "")
              }
            >
              <FolderInput />
              Move to folder
            </button>
            <button
              onClick={() =>
                promptFor({ action: "Edit tags", doc }, m.tags.join(", "))
              }
            >
              <Tags />
              Edit tags
            </button>
            <button onClick={() => meta(id, { favourite: !m.favourite })}>
              <Star />
              {m.favourite ? "Remove from favourites" : "Add to favourites"}
            </button>
            <hr />
            <button onClick={() => exportDocument(doc, "pdf")}>
              <Download />
              Export PDF
            </button>
            <button onClick={() => exportDocument(doc, "tex")}>
              <CodeXml />
              Export LaTeX
            </button>
            <button onClick={() => exportDocument(doc, "json")}>
              <Braces />
              Export JSON
            </button>
            <hr />
            <button onClick={() => meta(id, { archived: !m.archived })}>
              {m.archived ? (
                <>
                  <ArchiveRestore />
                  Unarchive
                </>
              ) : (
                <>
                  <Archive />
                  Archive
                </>
              )}
            </button>
            <button
              className="bad"
              onClick={() => meta(id, { trashed: Date.now() })}
            >
              <Trash2 />
              Move to Trash
            </button>
          </>
        )}
      </Menu>
    );
  }
  useCommands({
    new: () => promptFor({ action: "New résumé" }, "Untitled résumé"),
    import: () => upload.current?.click(),
    find: () => {
      const input =
        document.querySelector<HTMLInputElement>(".lib-search input");
      input?.focus();
      input?.select();
    },
    settings: () => press('[aria-label="Library settings"]'),
    save: () => void saver.flush(),
  });
  const moving = dialog?.action === "Move to folder",
    tagging = dialog?.action === "Edit tags";
  return (
    <div className="library">
      <aside>
        <div className="sidebar-heading">Library</div>
        <nav aria-label="Library">
          {views.map(([id, label, Icon]) => (
            <button
              key={id}
              className={navClass(id)}
              aria-current={view === id ? "page" : undefined}
              onClick={() => visit(id)}
              {...(id === "recent" ? {} : target(id))}
            >
              <Icon />
              {label}
            </button>
          ))}
          <div className="folders-head">
            Folders
            <div className="spacer" />
            <button
              title="New folder"
              aria-label="New folder"
              onClick={() => promptFor({ action: "New folder" })}
            >
              <FolderPlus />
            </button>
          </div>
          {lib.folders.map((f) => (
            <div className={navClass(f.id)} key={f.id} {...target(f.id)}>
              <button onClick={() => visit(f.id)} title={f.name}>
                <Folder />
                <b>{f.name}</b>
              </button>
              <Menu label={"Actions for folder " + f.name}>
                <button
                  onClick={() =>
                    promptFor({ action: "Rename folder", id: f.id }, f.name)
                  }
                >
                  <Pencil />
                  Rename folder
                </button>
                <button
                  className="bad"
                  onClick={() => {
                    if (
                      confirm(
                        "Delete “" +
                          f.name +
                          "”? Its résumés will be kept without a folder.",
                      )
                    ) {
                      if (view === f.id) visit("all");
                      commit(removeFolder(lib, f.id));
                    }
                  }}
                >
                  <Trash2 />
                  Delete folder
                </button>
              </Menu>
            </div>
          ))}
          {!lib.folders.length && (
            <button
              className="create-folder"
              onClick={() => promptFor({ action: "New folder" })}
            >
              <Plus />
              Create folder
            </button>
          )}
        </nav>
        <div className="lib-foot">
          <button
            title="Show data folder in Finder"
            onClick={() => api("reveal", {}).catch((e) => alert(e.message))}
          >
            <HardDrive />
            On this Mac
          </button>
          <Menu label="Library settings" face={<Settings2 />}>
            <Appearance mode={mode} theme={theme} />
            <button
              onClick={() =>
                download(
                  new Blob(
                    [
                      JSON.stringify(
                        { ...lib, revision: saver.revision },
                        null,
                        2,
                      ),
                    ],
                    { type: "application/json" },
                  ),
                  "Resume Studio library.json",
                )
              }
            >
              <FileDown />
              Back up library
            </button>
            <button onClick={() => backup.current?.click()}>
              <FileUp />
              Restore library
            </button>
            <button
              onClick={() => api("reveal", {}).catch((e) => alert(e.message))}
            >
              <FolderOpen />
              Show data folder in Finder
            </button>
          </Menu>
        </div>
      </aside>
      <div className="lib-body">
        <div className="lib-bar">
          <h1 title={title}>{title}</h1>
          <div className="spacer" />
          <div className="lib-search">
            <Search />
            <input
              type="search"
              aria-label="Search résumés"
              placeholder="Search by name or tag"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => search("")}>
                <X />
              </button>
            )}
          </div>
          <button
            aria-label="Import Résumé"
            title="Import résumé (⌘O)"
            className="secondary"
            onClick={() => upload.current?.click()}
          >
            <Upload />
            Import
          </button>
          <button
            className="primary"
            title="New résumé (⌘N)"
            aria-label="New Résumé"
            onClick={() =>
              promptFor({ action: "New résumé" }, "Untitled résumé")
            }
          >
            <Plus />
            New Résumé
          </button>
        </div>
        <input
          hidden
          type="file"
          ref={upload}
          accept=".tex,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file);
            e.target.value = "";
          }}
        />
        <input
          hidden
          type="file"
          ref={backup}
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file, true);
            e.target.value = "";
          }}
        />
        {saved.startsWith("Save failed") && (
          <div className="warning" role="alert">
            {saved}
            <button onClick={() => saver.flush()}>Retry</button>
          </div>
        )}
        <div
          className="lib-scroll"
          onMouseDown={(e) => {
            if (!(e.target as HTMLElement).closest("article,button"))
              highlight("");
          }}
        >
          <div className="lib-tools">
            <span>
              {docs.length} {docs.length === 1 ? "document" : "documents"}
              {selected && docs.some((d) => d.id === selected)
                ? " · 1 selected"
                : ""}
            </span>
            <div className="spacer" />
            <Menu
              label="Sort by"
              face={
                <>
                  {sorts[sort]}
                  <ChevronDown />
                </>
              }
            >
              {(Object.keys(sorts) as Sort[]).map((key) => (
                <button
                  key={key}
                  onClick={() => ordering(key, key === "title")}
                >
                  {sort === key ? <Check /> : <span style={{ width: 15 }} />}
                  {sorts[key]}
                </button>
              ))}
            </Menu>
            <button
              title={ascending ? "Sort descending" : "Sort ascending"}
              onClick={() => ordering(sort, !ascending)}
            >
              {ascending ? <ArrowUp /> : <ArrowDown />}
            </button>
            <div className="view-switch">
              {(
                [
                  ["Grid view", LayoutGrid],
                  ["List view", List],
                ] as const
              ).map(([label, Icon], idx) => (
                <button
                  key={idx}
                  title={String(label)}
                  aria-pressed={list === !!idx}
                  onClick={() => {
                    layout(!!idx);
                    localStorage.libraryView = idx ? "list" : "grid";
                    persistSettings();
                  }}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </div>
          {!docs.length ? (
            <div className="empty-library">
              {query ? (
                <Search />
              ) : view === "trash" ? (
                <Trash2 />
              ) : folder ? (
                <Folder />
              ) : (
                <FileText />
              )}
              <h2>
                {query
                  ? "No matching résumés"
                  : view === "trash"
                    ? "Trash is empty"
                    : view === "archive"
                      ? "No archived résumés"
                      : view === "recent"
                        ? "No recently opened résumés"
                        : view === "favourites"
                          ? "No favourites yet"
                          : folder
                            ? "This folder is empty"
                            : "Your library is empty"}
              </h2>
              <p>
                {query
                  ? "Try a different name or tag."
                  : view === "favourites"
                    ? "Click the star beside a résumé to keep it here."
                    : folder
                      ? "Drag a résumé here from All Documents, or create one in this folder."
                      : view === "all"
                        ? "Create your first résumé or import a LaTeX file or JSON backup."
                        : ""}
              </p>
            </div>
          ) : (
            <div className={list ? "lib-list" : "lib-grid"}>
              {list && (
                <div className="list-labels">
                  <span>Name</span>
                  <span>Folder</span>
                  <span>Last modified</span>
                  <span>Date created</span>
                </div>
              )}
              {docs.map((doc) => {
                const m = lib.metadata[doc.id],
                  directory = lib.folders.find((f) => f.id === m.folder);
                const trash = m.trashed !== null;
                return (
                  <article
                    key={doc.id}
                    className={
                      "doc-card" + (selected === doc.id ? " selected" : "")
                    }
                    onClick={() => highlight(doc.id)}
                    onKeyDown={(e) => {
                      if (
                        document.querySelector(".menu") ||
                        !(e.target as HTMLElement).matches(".doc-open")
                      )
                        return;
                      const item = e.currentTarget;
                      const all = [
                        ...item.parentElement!.querySelectorAll<HTMLElement>(
                          "article",
                        ),
                      ];
                      const row = all.filter(
                        (a) => a.offsetTop === all[0].offsetTop,
                      ).length;
                      const delta = (
                        {
                          ArrowDown: row,
                          ArrowUp: -row,
                          ArrowLeft: -1,
                          ArrowRight: 1,
                        } as Record<string, number>
                      )[e.key];
                      if (delta && !e.metaKey) {
                        e.preventDefault();
                        const next =
                          all[
                            all.indexOf(item) + delta
                          ]?.querySelector<HTMLButtonElement>(".doc-open");
                        next?.focus();
                      }
                      if (e.key === "Escape") highlight("");
                      if (e.metaKey && e.key === "ArrowDown" && !trash) {
                        e.preventDefault();
                        void navigate(doc.id);
                        return;
                      }
                      if ((e.key === "F2" || e.key === "Enter") && !trash) {
                        e.preventDefault();
                        if (!e.metaKey || e.key === "F2")
                          promptFor({ action: "Rename", doc }, doc.title);
                        else void navigate(doc.id);
                      }
                      if (
                        e.key === "ContextMenu" ||
                        (e.shiftKey && e.key === "F10")
                      ) {
                        e.preventDefault();
                        item
                          .querySelector<HTMLButtonElement>(".doc-options")
                          ?.click();
                      }
                    }}
                    draggable={visible(lib, doc.id)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-studio-id", doc.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => over("")}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      highlight(doc.id);
                      e.currentTarget
                        .querySelector<HTMLButtonElement>(".doc-options")
                        ?.click();
                    }}
                  >
                    <button
                      className="doc-open"
                      aria-disabled={trash}
                      aria-label={(trash ? "Trashed " : "Open ") + doc.title}
                      aria-pressed={selected === doc.id}
                      onFocus={() => highlight(doc.id)}
                      onClick={(e) => {
                        if (e.detail === 0 && !trash) void navigate(doc.id);
                        else {
                          e.currentTarget.focus({ preventScroll: true });
                          highlight(doc.id);
                        }
                      }}
                      onDoubleClick={() => {
                        if (!trash) void navigate(doc.id);
                      }}
                    >
                      <span className="thumb">
                        <Thumb
                          key={m.modified + "-" + generation}
                          doc={doc}
                          time={m.modified + "-" + generation}
                        />
                      </span>
                      <span className="doc-info">
                        <b title={doc.title}>{doc.title}</b>
                        {list && view === "recent" && m.opened && (
                          <span className="doc-date">
                            Opened <Stamp time={m.opened} />
                          </span>
                        )}
                        {m.tags.length > 0 && (
                          <span className="doc-tags" title={m.tags.join(", ")}>
                            {m.tags.map((tag) => (
                              <span key={tag}>{tag}</span>
                            ))}
                          </span>
                        )}
                      </span>
                      <span className="location">
                        {directory && <Folder />}
                        {directory?.name ?? (list ? "—" : "")}
                      </span>
                      <span className="doc-date">
                        {!list && view === "recent" && "Opened "}
                        <Stamp
                          time={
                            !list && view === "recent" && m.opened
                              ? m.opened
                              : m.modified
                          }
                        />
                      </span>
                      {list && (
                        <span className="doc-date">
                          <Stamp time={m.created} />
                        </span>
                      )}
                    </button>
                    <div className="doc-actions">
                      {!trash && (
                        <button
                          className={m.favourite ? "starred" : ""}
                          title={
                            m.favourite
                              ? "Remove from favourites"
                              : "Add to favourites"
                          }
                          onClick={() =>
                            meta(doc.id, { favourite: !m.favourite })
                          }
                        >
                          <Star fill={m.favourite ? "currentColor" : "none"} />
                        </button>
                      )}
                      {actions(doc)}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {dialog && (
        <Dialog title={dialog.action} close={close} submit={submit} busy={busy}>
          {moving ? (
            <label>
              Folder
              <select value={value} onChange={(e) => change(e.target.value)}>
                <option value="">No folder</option>
                {lib.folders.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {tagging
                ? "Tags, separated by commas"
                : dialog.action.endsWith("folder")
                  ? "Folder name"
                  : "Document name"}
              <input
                required={!tagging}
                maxLength={
                  tagging ? 840 : dialog.action.endsWith("folder") ? 80 : 120
                }
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            </label>
          )}
          {dialog.action === "New résumé" && (
            <>
              <div className="template-options">
                <button
                  type="button"
                  aria-pressed={kind === "blank"}
                  onClick={() => choose("blank")}
                >
                  <FilePlus2 />
                  Blank Jake’s Resume
                </button>
                <button
                  type="button"
                  aria-pressed={kind === "jake"}
                  onClick={() => choose("jake")}
                >
                  <FileText />
                  Sky Thistledown example
                </button>
              </div>
              {active.length > 0 && (
                <label>
                  Or duplicate an existing résumé
                  <select
                    value={["blank", "jake"].includes(kind) ? "" : kind}
                    onChange={(e) => choose(e.target.value || "blank")}
                  >
                    <option value="">Choose a résumé…</option>
                    {active.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {error && (
            <p className="bad" role="alert">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}
