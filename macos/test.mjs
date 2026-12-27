// Run after packaging. Keep the production library and browser profile untouched.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

test("packaged server lifecycle", { timeout: 20000 }, async (t) => {
  const resources = resolve("Resume Studio.app/Contents/Resources");
  const project = mkdtempSync(join(tmpdir(), "Studio Test "));
  const data = join(project, "data");
  const children = new Set();
  const other = createServer((req, res) => res.end("Another app"));
  t.after(() => {
    for (const child of children) child.kill();
    other.close();
    rmSync(project, { recursive: true, force: true });
  });
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  const port = other.address().port;
  const url = `http://127.0.0.1:${port}`;
  function launch(folder = data) {
    const child = spawn(
      join(resources, "../MacOS/node"),
      [join(resources, "backend/service.mjs")],
      {
        cwd: resources,
        env: {
          PATH: "/usr/bin:/bin",
          HOME: project,
          STUDIO_TECTONIC: process.env.STUDIO_TECTONIC,
          STUDIO_TEX_BUNDLE: process.env.STUDIO_TEX_BUNDLE,
          TECTONIC_CACHE_DIR: join(project, "cold"),
          PORT: String(port),
          STUDIO_DATA: folder,
          STUDIO_DIST: join(resources, "dist"),
        },
        stdio: ["pipe", "pipe", "inherit"],
      },
    );
    children.add(child);
    child.once("exit", () => children.delete(child));
    return child;
  }
  let cookie;
  async function start() {
    const child = launch();
    const result = await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit"),
    ]);
    const token = result[0]?.toString().trim();
    assert.match(token, /^[a-f0-9]{64}$/);
    const initial = await fetch(url, { headers: { "X-Studio-Launch": token } });
    assert.equal(initial.status, 200);
    const set = initial.headers.get("set-cookie");
    assert.match(set, /HttpOnly; SameSite=Strict/);
    cookie = set.split(";")[0];
    await initial.arrayBuffer();
    return child;
  }
  // A busy port must never trigger a first-run seed or open the other site.
  assert.deepEqual(await once(launch(), "exit"), [11, null]);
  assert(!existsSync(data));
  await new Promise((done) => other.close(done));
  const owner = await start();
  for (const path of [
    "/",
    "/api/health",
    "/api/library",
    "/api/starter",
    "/api/thumbnail/0000",
  ]) {
    assert.equal((await fetch(url + path)).status, 403);
  }
  assert.equal(
    (await fetch(url + "/api/library", { method: "POST", body: "{}" })).status,
    403,
  );
  assert.equal(
    (
      await fetch(url + "/api/library", {
        headers: { cookie, origin: "http://localhost:8000" },
      })
    ).status,
    403,
  );
  assert.equal(
    await (await fetch(url, { headers: { cookie } })).text(),
    readFileSync(join(resources, "dist/index.html"), "utf8"),
  );
  assert.deepEqual(await once(launch(), "exit"), [11, null]);
  const unrelated = join(project, "other");
  assert.deepEqual(await once(launch(unrelated), "exit"), [11, null]);
  assert(!existsSync(unrelated));

  const starter = await (
    await fetch(url + "/api/starter", { headers: { cookie } })
  ).json();
  assert.equal(starter.name.text, "");
  // Start a real save, then drop the launcher's end of the pipe mid-request.
  const library = await (
    await fetch(url + "/api/library", { headers: { cookie } })
  ).json();
  const { blank, newMetadata } = await import("../src/model.ts");
  const doc = blank("Shutdown test");
  library.docs.push(doc);
  library.metadata[doc.id] = newMetadata();
  const save = request(url + "/api/library", {
    method: "POST",
    agent: false,
    headers: { cookie, "Content-Type": "application/json" },
  });
  const response = once(save, "response");
  const socket = once(save, "socket");
  save.write("{");
  await once((await socket)[0], "connect");
  await delay(100);
  const stopped = once(owner, "exit");
  owner.stdin.end();
  await delay(100);
  save.end(JSON.stringify(library).slice(1));
  const [res] = await response;
  res.resume();
  assert.equal(res.statusCode, 200);
  assert.deepEqual(await stopped, [0, null]);

  const stale = cookie;
  const restarted = await start();
  assert.notEqual(stale, cookie);
  assert.equal(
    (await fetch(url + "/api/library", { headers: { cookie: stale } })).status,
    403,
  );
  const disk = await (
    await fetch(url + "/api/library", { headers: { cookie } })
  ).json();
  assert.equal(disk.revision, library.revision + 1);
  assert.equal(disk.docs[0].title, "Shutdown test");
  const pdf = await fetch(url + "/api/pdf", {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify(disk.docs[0]),
  });
  assert.equal(pdf.status, 200);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    "%PDF",
  );
  restarted.kill("SIGTERM");
  assert.deepEqual(await once(restarted, "exit"), [0, null]);
});

test("installation verifies a complete copy and never reseeds on update", async (t) => {
  const { prepareLibrary } = await import("./migrate.mjs");
  const { mkdirSync, writeFileSync, renameSync, symlinkSync } =
    await import("node:fs");
  const root = mkdtempSync(join(tmpdir(), "Studio installer "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, "legacy"),
    support = join(root, "support"),
    stage = join(root, "backup");
  for (const path of [source, support, stage, join(source, "thumbnails")])
    mkdirSync(path);
  const original = join(source, "studio.json");
  const live = join(support, "data/studio.json");
  const sample = {
    version: 2,
    docs: [],
    active: null,
    folders: [],
    metadata: {},
    revision: 7,
  };
  writeFileSync(original, "{");
  assert.throws(() => prepareLibrary(source, support, stage, false));
  assert(!existsSync(live));
  writeFileSync(original, JSON.stringify(sample));
  const link = join(source, "link");
  symlinkSync(original, link);
  assert.throws(
    () => prepareLibrary(source, support, stage, false),
    /Unexpected link/,
  );
  renameSync(link, join(root, "link"));
  for (const name of [
    "thumbnails/sample.png",
    "studio-before-restore-12.json",
    "settings.json",
  ])
    writeFileSync(join(source, name), "preserve");
  prepareLibrary(source, support, stage, false);
  for (const name of [
    "studio.json",
    "thumbnails/sample.png",
    "studio-before-restore-12.json",
    "settings.json",
  ])
    for (const base of [support, stage])
      assert.deepEqual(
        readFileSync(join(base, "data", name)),
        readFileSync(join(source, name)),
      );
  const edited = JSON.stringify({ ...sample, revision: 8 });
  writeFileSync(live, edited);
  prepareLibrary(source, support, stage, true);
  assert.equal(readFileSync(live, "utf8"), edited);
  assert.deepEqual(
    readFileSync(join(stage, "data/studio.json")),
    readFileSync(original),
  );
  renameSync(live, join(root, "edited.json"));
  assert.throws(() => prepareLibrary(source, support, stage, true));
  renameSync(join(support, "data"), join(root, "saved"));
  assert.throws(() => prepareLibrary(source, support, stage, false), /missing/);
  assert(!existsSync(live));
});
