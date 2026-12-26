import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { compile } from "../server.ts";
import { escapeTex, generate } from "../src/latex.ts";
import { parse } from "../src/parser.ts";
import {
  edit,
  move,
  travel,
  F,
  clone,
  resume,
  ordered,
  type Doc,
} from "../src/model.ts";

const source = (n = "portfolio") => readFileSync("examples/" + n + ".tex", "utf8");
const load = () => parse(source(), "test").doc;
const visible = (doc: Doc) => ordered(doc).map((f) => f.text);
const cases = [
  ["portfolio", 3, 13],
  ["projects", 6, 12],
  ["starter", 1, 2],
] as const;
for (const [name, projects, bullets] of cases) {
  test(name + ": import all content, export and compile offline", async () => {
    const tex = source(name);
    const { doc, warnings } = parse(tex, name);
    assert.deepEqual(warnings, []);
    const header = tex.split("\\begin{center}")[1].split("\\end{center}")[0];
    assert.equal(doc.name.text, header.match(/\\scshape ([^}]+)/)![1]);
    assert.equal(doc.contacts.length, 4);
    assert.equal(doc.contacts[0].label.text, header.match(/\d+-\d+-\d+/)![0]);
    assert.deepEqual(
      doc.contacts.slice(1).map((c) => [c.url, c.label.text]),
      [...header.matchAll(/\\href\{([^}]+)\}\{\\underline\{([^}]+)\}/g)].map(
        (m) => m.slice(1),
      ),
    );
    assert.deepEqual(
      doc.sections.map((s) => s.title.text),
      [...tex.matchAll(/\\section\{([^}]+)\}/g)].map((m) => m[1]),
    );
    assert.equal(
      doc.sections.find((s) => s.kind === "project")!.entries.length,
      projects,
    );
    const entries = doc.sections.flatMap((s) => s.entries);
    assert.equal(entries.flatMap((e) => e.bullets).length, bullets);
    const out = generate(doc);
    const again = parse(out, name);
    assert.deepEqual(again.warnings, []);
    assert.deepEqual(visible(again.doc), visible(doc));
    assert.equal(generate(again.doc), out);
    const { pdf } = await compile(out);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    mkdirSync("tmp/verified", { recursive: true });
    writeFileSync("tmp/verified/" + name + ".pdf", pdf);
  });
}
test("balanced groups, nested formatting, subitems, links and warnings", () => {
  const extra =
    "\\section{Research}\\resumeSubHeadingListStart\\resumeSubSubheading{Test}{2020}\\resumeItemListStart\\resumeSubItem{First \\textbf{bold {and} \\emph{italic}} \\href{https://example.org/a}{site} \\unknown{more}}\\resumeItemListEnd\\resumeSubHeadingListEnd";
  const { doc, warnings } = parse(
    source().replace("\\end{document}", extra + "\\end{document}"),
    "nested",
  );
  assert.match(warnings.join(), /unknown/);
  const e = doc.sections.at(-1)!.entries[0];
  assert.equal(e.kind, "position");
  const f = e.bullets[0];
  assert.equal(f.sub, true);
  assert.equal(f.text, "First bold and italic site more");
  assert.deepEqual(
    f.marks.map((m) => [m.style, f.text.slice(m.from, m.to)]),
    [
      ["bold", "bold and italic"],
      ["italic", "italic"],
      ["link", "site"],
    ],
  );
  assert.throws(
    () =>
      parse(
        source().replace("\\section{Education}", "\\section{Education"),
        "bad",
      ),
    /brace/,
  );
});
test("escaping and link safety survive real TeX", async () => {
  const d = load(),
    f = d.sections[1].entries[0].bullets[0];
  const text = "&%$_{}#\\~^ — ‘smart’ – \\input{local}";
  edit(f, text);
  const tex = generate(d);
  assert.equal(
    escapeTex("&%$_{}#\\~^"),
    "\\&\\%\\$\\_\\{\\}\\#\\textbackslash{}\\textasciitilde{}\\textasciicircum{}",
  );
  assert(!tex.includes("\\input{local}"));
  assert(visible(parse(tex, "special").doc).includes(text));
  d.contacts[2].url = "https://example.com/a_b?x=1&y=ab%20c#test";
  await compile(generate(d));
  d.contacts[2].url = "javascript:alert(1)";
  assert.throws(() => generate(d), /link/);
});
test("section, entry and bullet edits survive history and JSON", async () => {
  const original = load(),
    d = clone(original);
  assert.notEqual(original.id, d.id);
  const p = d.sections[1],
    e = p.entries[0];
  move(d.sections, 1, 0);
  move(p.entries, 0, 2);
  assert.equal(d.sections[0].entries[2], e);
  e.bullets.push(F("New item"));
  move(e.bullets, 3, 0);
  e.bullets.splice(1, 1);
  e.url = "https://example.com";
  e.repo = "https://example.org";
  const previous = [original],
    next: Doc[] = [];
  const undone = travel(previous, d, next);
  assert.equal(undone, original);
  const redone = travel(next, undone, previous);
  const restored = resume.parse(JSON.parse(JSON.stringify(redone)));
  assert.deepEqual(restored, d);
  const tex = generate(restored);
  const reimport = parse(tex, "edited").doc;
  assert.equal(reimport.sections[0].entries[2].repo, e.repo);
  assert.equal(reimport.sections[0].entries[2].bullets[0].text, "New item");
  await compile(tex);
});
test("invalid input and compiler errors fail cleanly", async () => {
  assert.throws(() => resume.parse({ ...load(), layout: { font: "bad" } }));
  await assert.rejects(
    compile(
      "\\documentclass{article}\\begin{document}\\invalidmacrocauseerror\\end{document}",
    ),
    /LaTeX failed/,
  );
});
test("all layout sizes compile offline with project and inline formatting", async () => {
  const d = load();
  const field = d.sections[1].entries[0].bullets[0];
  field.marks = [
    { from: 0, to: 3, style: "bold" },
    { from: 0, to: 5, style: "italic" },
  ];
  for (const font of [10, 11, 12] as const) {
    d.layout = {
      font,
      name: 22,
      section: -3,
      entry: -6,
      bullet: -1,
      line: 1.1,
      horizontal: 0.6,
      vertical: 0.65,
    };
    const tex = generate(d);
    assert.ok(tex.includes("{#1\\unskip\\vspace{-1pt}}"));
    assert.deepEqual(parse(tex, "Layout").doc.layout, d.layout);
    await compile(tex);
  }
});

test("a near-full-width bullet keeps the same baseline spacing as a short bullet", async () => {
  const d = load();
  // This sentence reaches the right margin in the default 11pt layout.
  const wide =
    "Built a dashboard to track deployment times and identify slow builds across multiple specialized engineering teams.";
  const lines = ["Control", wide, "After"];
  d.sections[1].entries[0].bullets = lines.map((line) => F(line));
  const { pdf } = await compile(generate(d));
  const task = getDocument({ data: new Uint8Array(pdf) });
  try {
    const page = await (await task.promise).getPage(1);
    const { items } = await page.getTextContent();
    const [before, middle, after] = lines.map((line) => {
      const item = items.find((i) => "str" in i && i.str === line);
      assert.ok(item && "transform" in item, `Expected a single line: ${line}`);
      return item.transform[5];
    });
    const gaps = [before - middle, middle - after];
    assert.ok(Math.abs(gaps[0] - gaps[1]) < 0.01, `Baseline gaps: ${gaps}`);
  } finally {
    await task.destroy();
  }
});

test("empty draft rows do not affect the compiled layout or erase editor state", async () => {
  const d = load(),
    before = generate(d);
  const { E } = await import("../src/model.ts");
  for (const section of d.sections) section.entries.push(E(section.kind));
  d.sections[1].entries[0].bullets.push(F("  "));
  assert.equal(generate(d), before);
  assert.equal(d.sections[1].entries.length, 4);
  d.name = F();
  const tex = generate(d);
  await compile(tex);
  const { doc, warnings } = parse(tex, "contact first");
  assert.deepEqual(warnings, []);
  assert.deepEqual(
    doc.contacts.map((c) => c.label.text),
    d.contacts.map((c) => c.label.text),
  );
  assert.equal(doc.name.text, "");
});

test("simultaneous compilations use isolated slots and allow queued cancellation", async () => {
  const d = load();
  const tasks = Array.from({ length: 12 }, (_, i) => {
    d.name.text = "Independent " + i;
    return compile(generate(d));
  });
  const cancel = new AbortController();
  const abandoned = compile(generate(d), cancel.signal);
  cancel.abort();
  await assert.rejects(abandoned, { name: "AbortError" });
  const results = await Promise.all(tasks);
  assert.equal(
    new Set(
      results.map(({ pdf }) => createHash("sha256").update(pdf).digest("hex")),
    ).size,
    12,
  );
});
