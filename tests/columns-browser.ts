import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { templates } from "../src/templates.ts";
import { E, newMetadata, uid } from "../src/model.ts";

const dir = mkdtempSync(join(tmpdir(), "layout-profile-")),
  url = "http://127.0.0.1:4195";
mkdirSync("tmp/layouts", { recursive: true });
const doc = templates[1].make();
doc.title = "Layout example";
const skills = doc.sections.find((s) => s.kind === "skill")!;
skills.entries = [
  ["Languages", "Python, Java, Racket"],
  ["Frameworks", "React, Node.js"],
  ["Tools", "Git, Docker, GitHub"],
  ["Libraries", "NumPy, OpenCV"],
  ["Testing", "pytest, JUnit"],
  ["Databases", "PostgreSQL"],
].map(([label, value]) => {
  const e = E("skill");
  e.fields[0].text = label;
  e.fields[1].text = value;
  return e;
});
const folder = { id: uid(), name: "Engineering" };
const file = join(dir, "studio.json");
writeFileSync(
  file,
  JSON.stringify({
    version: 2,
    revision: 8,
    docs: [doc],
    active: doc.id,
    folders: [folder],
    metadata: { [doc.id]: { ...newMetadata(), folder: folder.id } },
  }),
);
const start = () =>
  spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    env: { ...process.env, STUDIO_DATA: dir, PORT: "4195" },
    stdio: ["pipe", "pipe", "inherit"],
  });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let server = start();
const p = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
p.setDefaultTimeout(10000);
const button = (name: string) => p.getByRole("button", { name, exact: true });
const layout = p.getByLabel("Skills layout");
const widths = p.getByLabel("Column widths");
const left = p.getByRole("region", { name: "left column" }),
  right = p.getByRole("region", { name: "right column" });
async function settle() {
  await p.getByText("Saved", { exact: true }).waitFor();
  await p.getByText("Compiled", { exact: true }).waitFor();
}
async function open() {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server failed");
    }),
  ]);
  await p.goto(url);
  await button("Open Layout example").dblclick();
  await p
    .locator(".headingButton")
    .filter({ hasText: "Technical Skills" })
    .click();
  await settle();
}
async function capture(name: string) {
  await settle();
  await layout.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await p
    .locator(".textLayer")
    .last()
    .evaluate((e) => e.scrollIntoView({ block: "end" }));
  await p.screenshot({ path: "tmp/layouts/" + name + ".png" });
}
try {
  await open();
  assert.equal(await layout.inputValue(), "1");
  await p.locator(".entryTitle").filter({ hasText: "Languages" }).click();
  await capture("single");
  await layout.selectOption("2");
  await capture("two");
  await p
    .locator(".skillLayout")
    .screenshot({ path: "tmp/layouts/selector.png" });
  await widths.selectOption("55");
  await left.getByText("Add category").click();
  await left.getByLabel("Category").last().fill("Systems");
  await left.getByLabel("Skills", { exact: true }).last().fill("Linux");
  async function action(side: typeof left, i: number, name: string) {
    await side
      .getByRole("button", { name: "More actions" })
      .nth(i)
      .press("Enter");
    await button(name).press("Enter");
  }
  await action(left, 3, "Move up");
  await action(left, 2, "Move to right column");
  await action(right, 3, "Move up");
  await action(right, 2, "Move down");
  await right.getByText("Add category").click();
  await action(right, 4, "Delete");
  await action(right, 3, "Move to left column");
  for (let i = 0; i < 3; i++) {
    await layout.selectOption("1");
    await layout.selectOption("2");
  }
  await settle();
  await p.getByText("Linux", { exact: false }).last().waitFor();
  const stored = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(stored.folders, [folder]);
  assert.equal(stored.metadata[doc.id].folder, folder.id);
  const stopped = once(server, "exit");
  server.kill();
  await stopped;
  server = start();
  await open();
  assert.equal(await widths.inputValue(), "55");
  assert.deepEqual(
    await left
      .getByLabel("Category")
      .evaluateAll((items) => items.map((e) => (e as HTMLInputElement).value)),
    ["Languages", "Frameworks", "Tools", "Systems"],
  );
  assert.equal(await right.getByLabel("Category").count(), 3);
  assert.equal(
    await left.getByLabel("Skills", { exact: true }).last().inputValue(),
    "Linux",
  );
  await capture("restart");
  await p.setViewportSize({ width: 960, height: 790 });
  assert.ok(
    await p
      .locator(".skillColumns")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  );
  console.log(
    "Skills editor, keyboard actions, saved library upgrade and restart passed",
  );
} catch (error) {
  await p.screenshot({ path: "tmp/layouts/failure.png" });
  throw error;
} finally {
  server.kill();
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
