import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  readFileSync,
  statSync,
  readdirSync,
  rmSync,
  existsSync,
  mkdirSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { z } from "zod";
import { parse } from "./src/parser.ts";
import { generate } from "./src/latex.ts";
import {
  blankJake,
  newMetadata,
  library,
  readLibrary,
  resume,
  type Library,
  type Doc,
} from "./src/model.ts";

export const port = Number(process.env.PORT || 4187);
const dir = resolve(process.env.STUDIO_DATA || "data");
const file = join(dir, "studio.json");
// Identify the library without sending its filesystem path or any résumé data.
export const studioId = createHash("sha256").update(file).digest("hex");
const dist = process.env.STUDIO_DIST || "dist";
function reference(filename: string, title: string) {
  return parse(readFileSync("examples/" + filename + ".tex", "utf8"), title)
    .doc;
}
function starter() {
  return blankJake("Untitled résumé");
}
function store(state: Library) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file + ".new", JSON.stringify(state, null, 2), {
    mode: 0o600,
    flush: true,
  });
  renameSync(file + ".new", file);
}
function snapshot(reason: string) {
  writeFileSync(
    join(dir, `studio-before-${reason}-${Date.now()}.json`),
    readFileSync(file),
    {
      mode: 0o600,
      flag: "wx",
      flush: true,
    },
  );
}
function load(): Library {
  if (existsSync(file)) {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const stat = statSync(file);
    const modified = Math.floor(stat.mtimeMs);
    const state = readLibrary(
      raw,
      Math.floor(Math.min(stat.birthtimeMs || modified, modified)),
      modified,
    );
    if (raw.version === 1) {
      snapshot("migration");
      store(state);
    }
    return state;
  }
  if (process.env.STUDIO_REQUIRE_LIBRARY === "1")
    throw Error("The installed library is missing.");
  const docs = process.env.STUDIO_FIRST_RUN === "1" ? [starter()] : [
    ["portfolio", "Master Résumé"],
    ["projects", "Projects Draft"],
  ]
    .filter(([n]) => existsSync("examples/" + n + ".tex"))
    .map(([n, t]) => reference(n, t));
  const state: Library = {
    version: 2,
    revision: 0,
    active: docs[0]?.id ?? null,
    docs,
    folders: [],
    metadata: Object.fromEntries(docs.map((d) => [d.id, newMetadata()])),
  };
  store(state);
  return state;
}
// Hand off each slot directly to the oldest connected caller. Reserve it
// before creating the temporary directory so simultaneous calls stay bounded.
let available = 4;
const waiting = new Set<() => void>();
async function reserve(signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (available > 0) {
    available--;
    return;
  }
  if (waiting.size >= 64) throw Error("Compile queue full. Please retry.");
  await new Promise<void>((resolve, reject) => {
    function start() {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }
    function cancel() {
      waiting.delete(start);
      reject(signal?.reason);
    }
    waiting.add(start);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

export async function compile(tex: string, signal?: AbortSignal) {
  await reserve(signal);
  try {
    signal?.throwIfAborted();
    return await runCompiler(tex, signal);
  } finally {
    const next = waiting.values().next().value;
    if (next) {
      waiting.delete(next);
      next();
    } else available++;
  }
}

async function runCompiler(tex: string, signal?: AbortSignal) {
  const cwd = await mkdtemp(join(tmpdir(), "studio-"));
  try {
    await writeFile(join(cwd, "resume.tex"), tex);
    if (process.env.STUDIO_ENGINE_HASH) {
      const binary = await readFile(process.env.STUDIO_TECTONIC!);
      if (createHash("sha256").update(binary).digest("hex") !== process.env.STUDIO_ENGINE_HASH)
        throw Error("PDF tools changed. Reopen Resume Studio to repair them.");
    }
    const result = await promisify(execFile)(
      process.env.STUDIO_TECTONIC || "tectonic",
      [
        "--untrusted",
        "--only-cached",
        ...(process.env.STUDIO_TEX_BUNDLE
          ? ["--bundle", process.env.STUDIO_TEX_BUNDLE]
          : []),
        "--color",
        "never",
        "resume.tex",
      ],
      { cwd, timeout: 15000, killSignal: "SIGKILL", signal },
    );
    const missing = (result.stderr + result.stdout).match(
      /could not represent character "(.+?)"/,
    );
    if (missing)
      throw Error(
        "The template font cannot display " +
          missing[1] +
          ". Replace this character to export.",
      );
    const overflow = /Overfull \\[hv]box/i.test(result.stderr + result.stdout);
    return { pdf: await readFile(join(cwd, "resume.pdf")), overflow };
  } catch (e: any) {
    if (e.message.startsWith("The template font")) throw e;
    if (e.code === "ENOENT")
      throw Error("Tectonic not found. Follow the compiler setup in README.");
    if (e.killed)
      throw Error("Compilation exceeded 15 seconds. Check the last edit.");
    throw Error(
      "LaTeX failed. " +
        (
          e.stderr?.split("\n").find((l: string) => l.includes("error:")) ??
          e.message
        ).slice(0, 350),
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
const cache = join(dir, "thumbnails");
const rendering = new Map<string, Promise<Buffer>>();
function thumbnailKey(doc: Doc) {
  return (
    doc.id +
    "-" +
    createHash("sha256").update(generate(doc)).digest("hex") +
    ".png"
  );
}
function pruneThumbnails(ids: string[]) {
  if (!ids.length || !existsSync(cache)) return;
  for (const name of readdirSync(cache))
    if (ids.some((id) => name.startsWith(id + "-")) && name.endsWith(".png"))
      rmSync(join(cache, name), { force: true });
}
async function thumbnail(
  doc: Doc,
  current: () => Doc | undefined,
  signal: AbortSignal,
) {
  const name = thumbnailKey(doc);
  const path = join(cache, name);
  if (existsSync(path)) return readFileSync(path);
  const pending = rendering.get(name);
  if (pending) return pending;
  async function render() {
    const { pdf } = await compile(generate(doc), signal);
    const cwd = await mkdtemp(join(tmpdir(), "studio-thumb-"));
    try {
      await writeFile(join(cwd, "page.pdf"), pdf);
      await promisify(execFile)(
        "/usr/bin/sips",
        ["-s", "format", "png", "-Z", "800", "page.pdf", "--out", "page.png"],
        { cwd, timeout: 8000, signal },
      );
      const png = await readFile(join(cwd, "page.png"));
      const latest = current();
      if (latest && thumbnailKey(latest) === name) {
        mkdirSync(cache, { recursive: true, mode: 0o700 });
        pruneThumbnails([doc.id]);
        writeFileSync(path + ".new", png, { mode: 0o600 });
        renameSync(path + ".new", path);
      }
      return png;
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
  const job = render().finally(() => rendering.delete(name));
  rendering.set(name, job);
  return job;
}

export function createStudioServer(session?: string) {
  const lifetime = new AbortController();
  let state: Library;
  const server = createServer(async (req, res) => {
    const url = req.url ?? "";
    function reply(value: unknown, status = 200) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'",
    );
    if (
      !["localhost", "127.0.0.1"].some(
        (h) => req.headers.host === h + ":" + port,
      ) ||
      (req.headers.origin &&
        req.headers.origin !== "http://" + req.headers.host)
    )
      return reply("Local requests only", 403);
    // Only the launching web view receives the first-request credential.
    // Never put it in URLs, process arguments, page HTML or logs.
    if (session) {
      const cookie = "studio=" + session;
      if (
        req.method === "GET" &&
        url === "/" &&
        req.headers["x-studio-launch"] === session
      ) {
        res.setHeader(
          "Set-Cookie",
          cookie + "; Path=/; HttpOnly; SameSite=Strict",
        );
      } else if (!req.headers.cookie?.split(/;\s*/).includes(cookie)) {
        return reply("Resume Studio session required", 403);
      }
    }
    try {
      if (req.method === "GET") {
        if (url === "/api/health")
          return reply({ studioId, version: state.version });
        if (url === "/api/library") return reply(state);
        const thumb = url.match(/^\/api\/thumbnail\/([a-f0-9-]+)(?:\?.*)?$/i);
        if (thumb) {
          const current = () => state.docs.find((d) => d.id === thumb[1]);
          const doc = current();
          if (!doc) return reply("Document not found", 404);
          const image = await thumbnail(doc, current, lifetime.signal);
          res.writeHead(200, { "Content-Type": "image/png" });
          return res.end(image);
        }
        if (url === "/api/starter") return reply(starter());
        const path = url === "/" ? "/index.html" : url;
        if (!/^\/(index\.html|assets\/[\w.-]+\.(js|mjs|css|woff2))$/.test(path))
          return reply("Not found", 404);
        const content = await readFile(dist + path);
        res.setHeader(
          "Content-Type",
          path.endsWith("html")
            ? "text/html"
            : path.endsWith("css")
              ? "text/css"
              : path.endsWith("woff2")
                ? "font/woff2"
                : "text/javascript",
        );
        return res.end(content);
      }
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        return reply("JSON required", 415);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 8000000)
          return reply("Library exceeds 8 MB. Export a backup.", 413);
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString());
      if (url === "/api/reveal") {
        await promisify(execFile)("/usr/bin/open", [dir]);
        return reply(true);
      }
      if (url === "/api/library" || url === "/api/restore") {
        const next = library.parse(data);
        if (next.revision !== state.revision)
          return reply(
            "Another window saved changes. Export JSON before reloading.",
            409,
          );
        if (url === "/api/restore") snapshot("restore");
        const keep = new Set(next.docs.map((d) => d.id));
        pruneThumbnails(
          state.docs.filter((d) => !keep.has(d.id)).map((d) => d.id),
        );
        next.revision++;
        store(next);
        state = next;
        return reply(next.revision);
      }
      if (url === "/api/import")
        return reply(
          parse(
            z.string().max(250000).parse(data.text),
            z.string().parse(data.title),
          ),
        );
      const tex = generate(resume.parse(data));
      if (url === "/api/tex") return reply(tex);
      if (url === "/api/pdf") {
        const controller = new AbortController();
        res.on("close", () => controller.abort());
        const { pdf, overflow } = await compile(
          tex,
          AbortSignal.any([controller.signal, lifetime.signal]),
        );
        res.writeHead(200, {
          "Content-Type": "application/pdf",
          "X-Overflow": String(overflow),
        });
        return res.end(pdf);
      }
      reply("Not found", 404);
    } catch (e: any) {
      reply(
        e instanceof z.ZodError
          ? "Invalid data at " +
              e.issues[0].path.join(".") +
              ": " +
              e.issues[0].message
          : e.message,
        400,
      );
    }
  });
  // Claim the port before reading or seeding a library, even on concurrent starts.
  server.once("listening", () => {
    state = load();
  });
  return Object.assign(server, { cancelRenders: () => lifetime.abort() });
}

if (process.argv[1] === resolve("server.ts")) {
  createStudioServer().listen(port, "127.0.0.1", () =>
    console.log("Resume Studio • http://127.0.0.1:" + port),
  );
}
