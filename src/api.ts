import { desktop, nativeFile } from "./desktop";
import {
  library,
  readLibrary,
  resume,
  clone,
  type Doc,
  type Library,
} from "./model";
export async function api(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (!response.ok) throw Error(await response.json());
  return response;
}
export function download(data: Blob, name: string) {
  if (desktop) return nativeFile(data, name);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// Only one write in flight. Persist the latest draft before yielding to the browser.
export class Saver {
  pending?: Library;
  writing?: Promise<boolean>;
  writeId?: string;
  revision: number;
  constructor(
    revision: number,
    public status: (message: string) => void,
  ) {
    this.revision = revision;
  }
  queue(state: Library) {
    this.pending = state;
    if (this.writing) this.cache();
    this.status("Saving…");
    void this.flush();
  }
  cache() {
    try {
      localStorage.setItem(
        "pending",
        JSON.stringify({
          ...this.pending,
          writeId: this.writeId,
          revision: this.revision,
        }),
      );
    } catch {}
  }
  flush(): Promise<boolean> {
    if (this.writing) return this.writing;
    if (!this.pending) return Promise.resolve(true);
    this.writing = this.drain();
    return this.writing;
  }
  async restore(lib: Library) {
    if (!(await this.flush())) return false;
    this.revision = await (
      await api("restore", {
        ...lib,
        revision: this.revision,
        writeId: crypto.randomUUID(),
      })
    ).json();
    return true;
  }
  private async drain() {
    try {
      while (this.pending) {
        const current: Library = this.pending;
        // A reload can land after the disk commit but before its response.
        // Tag queued edits with that commit so recovery can distinguish it from another window.
        this.writeId = crypto.randomUUID();
        this.cache();
        this.revision = await (
          await api("library", {
            ...current,
            writeId: this.writeId,
            revision: this.revision,
          })
        ).json();
        if (current === this.pending) this.pending = undefined;
      }
      localStorage.removeItem("pending");
      this.status("Saved");
      return true;
    } catch (e: any) {
      this.status("Save failed • " + e.message);
      return false;
    } finally {
      this.writing = undefined;
    }
  }
}
export async function initial() {
  const disk = library.parse(await (await api("library")).json());
  const cached = localStorage.getItem("pending");
  if (!cached) return disk;
  const raw = JSON.parse(cached);
  const draft = readLibrary(raw);
  if (raw.version === 1) {
    for (const doc of draft.docs) {
      const meta = disk.metadata[doc.id];
      if (meta) draft.metadata[doc.id] = meta;
    }
  }
  if (
    JSON.stringify({ ...draft, revision: disk.revision }) ===
    JSON.stringify(disk)
  ) {
    localStorage.removeItem("pending");
    return disk;
  }
  if (
    draft.revision === disk.revision ||
    (draft.writeId &&
      draft.writeId === disk.writeId &&
      draft.revision + 1 === disk.revision) ||
    (draft.revision !== disk.revision &&
      confirm(
        "A local draft may contain unsaved edits. Restore the draft over the disk version?",
      ))
  ) {
    draft.revision = await (
      await api("library", {
        ...draft,
        writeId: crypto.randomUUID(),
        revision: disk.revision,
      })
    ).json();
    localStorage.removeItem("pending");
    return draft;
  }
  localStorage.removeItem("pending");
  return disk;
}

export async function importDocument(file: File): Promise<Doc | undefined> {
  if (file.size > 8000000) throw Error("Choose a file smaller than 8 MB.");
  const text = await file.text();
  if (file.name.toLowerCase().endsWith(".json")) {
    const data = JSON.parse(text);
    if (data?.docs)
      throw Error("Use Restore library for a whole-library backup.");
    return clone(resume.parse(data));
  }
  const { doc, warnings } = await (
    await api("import", {
      text,
      title:
        file.name.replace(/\.tex$/i, "").slice(0, 120) || "Imported résumé",
    })
  ).json();
  if (
    !warnings.length ||
    confirm(warnings.join("\n") + "\nImport supported content only?")
  )
    return resume.parse(doc);
}
export async function exportDocument(doc: Doc, format: "tex" | "json" | "pdf") {
  try {
    const file = doc.title.replace(/[/\\:]/g, "-") + "." + format;
    const blob =
      format === "pdf"
        ? await (await api("pdf", doc)).blob()
        : new Blob([
            format === "tex"
              ? await (await api("tex", doc)).json()
              : JSON.stringify(doc, null, 2),
          ]);
    download(blob, file);
  } catch (e: any) {
    alert("Could not export. " + e.message);
  }
}
