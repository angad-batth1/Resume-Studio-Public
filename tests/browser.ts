import { workflows } from "./workflows.ts";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { compile } from "../server.ts";
const temp = mkdtempSync(join(tmpdir(), "studio-test-"));
const url = "http://127.0.0.1:4193";
const packaged = process.argv.includes("--mac");
const resources = resolve("Resume Studio.app/Contents/Resources");
const args = packaged
  ? [join(resources, "backend/service.mjs")]
  : ["--import", "tsx", "server.ts"];
const startServer = () =>
  spawn(packaged ? join(resources, "../MacOS/node") : process.execPath, args, {
    env: {
      ...process.env,
      PORT: "4193",
      STUDIO_DATA: temp,
      ...(packaged
        ? { TECTONIC_CACHE_DIR: join(temp, "cold"), PATH: "/usr/bin:/bin" }
        : {}),
      STUDIO_DIST: packaged ? join(resources, "dist") : "dist",
    },
    stdio: ["pipe", "pipe", "inherit"],
  });
let token = "";
let server = startServer();
mkdirSync("tmp", { recursive: true });
try {
  await Promise.race([
    once(server.stdout, "data").then(([line]) => {
      if (packaged) token = line.toString().trim();
    }),
    once(server, "exit").then(() => {
      throw Error("Server failed");
    }),
  ]);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1360, height: 940 } });
    p.setDefaultTimeout(6000);
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const button = (name: string) =>
      p.getByRole("button", { name, exact: true });
    const compiled = () => p.getByText("Compiled", { exact: true }).waitFor();
    if (packaged)
      await p
        .context()
        .addCookies([{ url, name: "studio", value: token, httpOnly: true }]);
    await p.goto(url);
    await p.waitForFunction(
      () =>
        document.images.length === 2 &&
        [...document.images].every((i) => i.naturalHeight > 500),
    );
    await p.screenshot({ path: "tmp/library.png" });
    const master = button("Open Master Résumé");
    await master.click();
    assert.equal(await master.getAttribute("aria-pressed"), "true");
    await master.dblclick();
    await compiled();
    await p.screenshot({ path: "tmp/app.png" });
    await workflows(p);
    const bullet = p.getByLabel("Bullet 1", { exact: true }).first();
    await p
      .locator(".textLayer [data-field]")
      .filter({ hasText: "Mapped the lanterns" })
      .first()
      .click();
    await p.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "Bullet 1",
    );
    assert(await bullet.evaluate((e) => e === document.activeElement));
    // Hold the earlier response until the later PDF is already on screen.
    let release!: () => void, started!: () => void;
    const hold = new Promise<void>((r) => (release = r)),
      seen = new Promise<void>((r) => (started = r));
    await p.route("**/api/pdf", async (route) => {
      if (route.request().postData()?.includes("Obsolete result")) {
        const response = await route.fetch();
        started();
        await hold;
        await route.fulfill({ response }).catch(() => {});
      } else await route.continue();
    });
    await bullet.fill("Obsolete result");
    await Promise.race([
      seen,
      p.waitForTimeout(3500).then(() => {
        throw Error("Compile did not start");
      }),
    ]);
    await bullet.fill("Another change");
    await bullet.fill("Latest edit with 90% & C#");
    await compiled();
    release();
    await p.waitForTimeout(300);
    assert.match(await p.locator(".textLayer").innerText(), /Latest edit/);
    await button("Undo (⌘Z)").click();
    assert.notEqual(await bullet.inputValue(), "Latest edit with 90% & C#");
    await button("Redo (⇧⌘Z)").click();
    await p.getByText("Saved", { exact: true }).waitFor();
    const stopped = once(server, "exit");
    server.kill();
    await stopped;
    server = startServer();
    const [line] = await once(server.stdout, "data");
    if (packaged) token = line.toString().trim();
    if (packaged)
      await p
        .context()
        .addCookies([{ url, name: "studio", value: token, httpOnly: true }]);
    await p.reload();
    await compiled();
    assert.equal(await bullet.inputValue(), "Latest edit with 90% & C#");
    console.log("PDF navigation, race protection, autosave, history passed");
    async function file(name: string) {
      const downloading = p.waitForEvent("download");
      await button(name).click();
      return (await downloading).path();
    }
    const pdf = readFileSync(await file("Export PDF"));
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    await button("More exports").click();
    const tex = readFileSync(await file("Export LaTeX"), "utf8");
    assert(tex.includes("Latest edit"));
    await compile(tex);
    await button("More exports").click();
    const json = readFileSync(await file("Export JSON backup"));
    await p.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: json,
    });
    await p.waitForFunction(async () => {
      const state = await (await fetch("/api/library")).json();
      return (
        state.docs.filter((d: { id: string }) => !state.metadata[d.id].trashed)
          .length === 3
      );
    });
    await compiled();
    assert.equal(await bullet.inputValue(), "Latest edit with 90% & C#");
    await p.locator("input[type=file]").setInputFiles({
      name: "edited.tex",
      mimeType: "text/plain",
      buffer: Buffer.from(tex),
    });
    await p.locator(".selector").filter({ hasText: "edited" }).waitFor();
    await compiled();
    assert.equal(await bullet.inputValue(), "Latest edit with 90% & C#");
    console.log("PDF, TeX, JSON exports and reimports passed");
    await button("Add bullet").click();
    assert.equal(await p.locator("textarea").count(), 4);
    await p.locator(".bullet").last().getByTitle("More actions").click();
    await button("Delete").click();
    assert.equal(await p.locator("textarea").count(), 3);
    await p
      .locator(".entry")
      .first()
      .locator(":scope > .row")
      .getByTitle("More actions")
      .click();
    await button("Move down").click();
    assert.match(await p.locator(".entryTitle").first().innerText(), /Cloud Loom/);
    await button("Personal information Mira Quill").click();
    const link = p.getByLabel("Link (optional)", { exact: true }).last();
    await link.fill("invalid:abc");
    await p.getByRole("alert").waitFor();
    assert.equal(await p.locator("canvas").count(), 1);
    assert(await button("Export PDF").isDisabled());
    await link.fill("https://example.com");
    await compiled();
    await button("Layout").click();
    await p.getByLabel("Vertical margin").press("End");
    await p.getByLabel("Line spacing").press("End");
    await p.getByText("2 pages").waitFor();
    await button("Reset to original template").click();
    await compiled();
    await p.getByText("1 page", { exact: true }).waitFor();
    await button("Settings").click();
    await button("Dark theme").click();
    await p.setViewportSize({ width: 1040, height: 780 });
    await button("Fit to page").click();
    await p.waitForTimeout(200);
    await p.screenshot({ path: "tmp/dark.png" });
    await button("Full screen").click();
    await p
      .locator(".textLayer [data-field]")
      .filter({ hasText: "Finchmere" })
      .first()
      .click();
    await p.getByLabel("Quick edit").fill("Quick update");
    await button("Done").click();
    await compiled();
    assert.match(await p.locator(".textLayer").innerText(), /Quick update/);
    await button("Exit full screen").click();
    await button("Documents").click();
    await button("Projects Draft").click();
    await compiled();
    assert.equal(await p.locator(".entry").count(), 6);
    await bullet.click();
    await bullet.press("Meta+a");
    await button("Bold").click();
    await compiled();
    await button("More exports").click();
    const formatted = readFileSync(await file("Export LaTeX"), "utf8");
    assert(formatted.includes("\\textbf{" + (await bullet.inputValue()) + "}"));
    const group = p
      .locator(".group")
      .filter({ has: p.locator(".headingButton b", { hasText: "Education" }) });
    const grip = group.getByTitle("Drag to reorder").first();
    await grip.focus();
    await p.keyboard.press("Space");
    await p.waitForTimeout(150);
    await p.keyboard.press("ArrowUp");
    await p.keyboard.press("Escape");
    await p.locator(".headingButton").filter({ hasText: "Projects" }).click();
    const start = await grip.boundingBox();
    const finish = await p
      .locator(".headingButton")
      .filter({ hasText: "Projects" })
      .boundingBox();
    assert(start && finish);
    await p.mouse.move(start.x + 8, start.y + 8);
    await p.mouse.down();
    await p.mouse.move(start.x + 8, start.y + 24, { steps: 5 });
    await p.mouse.move(start.x + 8, finish.y + 20, { steps: 12 });
    await p.mouse.up();
    await p.waitForTimeout(400);
    assert.match(
      await p.locator(".headingButton b").first().innerText(),
      /Projects/,
    );
    assert.equal(errors.length, 0, errors.join("\n"));

    console.log(
      "Adding, deleting, reordering, error recovery, overflow, fit, theme and versions passed",
    );
  } catch (e) {
    await browser
      .contexts()[0]
      ?.pages()[0]
      ?.screenshot({ path: "tmp/error.png" });
    throw e;
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  rmSync(temp, { recursive: true, force: true });
}
