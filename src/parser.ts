import {
  blank,
  E,
  F,
  S,
  uid,
  resume,
  layout,
  widths,
  type Field,
  type Entry,
  type Section,
  type Mark,
} from "./model.ts";

// Read one balanced argument at a time. Escaped braces never change depth.
class Reader {
  i = 0;
  constructor(public s: string) {}
  skip() {
    while (/\s/.test(this.s[this.i] ?? "")) this.i++;
  }
  arg() {
    this.skip();
    if (this.s[this.i++] !== "{")
      throw Error(
        "Expected a braced argument near " +
          this.s.slice(this.i - 24, this.i + 30),
      );
    let depth = 1,
      start = this.i;
    while (this.i < this.s.length) {
      const c = this.s[this.i++];
      if (c === "\\") this.i++;
      else if (c === "{") depth++;
      else if (c === "}" && !--depth) return this.s.slice(start, this.i - 1);
    }
    throw Error("Unclosed brace in imported source.");
  }
  cmd() {
    this.i++;
    const token = this.s.slice(this.i).match(/^[a-zA-Z]+|^./)?.[0] ?? "";
    this.i += token.length;
    return token;
  }
}
function split(s: string) {
  const r = new Reader(s),
    parts = [];
  let start = 0;
  while (r.i < s.length) {
    if (s[r.i] === "{") r.arg();
    else if (s[r.i] === "\\") r.cmd();
    else if (s.startsWith("$|$", r.i)) {
      parts.push(s.slice(start, r.i).trim());
      start = r.i += 3;
    } else r.i++;
  }
  return parts.concat(s.slice(start).trim());
}
export function parse(source: string, title: string) {
  const warnings = new Set<string>();
  const doc = blank(title);
  const settings = source.match(/^% Resume Studio layout (.+)$/m);
  if (settings) {
    try {
      doc.layout = layout.parse(JSON.parse(settings[1]));
    } catch {
      warnings.add("Invalid layout settings. Using template defaults.");
    }
  }

  function read(text: string, depth = 0): Field {
    if (depth > 40) throw Error("Too many nested groups.");
    const r = new Reader(text),
      f = F();
    function append(child: Field, style?: Mark["style"], url?: string) {
      const from = f.text.length;
      f.text += child.text;
      if (style) f.marks.push({ from, to: f.text.length, style, url });
      for (const m of child.marks)
        f.marks.push({ ...m, from: m.from + from, to: m.to + from });
    }
    while (r.i < text.length) {
      const c = text[r.i];
      if (c === "{") {
        append(read(r.arg(), depth + 1));
        continue;
      }
      if (c !== "\\") {
        if (text.startsWith("---", r.i)) {
          f.text += "—";
          r.i += 3;
        } else if (text.startsWith("--", r.i)) {
          f.text += "–";
          r.i += 2;
        } else {
          f.text += c === "~" ? "\u00a0" : c;
          r.i++;
        }
        continue;
      }
      const k = r.cmd();
      const styles = new Map<string, Mark["style"]>([
        ["textbf", "bold"],
        ["emph", "italic"],
        ["textit", "italic"],
        ["underline", "underline"],
      ]);
      if (k === "allowbreak" && text.startsWith("{}", r.i)) r.i += 2;
      else if (styles.has(k)) append(read(r.arg(), depth + 1), styles.get(k));
      else if (k === "href" || k === "url") {
        const url = r.arg().replace(/\\([%&#_$])/g, "$1");
        append(k === "url" ? F(url) : read(r.arg(), depth + 1), "link", url);
      } else if (
        ["textbackslash", "textasciicircum", "textasciitilde"].includes(k)
      ) {
        f.text +=
          k === "textbackslash" ? "\\" : k === "textasciicircum" ? "^" : "~";
        if (text.startsWith("{}", r.i)) r.i += 2;
      } else if (k.length === 1 && "&%$_{}# ".includes(k)) f.text += k;
      else if (["small", "Huge", "scshape", "selectfont"].includes(k)) r.skip();
      else if (k === "fontsize") {
        r.arg();
        r.arg();
      } else warnings.add("Unsupported command: \\" + k);
    }
    return f;
  }
  function peel(f: Field, style: Mark["style"]) {
    const i = f.marks.findIndex(
      (m) => m.style === style && !m.from && m.to === f.text.length,
    );
    if (i >= 0) return f.marks.splice(i, 1)[0];
  }
  const body = source
    .replace(/(?<!\\)%[^\n]*/g, "")
    .split("\\begin{document}")[1]
    ?.split("\\end{document}")[0]
    ?.replace(/\s+/g, " ");
  const center = body?.match(/\\begin\{center\}(.*?)\\end\{center\}/);
  if (!center || !body)
    throw Error("Expected a Jake's Resume document with a centered heading.");
  const header = center[1].trim();
  const [name, rest = ""] = header.startsWith("\\leavevmode")
    ? ["", header.slice("\\leavevmode".length)]
    : header.split("\\\\");
  doc.name = read(name.trim());
  doc.bold = !!peel(doc.name, "bold");
  const info = rest.replace(/\\vspace\{[^}]*\}/g, "").trim();
  doc.small = info.startsWith("\\small");
  doc.contacts = split(info.replace(/^\\small\s*/, ""))
    .filter(Boolean)
    .map((part) => {
      const label = read(part),
        url = peel(label, "link")?.url ?? "",
        underline = !!peel(label, "underline");
      return { id: uid(), label, url, underline };
    });
  const r = new Reader(body.replace(center[0], ""));
  let section: Section | undefined,
    entry: Entry | undefined,
    inList = false;
  function add(e: Entry) {
    if (!section) throw Error("Missing section before an entry.");
    if (!section.entries.length) section.kind = e.kind;
    section.entries.push(e);
    entry = e;
    return e;
  }
  function unsupported(): never {
    throw Error(
      "Cannot safely convert this column layout. Keep the original .tex file and use two simple bold-label skills columns.",
    );
  }
  function beginColumns(left: number) {
    const width = widths.find((w) => w === left);
    if (!section || section.entries.length || section.layout || !width)
      return unsupported();
    section.kind = "skill";
    section.layout = { columns: 2, left: width };
  }
  function category(side: "left" | "right", label: string, value: string) {
    const e = add(E("skill"));
    e.column = side;
    e.fields[0] = read(label);
    e.fields[1] = read(value);
  }
  function boxes(content: string) {
    const r = new Reader(content);
    function expect(token: string) {
      r.skip();
      if (!content.startsWith(token, r.i)) unsupported();
      r.i += token.length;
    }
    let total = 0;
    for (const side of ["left", "right"] as const) {
      if (side === "right") expect("\\hspace{1em}");
      expect("\\begin{minipage}[t]");
      const size = r.arg().match(/^\\dimexpr(0\.\d+)\\linewidth-\1em\\relax$/);
      if (!size) return unsupported();
      const percent = Number(size[1]) * 100;
      if (side === "left") beginColumns(Math.round(percent));
      if (!widths.some((w) => w / 100 === Number(size[1]))) unsupported();
      total += Math.round(percent);
      expect("\\raggedright\\strut{}");
      r.skip();
      if (!content.startsWith("\\end", r.i)) {
        while (true) {
          if (content.startsWith("{}", r.i)) {
            r.i += 2;
            category(side, "", "");
          } else {
            expect("\\textbf");
            const label = r.arg(),
              value = r.arg();
            if (!value.startsWith(": ")) unsupported();
            category(side, label, value.slice(2));
          }
          r.skip();
          if (!content.startsWith("\\par", r.i)) break;
          expect("\\par");
          r.skip();
        }
      }
      expect("\\end{minipage}");
    }
    r.skip();
    if (total !== 100 || r.i !== content.length) unsupported();
  }
  // A small, explicit table grammar. Skip balanced groups and escaped ampersands.
  function table(env: string) {
    if (env === "tabularx" && !["\\linewidth", "\\textwidth"].includes(r.arg()))
      unsupported();
    const spec = r.arg().replace(/\s/g, "");
    if (!/^(?:@\{\})?(?:X(?:@\{\\hspace\{1em\}\})?X|ll)(?:@\{\})?$/.test(spec))
      unsupported();
    beginColumns(50);
    let start = r.i,
      right = false;
    function cell() {
      const text = r.s.slice(start, r.i).trim();
      if (!text) return;
      const c = new Reader(text);
      if (text[0] !== "\\" || c.cmd() !== "textbf") unsupported();
      const label = c.arg();
      let value = text.slice(c.i).trim();
      if (!label.endsWith(":") && !/^:|^\{:/.test(value)) unsupported();
      if (value.startsWith("{:")) {
        value = c.arg();
        c.skip();
        if (c.i !== text.length) unsupported();
      }
      category(
        right ? "right" : "left",
        label.replace(/:$/, ""),
        value.replace(/^:\s*/, ""),
      );
    }
    while (r.i < r.s.length) {
      if (r.s.startsWith("\\end{" + env + "}", r.i)) {
        if (right) cell();
        else if (r.s.slice(start, r.i).trim()) unsupported();
        r.i += env.length + 6;
        section!.entries.sort(
          (a, b) => Number(a.column === "right") - Number(b.column === "right"),
        );
        return;
      }
      if (r.s[r.i] === "&" || r.s.startsWith("\\\\", r.i)) {
        if (right !== (r.s[r.i] === "\\")) unsupported();
        cell();
        r.i += right ? 2 : 1;
        start = r.i;
        right = !right;
      } else if (r.s[r.i] === "{") r.arg();
      else if (r.s[r.i] === "\\") r.cmd();
      else r.i++;
    }
    unsupported();
  }
  while (r.i < r.s.length) {
    r.skip();
    if (r.i >= r.s.length) break;
    if (r.s[r.i] !== "\\") {
      warnings.add("Unrecognized content near " + r.s.slice(r.i, r.i + 35));
      while (r.i < r.s.length && r.s[r.i] !== "\\") r.i++;
      continue;
    }
    const k = r.cmd();
    if (k === "section") {
      section = S("", "heading");
      section.title = read(r.arg());
      doc.sections.push(section);
      entry = undefined;
      inList = false;
    } else if (k === "resumeSubheading" || k === "resumeSubSubheading") {
      const e = add(E(k === "resumeSubheading" ? "heading" : "position"));
      for (let i = 0; i < (e.kind === "heading" ? 4 : 2); i++)
        e.fields[i] = read(r.arg());
    } else if (k === "resumeProjectHeading") {
      const e = add(E("project")),
        parts = split(r.arg());
      const a = read(parts.shift()!);
      e.url = peel(a, "link")?.url ?? "";
      peel(a, "bold");
      if (parts.length) {
        const last = read(parts.at(-1)!);
        if (
          last.text === "Repository" &&
          last.marks.some((m) => m.style === "link")
        ) {
          e.repo = peel(last, "link")?.url ?? "";
          parts.pop();
        }
      }
      const tech = read(parts.join(" | "));
      peel(tech, "italic");
      e.fields.splice(0, 3, a, tech, read(r.arg()));
    } else if (k === "resumeItemListStart") inList = true;
    else if (k === "resumeItemListEnd") inList = false;
    else if (k === "resumeItem" || k === "resumeSubItem") {
      const f = read(r.arg());
      if (k === "resumeSubItem") f.sub = true;
      if (inList && entry) entry.bullets.push(f);
      else add(E("item")).fields[0] = f;
    } else if (k === "small") {
      const rows = new Reader(
        r
          .arg()
          .trim()
          .replace(/^\\item\s*/, ""),
      );
      const content = rows.arg().trim();
      if (content.startsWith("\\resumeSkillColumns")) {
        rows.skip();
        if (rows.i !== rows.s.length) unsupported();
        const block = new Reader(content);
        if (block.cmd() !== "resumeSkillColumns") unsupported();
        boxes(block.arg());
        if (block.i !== content.length) unsupported();
        continue;
      }
      if (content.includes("\\begin{")) unsupported();
      const skills = new Reader(content);
      while (skills.i < skills.s.length) {
        skills.skip();
        if (skills.i === skills.s.length) break;
        if (skills.s[skills.i] !== "\\" || skills.cmd() !== "textbf") {
          warnings.add("Unsupported skill row. Use bold category names.");
          break;
        }
        const e = add(E("skill"));
        e.fields[0] = read(skills.arg());
        e.fields[1] = read(skills.arg().replace(/^:\s*/, ""));
        skills.skip();
        if (skills.s.startsWith("\\\\", skills.i)) skills.i += 2;
      }
    } else if (k === "begin" || k === "end") {
      const env = r.arg();
      if (k === "begin" && ["tabular", "tabularx"].includes(env)) {
        table(env);
        continue;
      }
      if (/^(?:tabular|multicol|minipage|paracol|longtable|columns)/.test(env))
        unsupported();
      if (env !== "itemize") warnings.add("Unsupported environment: " + env);
      if (r.s[r.i] === "[")
        r.i += r.s.slice(r.i).match(/^\[[^\]]*\]/)?.[0].length ?? 0;
    } else if (
      !["resumeSubHeadingListStart", "resumeSubHeadingListEnd"].includes(k)
    )
      warnings.add("Unsupported command: \\" + k);
  }
  if (
    doc.sections.some(
      (s) => s.layout && (warnings.size || s.entries.some((e) => !e.column)),
    )
  )
    unsupported();
  return { doc: resume.parse(doc), warnings: [...warnings] };
}
