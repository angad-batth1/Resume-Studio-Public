import test from "node:test";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { compile } from "../server.ts";
import { templates } from "../src/templates.ts";
import { generate } from "../src/latex.ts";
import { ordered, resume } from "../src/model.ts";
import { parse } from "../src/parser.ts";

const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
test("gallery inventory", () =>
  assert.deepEqual(
    templates.map((t) => t.id),
    ["blank", "mit", "waterloo", "rotman", "cmu", "ubc"],
  ));
for (const t of templates)
  test(
    t.title + " creates independent editable one-page documents",
    async () => {
      const first = t.make(),
        second = t.make();
      resume.parse(first);
      assert.notEqual(first.id, second.id);
      const ids = new Set(ordered(first).map((f) => f.id));
      assert.ok(ordered(second).every((f) => !ids.has(f.id)));
      const tex = generate(first);
      first.sections[0].title.text = "Changed";
      first.layout.font = 12;
      assert.equal(generate(second), tex);
      assert.match(tex, /Jake Gutierrez/);
      if (t.id === "blank") {
        assert.equal(second.name.text, "");
        assert.ok(
          second.sections.every((s) =>
            s.entries.every((e) =>
              [...e.fields, ...e.bullets].every((f) => !f.text),
            ),
          ),
        );
      } else {
        assert.match(second.contacts[1].label.text, /^\d{3}-555-01\d\d$/);
        assert.match(second.contacts[2].url, /^mailto:[a-z.]+@example\.com$/);
        assert.match(
          second.contacts[3].url,
          /^https:\/\/example\.org\/[a-z.]+$/,
        );
        const imported = parse(tex, "Copy");
        assert.deepEqual(imported.warnings, []);
        assert.equal(generate(imported.doc), tex);
      }
      const { pdf, overflow } = await compile(tex);
      assert.equal(overflow, false);
      const task = getDocument({ data: new Uint8Array(pdf) });
      try {
        const source = await task.promise;
        assert.equal(source.numPages, 1);
        const page = await source.getPage(1);
        const { items } = await page.getTextContent();
        const text = normalize(
          items.map((i) => ("str" in i ? i.str : "")).join(""),
        );
        for (const field of ordered(second))
          assert.ok(text.includes(normalize(field.text)), field.text);
        const lines = items.flatMap((i) =>
          "str" in i && i.str.trim() ? [i] : [],
        );
        for (const line of lines) {
          const [, , , , x, y] = line.transform;
          assert.ok(
            x >= 30 && x + line.width <= 582 && y >= 30 && y <= 765,
            line.str,
          );
        }
        if (t.id !== "blank")
          assert.ok(Math.min(...lines.map((i) => i.transform[5])) < 120);
      } finally {
        await task.destroy();
      }
    },
  );
