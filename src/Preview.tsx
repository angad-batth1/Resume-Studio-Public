import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scaling,
  LoaderCircle,
  AlertTriangle,
  File,
  MoveHorizontal,
} from "lucide-react";
import { getDocument, GlobalWorkerOptions, TextLayer } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { ordered, type Doc } from "./model";
import { api } from "./api";
import { Menu } from "./ui";
GlobalWorkerOptions.workerSrc = worker;
const norm = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
async function render(pdf: Blob, doc: Doc, signal: AbortSignal) {
  const task = getDocument({
    data: await pdf.arrayBuffer(),
    isEvalSupported: false,
  });
  const pages: HTMLElement[] = [],
    spans: HTMLElement[] = [];
  try {
    const source = await task.promise;
    for (let i = 1; i <= source.numPages; i++) {
      signal.throwIfAborted();
      const page = await source.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const paper = document.createElement("div"),
        canvas = document.createElement("canvas"),
        container = document.createElement("div");
      paper.className = "paper";
      container.className = "textLayer";
      canvas.width = viewport.width * 3;
      canvas.height = viewport.height * 3;
      paper.append(canvas, container);
      await page.render({ canvas, viewport: page.getViewport({ scale: 3 }) })
        .promise;
      const layer = new TextLayer({
        container,
        viewport,
        textContentSource: await page.getTextContent(),
      });
      await layer.render();
      spans.push(...layer.textDivs);
      pages.push(paper);
    }
    // Match whole fields in reading order, including wrapped lines and ligatures.
    const parts = spans.map((el) => norm(el.textContent ?? ""));
    const full = parts.join("");
    let offset = 0;
    const ids: string[] = [];
    for (const f of ordered(doc)) {
      const text = norm(f.text);
      if (!text) continue;
      const pos = full.indexOf(text, offset);
      if (pos < 0) continue;
      offset = pos + text.length;
      for (let j = pos; j < offset; j++) ids[j] = f.id;
    }
    offset = 0;
    spans.forEach((span, i) => {
      const length = parts[i].length;
      const id = ids[offset];
      if (length && id && ids[offset + length - 1] === id)
        span.dataset.field = id;
      offset += length;
    });
    return pages;
  } finally {
    await task.destroy();
  }
}
type Props = {
  doc: Doc;
  focus: (id: string, x: number, y: number) => void;
  full: boolean;
  toggle: () => void;
  ready: (value?: Blob) => void;
};
export function Preview({ doc, focus, full, toggle, ready }: Props) {
  const frame = useRef<HTMLDivElement>(null),
    stack = useRef<HTMLDivElement>(null);
  const [count, pages] = useState(0),
    [status, set] = useState("Compiling"),
    [wide, warn] = useState(false);
  const [mode, zoom] = useState<number | "page" | "width">("width"),
    [scale, fit] = useState(1),
    [retry, again] = useState(0);
  useEffect(() => {
    const page = () => zoom("page"),
      width = () => zoom("width");
    window.addEventListener("fit-page", page);
    window.addEventListener("fit-width", width);
    return () => {
      window.removeEventListener("fit-page", page);
      window.removeEventListener("fit-width", width);
    };
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(([item]) => {
      const { width, height } = item.contentRect;
      fit(
        typeof mode === "number"
          ? mode
          : Math.min(
              (width - 64) / 612,
              mode === "page" ? (height - 44) / 792 : Infinity,
            ),
      );
    });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [mode]);
  useEffect(() => {
    const controller = new AbortController(),
      signal = controller.signal;
    ready(undefined);
    set("Compiling");
    const timer = setTimeout(
      async () => {
        try {
          const response = await api("pdf", doc, signal);
          const pdf = await response.blob();
          const result = await render(pdf, doc, signal);
          if (signal.aborted) return;
          const viewport = frame.current!;
          const { scrollTop, scrollLeft } = viewport;
          stack.current!.replaceChildren(...result);
          viewport.scrollTo(scrollLeft, scrollTop);
          pages(result.length);
          ready(pdf);
          set("Compiled");
          warn(response.headers.get("X-Overflow") === "true");
        } catch (e: any) {
          if (!signal.aborted) set(e.message);
        }
      },
      stack.current?.childElementCount ? 500 : 50,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [doc, retry]);
  const failed = !["Compiling", "Compiled"].includes(status);
  return (
    <section className="preview">
      <div className="bar">
        <span role="status" className={"status " + (failed ? "bad" : "")}>
          {failed ? (
            <AlertTriangle />
          ) : status === "Compiled" ? (
            <CheckCircle2 />
          ) : (
            <LoaderCircle className="spin" />
          )}
          {failed ? "Failed" : status}
        </span>
        <div className="zoom">
          <button
            title="Zoom out"
            onClick={() => zoom(Math.max(0.4, scale - 0.1))}
          >
            <Minus />
          </button>
          <Menu
            label="Zoom"
            face={
              <>
                {Math.round(scale * 100)}% <ChevronDown />
              </>
            }
          >
            <button onClick={() => zoom("width")}>
              <MoveHorizontal />
              Fit to width
            </button>
            <button onClick={() => zoom("page")}>
              <File />
              Fit to page
            </button>
            {[0.75, 1, 1.25, 1.5, 2].map((x) => (
              <button key={x} onClick={() => zoom(x)}>
                {x * 100}%
              </button>
            ))}
          </Menu>
          <button
            title="Zoom in"
            onClick={() => zoom(Math.min(3, scale + 0.1))}
          >
            <Plus />
          </button>
        </div>
        <div className="flex">
          <span className={count > 1 ? "bad" : ""}>
            {count || "–"} page{count > 1 ? "s" : ""}
          </span>
          <i />
          <button
            title={mode === "page" ? "Fit to width" : "Fit to page"}
            onClick={() => zoom(mode === "page" ? "width" : "page")}
          >
            <Scaling />
          </button>
          <button
            title={full ? "Exit full screen" : "Full screen"}
            onClick={toggle}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      {failed ? (
        <div className="warning" role="alert">
          {status}
          <button onClick={() => again(retry + 1)}>Retry</button>
        </div>
      ) : (
        (count > 1 || wide) && (
          <div className="warning">
            <AlertTriangle />
            {count > 1 ? "Résumé exceeds one page. " : ""}
            {wide ? "Text may extend past the margin." : ""}
          </div>
        )
      )}
      <div className="frame" ref={frame}>
        {!count && !failed && <p className="loading">Preparing PDF…</p>}
        <div
          className="stack"
          ref={stack}
          style={{ zoom: scale }}
          onClick={(e) => {
            const id = (e.target as HTMLElement).dataset.field;
            if (id && !getSelection()?.toString())
              focus(id, e.clientX, e.clientY);
          }}
        />
      </div>
    </section>
  );
}
