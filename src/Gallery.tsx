import { useEffect, useState } from "react";
import { getDocument } from "pdfjs-dist";
import { api } from "./api";
import { blank, clone, type Doc } from "./model";
import { templates } from "./templates";

// Only built-ins enter this session cache. Never read or write library thumbnails.
const previews = new Map<string, Promise<string>>();
async function render(template: (typeof templates)[number]) {
  const response = await api("pdf", template.make());
  const task = getDocument({
    data: await response.arrayBuffer(),
    isEvalSupported: false,
  });
  try {
    const page = await (await task.promise).getPage(1);
    const canvas = document.createElement("canvas");
    const viewport = page.getViewport({ scale: 2 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    return canvas.toDataURL();
  } finally {
    await task.destroy();
  }
}
function Sheet({ template }: { template: (typeof templates)[number] }) {
  const [src, set] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const pending = previews.get(template.id) ?? render(template);
    previews.set(template.id, pending);
    pending.then(
      (url) => {
        if (active) set(url);
      },
      () => {
        previews.delete(template.id);
        if (active) set("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [template, attempt]);
  if (src === "failed")
    return (
      <button
        type="button"
        onClick={() => {
          set("");
          retry(attempt + 1);
        }}
      >
        Retry preview
      </button>
    );
  return src ? (
    <img src={src} alt={template.title + " PDF preview"} />
  ) : (
    <span>Compiling…</span>
  );
}

export function createResume(kind: string, title: string, docs: Doc[]) {
  if (kind === "empty") return blank(title);
  const template = templates.find((t) => t.id === kind);
  const doc = template
    ? template.make()
    : clone(docs.find((d) => d.id === kind)!);
  doc.title = title;
  return doc;
}
export function Gallery({
  kind,
  choose,
  docs,
}: {
  kind: string;
  choose: (id: string) => void;
  docs: Doc[];
}) {
  const [zoom, expand] = useState(false);
  const selected = templates.find((t) => t.id === kind);
  const full = zoom && selected;
  return (
    <>
      <div className="gallery-tools">
        <button
          type="button"
          onClick={() => expand(!zoom)}
          disabled={!selected}
        >
          {full ? "All templates" : "Full-size preview"}
        </button>
        <button
          type="button"
          aria-pressed={kind === "empty"}
          onClick={() => {
            expand(false);
            choose("empty");
          }}
        >
          Completely empty
        </button>
        {docs.length > 0 && (
          <select
            aria-label="Duplicate an existing résumé"
            value={selected || kind === "empty" ? "" : kind}
            onChange={(e) => {
              expand(false);
              choose(e.target.value || "blank");
            }}
          >
            <option value="">Duplicate existing…</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        )}
      </div>
      <div
        key={full ? "full" : "grid"}
        className={full ? "gallery-full" : "gallery-grid"}
        tabIndex={full ? 0 : undefined}
      >
        {full ? (
          <Sheet key={full.id} template={full} />
        ) : (
          templates.map((t) => (
            <div key={t.id} className="gallery-card">
              <div className="gallery-sheet">
                <Sheet template={t} />
              </div>
              <button
                type="button"
                aria-label={t.title + " — " + t.school}
                aria-pressed={kind === t.id}
                onClick={() => choose(t.id)}
                onDoubleClick={() => {
                  choose(t.id);
                  expand(true);
                }}
              >
                <strong>{t.title}</strong>
                <span>{t.school}</span>
              </button>
            </div>
          ))
        )}
      </div>
      <p className="gallery-note">
        All five student and graduate résumés are fictional examples. Replace
        every detail, achievement and metric with your own truthful information
        before applying.
      </p>
    </>
  );
}
