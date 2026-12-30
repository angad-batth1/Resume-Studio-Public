import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  blank,
  E,
  S,
  clone,
  resume,
  setColumns,
  widths,
  type Entry,
} from "../src/model.ts";
import { templates } from "../src/templates.ts";
import { generate } from "../src/latex.ts";
import { parse } from "../src/parser.ts";
import { compile } from "../server.ts";

function skill(label: string, value: string) {
  const e = E("skill");
  e.fields[0].text = label;
  e.fields[1].text = value;
  return e;
}
function sample() {
  const d = blank("Example"),
    s = S("Technical Skills", "skill");
  d.name.text = "Aster Finch";
  d.sections.push(s);
  s.entries = [
    skill("Languages", "Python, Java, Racket"),
    skill("Frameworks", "React, Node.js"),
    skill("Tools", "Git, Docker, GitHub"),
    skill("Libraries", "NumPy, OpenCV"),
    skill("Testing", "pytest, JUnit"),
  ];
  return { d, s };
}
const fields = (e: Entry) => [e.column, ...e.fields.map((f) => f.text)];
test("old documents and repeated switches keep single-column order and formatting", () => {
  const { d, s } = sample(),
    single = generate(d);
  assert.match(
    single,
    /\\small\{\\item\{\n\\textbf\{Languages\}\{: Python, Java, Racket\}/,
  );
  assert.equal(generate(resume.parse(JSON.parse(JSON.stringify(d)))), single);
  for (let i = 0; i < 8; i++) {
    setColumns(s, 2);
    assert.deepEqual(
      s.entries.map((e) => e.column),
      ["left", "left", "left", "right", "right"],
    );
    s.layout!.left = 55;
    setColumns(s, 1);
    assert.equal(generate(d), single);
  }
  const copy = clone(d);
  assert.notEqual(copy.sections[0].entries[0].id, s.entries[0].id);
  assert.equal(copy.sections[0].layout?.left, 55);
  assert.deepEqual(copy.sections[0].entries.map(fields), s.entries.map(fields));
  Object.assign(s, { layout: { columns: 99, left: 0 } });
  Object.assign(s.entries[0], { column: "middle" });
  const normalized = resume.parse(d).sections[0];
  assert.deepEqual(normalized.layout, { columns: 1, left: 50 });
  assert.equal(normalized.entries[0].column, undefined);
  s.entries.push(E("item"));
  s.layout = { columns: 2, left: 50 };
  assert.equal(generate(d), single);
});
test("widths, escapes, nested formatting and explicit empty rows survive JSON, TeX, edit and reimport", async () => {
  const { d, s } = sample();
  s.entries.push(skill("R&D {50%}", "C# $ ^ ~ \\ _ & -- —  lab"), E("skill"));
  s.entries[0].fields[1].marks = [{ from: 0, to: 6, style: "italic" }];
  setColumns(s, 2);
  for (const w of widths) {
    s.layout!.left = w;
    assert.deepEqual(resume.parse(JSON.parse(JSON.stringify(d))), d);
    const tex = generate(d);
    assert.ok(tex.includes("\\dimexpr" + w / 100 + "\\linewidth"));
    const imported = parse(tex, "Imported");
    assert.deepEqual(imported.warnings, []);
    assert.deepEqual(
      imported.doc.sections[0].entries.map(fields),
      s.entries.map(fields),
    );
    assert.equal(generate(imported.doc), tex);
    imported.doc.sections[0].entries[0].fields[0].text = "New";
    const edited = generate(imported.doc);
    assert.equal(generate(parse(edited, "Copy").doc), edited);
    assert.equal((await compile(edited)).overflow, false);
  }
});
test("empty, left-only and right-only columns compile and round trip", async () => {
  const { s, d } = sample();
  for (const side of ["left", "right", undefined] as const) {
    s.entries = side
      ? [Object.assign(skill("Only", "One"), { column: side })]
      : [];
    setColumns(s, 2);
    const tex = generate(d);
    assert.equal(generate(parse(tex, "Copy").doc), tex);
    assert.equal((await compile(tex)).overflow, false);
  }
});
test("simple tables convert and custom layouts refuse destructive conversion", () => {
  for (const env of ["tabularx", "tabular"]) {
    const src =
      "\\begin{document}\\begin{center}Test\\end{center}\\section{Skills}\\begin{" +
      env +
      "}" +
      (env === "tabularx"
        ? "{\\linewidth}{@{}X@{\\hspace{1em}}X@{}}"
        : "{ll}") +
      "\\textbf{A:} R\\&D & \\textbf{B}: X \\\\ \\textbf{C}{: Y} & \\end{" +
      env +
      "}\\end{document}";
    const s = parse(src, "Copy").doc.sections[0];
    assert.deepEqual(
      s.entries.map((e) => fields(e).slice(0, 3)),
      [
        ["left", "A", "R&D"],
        ["left", "C", "Y"],
        ["right", "B", "X"],
      ],
    );
    assert.throws(
      () => parse(src.replace("R\\&D", "\\custom{bad}"), "No"),
      /Cannot safely/,
    );
    assert.throws(
      () => parse(src.replace(" & ", " & X & "), "No"),
      /Cannot safely/,
    );
    assert.throws(
      () => parse(src.replace("begin{" + env, "begin{multicols"), "No"),
      /Cannot safely/,
    );
  }
});
test("offline PDF preserves selectable text across templates and margins", async () => {
  mkdirSync("tmp/layouts", { recursive: true });
  for (const [index, font, horizontal, left] of [
    [1, 10, 0.4, 50],
    [2, 11, 0.5, 60],
    [4, 12, 0.65, 40],
  ] as const) {
    const d = templates[index].make(),
      s = d.sections.find((s) => s.kind === "skill")!;
    d.layout = { ...d.layout, font, horizontal };
    s.entries = sample().s.entries;
    if (font === 12)
      s.entries[1] = skill(
        "Distributed application frameworks and infrastructure",
        "React, Node.js, Kubernetes, " + "CloudPlatform".repeat(5),
      );
    setColumns(s, 2);
    s.layout!.left = left;
    const tex = generate(d);
    const { pdf, overflow } = await compile(tex);
    const path = "tmp/layouts/" + templates[index].id + "-" + left;
    writeFileSync(path + ".pdf", pdf);
    writeFileSync(path + ".tex", tex);
    const file = await getDocument({ data: new Uint8Array(pdf) }).promise;
    const page = await file.getPage(file.numPages);
    const text = (await page.getTextContent()).items
      .map((i) => ("str" in i ? i.str : ""))
      .join("")
      .replace(/\s/g, "");
    for (const token of [
      "Racket",
      "Docker",
      "NumPy",
      "JUnit",
      ...(font === 12 ? ["CloudPlatform".repeat(5)] : []),
    ])
      assert.ok(text.includes(token), text);
    assert.ok(
      text.indexOf("Racket") < text.indexOf("Docker") &&
        text.indexOf("Docker") < text.indexOf("NumPy"),
      text,
    );
    assert.equal(overflow, false, path);
  }
});
test("a block taller than a page cannot silently clip skills", async () => {
  const { s, d } = sample();
  s.entries = Array.from({ length: 150 }, () => skill("Tools", "Git"));
  setColumns(s, 2);
  await assert.rejects(compile(generate(d)), /Skills exceed one page/);
});
