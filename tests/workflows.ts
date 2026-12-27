import { type Page, type Locator } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compile } from "../server.ts";
import { parse } from "../src/parser.ts";
import { generate } from "../src/latex.ts";
import type { Library } from "../src/model.ts";

export async function workflows(p: Page) {
  const button = (name: string, root: Page | Locator = p) =>
    root.getByRole("button", { name, exact: true });
  const click = async (name: string, root: Page | Locator = p) =>
    button(name, root).click();
  const text = (s: string) => p.getByText(s, { exact: true });
  const compiled = async () => {
    await text("Saved").waitFor();
    await text("Compiled").waitFor();
  };
  const library = async (): Promise<Library> =>
    (await p.request.get(new URL("/api/library", p.url()).href)).json();
  const initial = await library();
  writeFileSync("tmp/default-browser.pdf", await exportFile("Export PDF"));
  await click("More exports");
  assert.equal(
    (await exportFile("Export LaTeX")).toString(),
    generate(initial.docs[0]),
  );
  const section = (name: string) =>
    p
      .locator(".group")
      .filter({ has: p.locator(".headingButton b", { hasText: name }) });
  const toggle = async (name: string) =>
    section(name).locator(".headingButton").click();
  const doc = async (name: string, prompt?: string) => {
    await click("Documents");
    if (prompt !== undefined) p.once("dialog", (d) => d.accept(prompt));
    await click(name, p.locator(".menu"));
  };
  const fields = async (root: Locator, values: string[]) => {
    const inputs = root.locator("input");
    assert.equal(await inputs.count(), values.length);
    for (const [i, value] of values.entries()) await inputs.nth(i).fill(value);
  };
  await doc("New résumé");
  await click("Completely empty");
  await p.locator("dialog input").fill("Contact first");
  await click("Create");
  await click("Add contact");
  await fields(p.locator(".contact"), ["Test", "https://example.com"]);
  await compiled();
  await doc("Delete", "");
  await doc("Duplicate", "Workflow check");
  await compiled();
  // Keep an autosave response in flight, type more, then reload before it arrives.
  let release!: () => void, sent!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const committed = new Promise<void>((r) => (sent = r));
  await p.route(
    "**/api/library",
    async (route) => {
      const response = await route.fetch();
      sent();
      await gate;
      await route.fulfill({ response }).catch(() => {});
    },
    { times: 1 },
  );
  const first = p.locator(".bullet textarea").first();
  await first.fill("Commit before reload");
  await committed;
  await first.fill("Final edit before reload");
  await p.reload();
  release();
  await compiled();
  assert.equal(await first.inputValue(), "Final edit before reload");
  await doc("Rename", "Edited copy");
  await p.locator(".personal button").click();
  await p.getByLabel("Full name").fill("Audit Tester");
  const contacts = p.locator(".contact");
  await contacts.nth(0).locator("input").first().fill("555-0100");
  await contacts.nth(1).locator("input").first().fill("audit@example.org");
  assert.equal(
    await contacts.nth(1).locator("input").last().inputValue(),
    "mailto:audit@example.org",
  );
  await fields(contacts.nth(2), [
    "Profile",
    "https://example.com/a_b?x=1&y=ab%20c#test",
  ]);
  await fields(contacts.nth(3), ["Code", "https://example.org/code"]);
  await click("Add contact");
  await fields(contacts.last(), ["Website", "https://example.org/home"]);
  await click("More actions", contacts.last());
  await click("Move up");
  await p.setViewportSize({ width: 900, height: 740 });
  await p.locator(".scroll").evaluate((e) => (e.scrollTop = 0));
  await p.screenshot({ path: "tmp/contacts.png" });
  await p.setViewportSize({ width: 1360, height: 940 });
  await p.locator(".personal button").click();
  for (const [name, values] of [
    [
      "Education",
      ["Audit University", "May 2028", "Audit degree", "Test City"],
    ],
    [
      "Experience",
      ["Audit Employer", "2024 to 2026", "Audit Position", "Remote"],
    ],
    ["Leadership", ["Audit Society", "2023", "Club Chair", "North"]],
    ["Technical Skills", ["Audit Tools", "Python, Swift"]],
  ] as const) {
    await toggle(name);
    const s = section(name);
    await s.locator(".entryTitle").first().click();
    await fields(s.locator(".details .grid").first(), [...values]);
    if (name === "Education") {
      await click("+ Coursework", s);
      await s.locator("textarea").last().fill("Coursework: Verification");
      await click("+ Awards", s);
      await s.locator("textarea").last().fill("Awards: Prize");
    }
    if (name === "Experience") {
      await click("More actions", s.locator(".entry > .row").first());
      await click("Add nested position");
      await fields(s.locator(".position .grid"), ["Nested role", "2022"]);
    }
    await toggle(name);
  }
  const projects = section("Projects");
  await click("Add project", projects);
  const added = projects.locator(".entry").last();
  await fields(added.locator(".grid"), ["Audit Project", "Rust", "2025"]);
  await click("Project links", added);
  await added.getByLabel("Project URL").fill("https://example.org/project");
  await added.getByLabel("Repository URL").fill("https://example.org/repo");
  await click("Add bullet", added);
  const bullet = added.locator("textarea").first();
  await bullet.fill("discard");
  await click("More actions", added.locator(".bullet"));
  await click("Delete");
  await click("Add bullet", added);
  const stress =
    "Latest saved version after rapid typing. " +
    "Rapid editing ".repeat(6) +
    "End.";
  const before: string[] = [];
  p.on("request", (req) => {
    if (req.url().endsWith("/api/pdf")) before.push(req.postData() ?? "");
  });
  await bullet.pressSequentially(stress);
  await compiled();
  assert.equal(await bullet.inputValue(), stress);
  assert.match(await p.locator(".stack").innerText(), /Latest saved version/);
  assert(before.at(-1)?.includes(stress));
  console.log(stress.length, "keystrokes,", before.length, "compiles");
  await bullet.press("Meta+a");
  await click("Italic");
  p.once("dialog", (d) => d.accept("https://example.org/inline"));
  await click("Link");
  await compiled();
  const good = await p.locator(".stack").innerText();
  await bullet.fill("Unsupported 😊");
  await p.getByRole("alert").waitFor();
  assert.equal(await p.locator(".stack").innerText(), good);
  await text("Saved").waitFor();
  assert(
    (await library()).docs
      .at(-1)
      ?.sections[1].entries.at(-1)
      ?.bullets[0].text.includes("😊"),
  );
  await click("Undo (⌘Z)");
  await compiled();
  await click("Add section");
  p.once("dialog", (d) => d.accept("Custom section"));
  await click("List item");
  const custom = section("Custom section");
  await custom.locator(".item input").fill("Custom content");
  await click("More actions", custom.locator(":scope > .row"));
  await click("Rename", p.locator(".menu"));
  await p.getByLabel("Section title").fill("Updated section");
  await click("Done");
  const renamed = section("Updated section");
  await click("More actions", renamed.locator(":scope > .row"));
  await click("Move up");
  await compiled();
  const snapshot = await library();
  const edited = snapshot.docs.at(-1)!;
  assert.equal(edited.title, "Edited copy");
  assert.equal(edited.sections.at(-2)?.title.text, "Updated section");
  assert.deepEqual(snapshot.docs.slice(0, 2), initial.docs);
  assert.equal(edited.sections[1].entries.at(-1)?.bullets[0].text, stress);
  await p.reload();
  await compiled();
  assert.deepEqual(await library(), snapshot);
  async function exportFile(name: string) {
    const file = p.waitForEvent("download");
    await click(name);
    return readFileSync(await (await file).path());
  }
  writeFileSync("tmp/edited.pdf", await exportFile("Export PDF"));
  await click("More exports");
  const tex = (await exportFile("Export LaTeX")).toString();
  assert.equal(tex, generate(edited));
  const reimport = parse(tex, "Roundtrip");
  assert.deepEqual(reimport.warnings, []);
  assert.equal(generate(reimport.doc), tex);
  writeFileSync("tmp/edited-rebuilt.pdf", (await compile(tex)).pdf);
  for (const value of [
    "Audit Tester",
    "Audit University",
    "Audit degree",
    "Audit Employer",
    "Nested role",
    "Audit Society",
    "Audit Tools",
    "Custom content",
    "Audit Project",
    stress,
    "example.org/inline",
  ])
    assert(tex.includes(value), value);
  assert(!tex.includes("discard"));
  await doc("Delete", "");
  await compiled();
  const after = await library();
  assert.deepEqual(
    after.docs.filter((d) => !after.metadata[d.id].trashed),
    initial.docs,
  );
  assert.equal(
    after.docs.filter((d) => after.metadata[d.id].trashed).length,
    2,
  );
  console.log(
    "All field types, versions, real compiler failure, stress and export passed",
  );
}
