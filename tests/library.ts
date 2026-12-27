import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { templates } from "../src/templates.ts";
import { generate } from "../src/latex.ts";
import { parse } from "../src/parser.ts";
import { type Library, library } from "../src/model.ts";

const temp = mkdtempSync(join(tmpdir(), "studio-library-"));
const url = "http://127.0.0.1:4194";
const packaged = process.argv.includes("--mac");
const resources = resolve("Resume Studio.app/Contents/Resources");
const start = () =>
  spawn(
    packaged ? join(resources, "../MacOS/node") : process.execPath,
    packaged
      ? [join(resources, "backend/service.mjs")]
      : ["--import", "tsx", "server.ts"],
    {
      env: {
        ...process.env,
        PORT: "4194",
        STUDIO_DATA: temp,
        ...(packaged
          ? { TECTONIC_CACHE_DIR: join(temp, "cold"), PATH: "/usr/bin:/bin" }
          : {}),
        STUDIO_DIST: packaged ? join(resources, "dist") : "dist",
      },
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
const sample = parse(
  readFileSync("examples/portfolio.tex", "utf8"),
  "Original",
).doc;
const original = { version: 1, revision: 3, active: sample.id, docs: [sample] };
const bytes = JSON.stringify(original, null, 2);
writeFileSync(join(temp, "studio.json"), bytes, { mode: 0o600 });
let token = "";
let server = start();
async function stop() {
  if (server.exitCode !== null) return;
  const done = once(server, "exit");
  server.kill();
  await done;
}
async function ready() {
  await Promise.race([
    once(server.stdout, "data").then(([line]) => {
      if (packaged) token = line.toString().trim();
    }),
    once(server, "exit").then(() => {
      throw Error("Could not start test server");
    }),
  ]);
}
async function state(): Promise<Library> {
  return library.parse(
    await (
      await fetch(url + "/api/library", {
        headers: token ? { cookie: "studio=" + token } : {},
      })
    ).json(),
  );
}
try {
  await ready();
  const migrated = await state();
  assert.equal(migrated.revision, original.revision);
  assert.equal(migrated.active, original.active);
  assert.deepEqual(migrated.docs, original.docs);
  assert.deepEqual(migrated.docs.map(generate), original.docs.map(generate));
  assert.equal(
    readFileSync(
      join(
        temp,
        readdirSync(temp).find((f) => f.includes("before-migration"))!,
      ),
      "utf8",
    ),
    bytes,
  );
  console.log(
    "Exact migration, backup, IDs, fields, formatting, layouts and generated LaTeX passed",
  );
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage({ viewport: { width: 1240, height: 850 } });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(8000);
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  const click = async (name: string) => btn(name).click();
  const menu = async (name: string) =>
    p.locator(".menu").getByRole("button", { name, exact: true }).click();
  const action = async (doc: string, name: string) => {
    await click("Actions for " + doc);
    await menu(name);
  };
  const form = async (name: string) => {
    await p.locator("dialog input").fill(name);
    await p.locator("dialog .primary").click();
    await p.locator("dialog").waitFor({ state: "detached" });
  };
  const compiled = async () => {
    await p.getByText("Compiled", { exact: true }).waitFor();
    await p.getByText("Saved", { exact: true }).waitFor();
  };
  const settled = async () => p.waitForFunction(() => !localStorage.pending);
  const download = async (name: string) => {
    const file = p.waitForEvent("download");
    await menu(name);
    return readFileSync(await (await file).path());
  };
  const accept = () => p.once("dialog", (d) => d.accept());
  async function thumbnails() {
    await p.waitForFunction(
      () =>
        document.images.length > 0 &&
        [...document.images].every((i) => i.naturalHeight === 800),
    );
  }
  try {
    mkdirSync("tmp", { recursive: true });
    if (packaged)
      await p
        .context()
        .addCookies([{ url, name: "studio", value: token, httpOnly: true }]);
    await p.goto(url);
    await thumbnails();
    const invalid = structuredClone(migrated);
    delete invalid.metadata[invalid.docs[0].id];
    const response = await p.request.post(url + "/api/restore", {
      data: invalid,
    });
    assert.equal(response.status(), 400);
    assert.deepEqual(await state(), migrated);
    await click("New folder");
    await form("Research");
    await click("New Résumé");
    await form("Library test");
    await compiled();
    assert.equal(await p.getByLabel("Full name").inputValue(), "");
    let release!: () => void;
    const hold = new Promise<void>((done) => (release = done));
    await p.route(
      "**/api/library",
      async (route) => {
        const response = await route.fetch();
        await hold;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await p.getByLabel("Full name").fill("First save");
    await p.getByLabel("Full name").fill("Pending autosave");
    await click("Library");
    assert(
      await p.locator(".editor").isVisible(),
      "Home must wait for the outstanding save",
    );
    release();
    await btn("Open Library test").waitFor();
    assert.equal((await state()).docs.at(-1)?.name.text, "Pending autosave");
    await action("Library test", "Rename");
    await form("Application");
    await action("Application", "Duplicate");
    await form("Another copy");
    await compiled();
    assert(
      (await p.locator(".stack").innerText()).includes("Pending autosave"),
    );
    await click("Rename résumé");
    await p.getByLabel("Document name").fill("Toolbar rename");
    await p.getByLabel("Document name").press("Enter");
    await compiled();
    await click("Library");
    await action("Application", "Edit tags");
    await form("Internship, Remote");
    await action("Application", "Add to favourites");
    await click("Favourites");
    await btn("Open Application").waitFor();
    await click("All Documents");
    await p
      .getByRole("article")
      .filter({ has: btn("Open Application") })
      .dragTo(btn("Research"));
    await click("Research");
    await btn("Open Application").waitFor();
    await action("folder Research", "Rename folder");
    await form("Engineering");
    await click("All Documents");
    await action("Toolbar rename", "Move to folder");
    await p.locator("dialog select").selectOption({ label: "Engineering" });
    await p.locator("dialog .primary").click();
    await click("Engineering");
    assert.equal(await p.locator("article").count(), 2);
    await p.getByLabel("Search résumés").fill("internship");
    assert.equal(await p.locator("article").count(), 1);
    await click("Clear search");
    await click("List view");
    await click("Sort by");
    await menu("Name");
    assert.equal(
      await p.locator(".doc-info b").first().innerText(),
      "Application",
    );
    await click("Sort descending");
    assert.equal(
      await p.locator(".doc-info b").first().innerText(),
      "Toolbar rename",
    );
    await click("Sort by");
    await menu("Date created");
    await click("Library settings");
    await menu("Dark theme");
    await thumbnails();
    await p.screenshot({ path: "tmp/library-list.png" });
    await action("Application", "Archive");
    await click("Archive");
    await action("Application", "Unarchive");
    await click("All Documents");
    await action("Application", "Move to Trash");
    await click("Trash");
    await action("Application", "Restore");
    await click("Recents");
    await btn("Open Application").waitFor();
    await click("All Documents");
    await click("New Résumé");
    await p.locator(".gallery-grid img").nth(5).waitFor();
    assert.equal(await p.locator(".gallery-grid img").count(), 6);
    await click("Software Engineer — MIT");
    await p.screenshot({ path: "tmp/gallery.png" });
    await click("Full-size preview");
    await p.locator(".gallery-full img").waitFor();
    await click("All templates");
    await form("MIT sample");
    await compiled();
    assert.match(await p.locator(".stack").innerText(), /Iris Vale/i);
    await click("Library");
    for (const [label, extension] of [
      ["Export PDF", "pdf"],
      ["Export LaTeX", "tex"],
      ["Export JSON", "json"],
    ]) {
      await click("Actions for MIT sample");
      const buffer = await download(label);
      if (extension === "pdf") {
        assert.equal(buffer.subarray(0, 4).toString(), "%PDF");
        continue;
      }
      const chooser = p.waitForEvent("filechooser");
      await click("Import Résumé");
      await (
        await chooser
      ).setFiles({ name: "copy." + extension, mimeType: "text/plain", buffer });
      await form("Imported " + extension);
      await compiled();
      assert.match(await p.locator(".stack").innerText(), /Iris Vale/i);
      await click("Library");
    }
    for (const t of templates.slice(2)) {
      await click("New Résumé");
      await click(t.title + " — " + t.school);
      await click("Full-size preview");
      await p.locator(".gallery-full img").waitFor();
      await form(t.title);
      await compiled();
      if (!(await p.getByLabel("Full name").isVisible()))
        await p.locator(".personal .headingButton").click();
      assert.equal(
        await p.getByLabel("Full name").inputValue(),
        t.make().name.text,
      );
      await p.getByLabel("Full name").fill("Sample Edit");
      await p.waitForFunction(() =>
        /sampleedit/i.test(
          document.querySelector(".stack")!.textContent!.replace(/\s/g, ""),
        ),
      );
      await compiled();
      await click("Library");
    }
    await click("Grid view");
    await thumbnails();
    await p.screenshot({ path: "tmp/library-dark.png" });
    await settled();
    await click("Library settings");
    const backup = await download("Back up library");
    const snapshot = await state();
    assert.deepEqual(JSON.parse(backup.toString()).metadata, snapshot.metadata);
    await click("Actions for folder Engineering");
    accept();
    await menu("Delete folder");
    // Folder deletion is confirmed through the native dialog.
    await settled();
    assert.equal((await state()).folders.length, 0);
    for (const doc of snapshot.docs) await action(doc.title, "Move to Trash");
    await p.getByText("Your library is empty").waitFor();
    await click("Trash");
    for (const doc of snapshot.docs) {
      await click("Actions for " + doc.title);
      accept();
      await menu("Delete permanently");
    }
    await settled();
    assert.equal((await state()).docs.length, 0);
    await click("Library settings");
    const chooser = p.waitForEvent("filechooser");
    await menu("Restore library");
    accept();
    await (
      await chooser
    ).setFiles({
      name: "library.json",
      mimeType: "application/json",
      buffer: backup,
    });
    await btn("Open Application").waitFor();
    await thumbnails();
    const restored = await state();
    for (const key of ["metadata", "folders", "docs", "active"] as const)
      assert.deepEqual(restored[key], snapshot[key]);
    assert(readdirSync(temp).some((n) => n.includes("before-restore")));
    const cached = join(
      temp,
      "thumbnails",
      readdirSync(join(temp, "thumbnails"))[0],
    );
    const mtime = statSync(cached).mtimeMs;
    await stop();
    server = start();
    await ready();
    if (packaged)
      await p
        .context()
        .addCookies([{ url, name: "studio", value: token, httpOnly: true }]);
    await p.reload();
    await thumbnails();
    assert.equal(statSync(cached).mtimeMs, mtime);
    assert.deepEqual(await state(), restored);
    assert(await p.locator("body.dark").count());
    await click("Engineering");
    await btn("Open Application").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Library creation, editing, folders, drag, tags, search, sorting, exports, imports, Trash, backup, restore and restart passed",
    );
  } catch (e) {
    await p.screenshot({ path: "tmp/library-error.png" });
    throw e;
  } finally {
    await browser.close();
  }
} finally {
  await stop();
  rmSync(temp, { recursive: true, force: true });
}
