import { readFileSync } from "node:fs";
import { defaults, type Doc, type Entry, type Field } from "./model.ts";

const template = readFileSync(
  new URL("../template.txt", import.meta.url),
  "utf8",
);
const special: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  "–": "--",
  "—": "---",
  "\u00a0": "~",
};
export function escapeTex(s: string) {
  return s
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .replace(/[\\~^&%$_{}#–—\u00a0]/g, (c) => special[c] ?? "\\" + c);
}
function link(raw: string, value: string) {
  if (!raw.trim()) return value;
  let url = raw.trim();
  if (!/^[a-z][\w+.-]*:/i.test(url)) url = "https://" + url;
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(url) || !URL.canParse(url))
    throw Error(
      "Check your link. Use an address starting with https://, mailto: or tel:.",
    );
  url = url
    .replace(/[^a-zA-Z0-9./:?=+@,;!()*%&#_'-]/gu, (c) =>
      encodeURIComponent(c).replace("~", "%7E"),
    )
    .replace(/[%&#_]/g, "\\$&");
  return "\\href{" + url + "}{" + value + "}";
}
function rich(f: Field) {
  const cuts = [
    ...new Set([0, f.text.length, ...f.marks.flatMap((m) => [m.from, m.to])]),
  ].sort((a, b) => a - b);
  return cuts
    .slice(1)
    .map((to, i) => {
      const from = cuts[i];
      let value = escapeTex(f.text.slice(from, to));
      const marks = f.marks.filter((m) => m.from <= from && m.to >= to);
      for (const [style, cmd] of Object.entries({
        bold: "textbf",
        italic: "emph",
        underline: "underline",
      })) {
        if (marks.some((m) => m.style === style))
          value = "\\" + cmd + "{" + value + "}";
      }
      return link(marks.find((m) => m.style === "link")?.url ?? "", value);
    })
    .join("");
}
function item(f: Field) {
  return (f.sub ? "\\resumeSubItem{" : "\\resumeItem{") + rich(f) + "}";
}
function render(e: Entry) {
  const bullets = e.bullets.filter((f) => f.text.trim());
  const [a, b, c, d] = e.fields.map(rich);
  let heading = "";
  switch (e.kind) {
    case "item":
      return item(e.fields[0]);
    case "project": {
      let name = link(e.url, "\\textbf{" + a + "}");
      if (b) name += " $|$ \\emph{" + b + "}";
      if (e.repo) name += " $|$ " + link(e.repo, "\\underline{Repository}");
      heading = "\\resumeProjectHeading{" + name + "}{" + c + "}";
      break;
    }
    case "position":
      heading = "\\resumeSubSubheading{" + a + "}{" + b + "}";
      break;
    case "heading":
      heading = "\\resumeSubheading{" + [a, b, c, d].join("}{") + "}";
      break;
    case "skill":
      return "\\textbf{" + a + "}{: " + b + "}";
  }
  return (
    heading +
    (bullets.length
      ? "\n\\resumeItemListStart\n" +
        bullets.map(item).join("\n") +
        "\n\\resumeItemListEnd"
      : "")
  );
}
export function generate(doc: Doc) {
  const l = doc.layout;
  let pre = template
    .replace("11pt]", l.font + "pt]")
    .replace("{-4pt}\\scshape", "{" + l.section + "pt}\\scshape")
    .replaceAll("{-7pt}", "{" + l.entry + "pt}")
    .replace("\\unskip\\vspace{-2pt}", "\\unskip\\vspace{" + l.bullet + "pt}")
    .replace(
      "%\\input{glyphtounicode}",
      "\\ifdefined\\pdfgentounicode\\input{glyphtounicode}\\fi",
    )
    .replace(
      "%\\pdfgentounicode=1",
      "\\ifdefined\\pdfgentounicode\\pdfgentounicode=1\\fi",
    );
  if (l.horizontal !== defaults.horizontal)
    pre +=
      "\\setlength{\\oddsidemargin}{" +
      (l.horizontal - 1) +
      "in}\n\\setlength{\\textwidth}{" +
      (8.5 - 2 * l.horizontal) +
      "in}\n";
  if (l.vertical !== defaults.vertical)
    pre +=
      "\\addtolength{\\topmargin}{" +
      (l.vertical - 0.5) +
      "in}\n\\addtolength{\\textheight}{" +
      (1 - 2 * l.vertical) +
      "in}\n";
  if (l.line !== 1) pre += "\\linespread{" + l.line + "}\n";
  const size =
    l.name === defaults.name
      ? "\\Huge"
      : "\\fontsize{" + l.name + "}{" + l.name * 1.2 + "}\\selectfont";
  const name =
    (doc.bold ? "\\textbf" : "") +
    "{" +
    size +
    " \\scshape " +
    rich(doc.name) +
    "}";
  const contacts = doc.contacts
    .filter((c) => c.label.text)
    .map((c) =>
      link(
        c.url,
        c.underline ? "\\underline{" + rich(c.label) + "}" : rich(c.label),
      ),
    )
    .join(" $|$ ");
  const lines = [
    pre,
    "% Resume Studio layout " + JSON.stringify(l),
    "\\begin{document}",
    "\\begin{center}",
    (doc.name.text.trim() ? name : "\\leavevmode") +
      (contacts && doc.name.text.trim() ? " \\\\ \\vspace{1pt}" : ""),
    (doc.small ? "\\small " : "") + contacts,
    "\\end{center}",
  ];
  for (const s of doc.sections) {
    if (s.hidden) continue;
    lines.push("\\section{" + rich(s.title) + "}");
    const entries = s.entries.filter(
      (e) =>
        [...e.fields, ...e.bullets].some((f) => f.text.trim()) ||
        (e.kind === "project" && e.repo.trim()),
    );
    if (!entries.length) continue;
    lines.push("\\resumeSubHeadingListStart");
    let skills: string[] = [];
    function flush() {
      if (skills.length)
        lines.push(
          "\\small{\\item{\n" + skills.splice(0).join(" \\\\\n") + "\n}}",
        );
    }
    for (const e of entries) {
      if (e.kind === "skill") skills.push(render(e));
      else {
        flush();
        lines.push(render(e));
      }
    }
    flush();
    lines.push("\\resumeSubHeadingListEnd");
  }
  return lines.concat("\\end{document}").join("\n");
}
