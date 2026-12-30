import { z } from "zod";

const id = z.uuid();
const line = z.string().max(12000);
const url = z.string().max(2048);
const mark = z.object({
  from: z.int().nonnegative(),
  to: z.int().nonnegative(),
  style: z.enum(["bold", "italic", "underline", "link"]),
  url: url.optional(),
});
const field = z
  .object({
    id,
    text: line,
    marks: z.array(mark).max(200),
    sub: z.boolean().optional(),
  })
  .refine(
    (f) => f.marks.every((m) => m.from <= m.to && m.to <= f.text.length),
    "Formatting range outside field",
  );
const contact = z.object({ id, label: field, url, underline: z.boolean() });
export const kinds = [
  "heading",
  "project",
  "position",
  "skill",
  "item",
] as const;
export const widths = [40, 45, 50, 55, 60] as const;
const sectionLayout = z.object({
  columns: z.literal([1, 2]).catch(1),
  left: z.literal(widths).catch(50),
});
const entry = z.object({
  id,
  kind: z.enum(kinds),
  column: z.enum(["left", "right"]).optional().catch(undefined),
  fields: z.array(field).length(4),
  bullets: z.array(field),
  url,
  repo: url,
});
const section = z.object({
  id,
  title: field,
  hidden: z.boolean(),
  kind: z.enum(kinds),
  entries: z.array(entry),
  layout: sectionLayout.optional().catch(undefined),
});
export const defaults = {
  font: 11 as const,
  horizontal: 0.5,
  vertical: 0.5,
  section: -4,
  bullet: -2,
  entry: -7,
  name: 24.88,
  line: 1,
};
export const layout = z.object({
  font: z.union([z.literal(10), z.literal(11), z.literal(12)]),
  horizontal: z.number().min(0.2).max(1.5),
  vertical: z.number().min(0.2).max(1.5),
  section: z.number().min(-10).max(20),
  bullet: z.number().min(-6).max(15),
  entry: z.number().min(-12).max(15),
  name: z.number().min(14).max(40),
  line: z.number().min(0.8).max(2),
});
export const resume = z.object({
  id,
  title: z.string().trim().min(1).max(120),
  name: field,
  small: z.boolean(),
  bold: z.boolean(),
  contacts: z.array(contact),
  sections: z.array(section),
  layout,
});
export type Doc = z.infer<typeof resume>;
export type Field = z.infer<typeof field>;
export type Mark = Field["marks"][number];
export type Section = z.infer<typeof section>;
export type Entry = z.infer<typeof entry>;
export type Kind = Entry["kind"];
export const uid = () => crypto.randomUUID();
export const F = (text = ""): Field => ({ id: uid(), text, marks: [] });
export const E = (kind: Kind): Entry => ({
  id: uid(),
  kind,
  fields: [F(), F(), F(), F()],
  bullets: [],
  url: "",
  repo: "",
});
export const S = (title: string, kind: Kind): Section => ({
  id: uid(),
  title: F(title),
  kind,
  hidden: false,
  entries: [],
});
export const blank = (title: string): Doc => ({
  id: uid(),
  title,
  name: F(),
  bold: false,
  small: false,
  contacts: [],
  sections: [],
  layout: { ...defaults },
});
export function clone<T>(item: T): T {
  return JSON.parse(JSON.stringify(item), (k, v) => (k === "id" ? uid() : v));
}
export function edit(f: Field, text: string) {
  let a = 0,
    b = 0;
  const old = f.text,
    n = Math.min(old.length, text.length);
  while (a < n && old[a] === text[a]) a++;
  while (b < n - a && old.at(-1 - b) === text.at(-1 - b)) b++;
  const delta = text.length - old.length;
  for (const m of f.marks) {
    if (m.from > a) m.from = m.from >= old.length - b ? m.from + delta : a;
    if (m.to > a)
      m.to = m.to >= old.length - b ? m.to + delta : text.length - b;
  }
  f.marks = f.marks.filter((m) => m.from < m.to);
  f.text = text;
}
export function move<T>(xs: T[], i: number, j: number) {
  xs.splice(j, 0, ...xs.splice(i, 1));
}
export function supportsColumns(s: Section) {
  return s.kind === "skill" && s.entries.every((e) => e.kind === "skill");
}

// Entries own their assignment so cloning an entry (or a document) needs no ID remapping.
export function skillColumns(s: Section) {
  const left: Entry[] = [],
    right: Entry[] = [];
  s.entries.forEach((e, i) => {
    const side =
      e.column ?? (i < Math.ceil(s.entries.length / 2) ? "left" : "right");
    (side === "left" ? left : right).push(e);
  });
  return { left, right };
}
export function setColumns(
  s: Section,
  columns: 1 | 2,
  groups = skillColumns(s),
) {
  if (!supportsColumns(s)) return;
  s.layout = { columns, left: s.layout?.left ?? 50 };
  if (columns === 2) {
    const { left, right } = groups;
    left.forEach((e) => (e.column = "left"));
    right.forEach((e) => (e.column = "right"));
    s.entries = left.concat(right);
  }
}
export function travel(past: Doc[], current: Doc, future: Doc[]) {
  const next = past.pop();
  if (!next) return current;
  future.push(current);
  return next;
}
export function ordered(d: Doc) {
  return [
    d.name,
    ...d.contacts.map((c) => c.label),
    ...d.sections
      .filter((s) => !s.hidden)
      .flatMap((s) => [
        s.title,
        ...s.entries.flatMap((e) => [...e.fields, ...e.bullets]),
      ]),
  ];
}
const legacyLibrary = z
  .object({
    version: z.literal(1),
    writeId: id.optional(),
    revision: z.int().nonnegative(),
    active: id,
    docs: z.array(resume).min(1),
  })
  .refine(
    (x) =>
      x.docs.some((d) => d.id === x.active) &&
      new Set(x.docs.map((d) => d.id)).size === x.docs.length,
  );

const timestamp = z.int().min(0).max(8640000000000000);
const folder = z.object({ id, name: z.string().trim().min(1).max(80) });
const metadata = z.object({
  created: timestamp,
  modified: timestamp,
  opened: timestamp.nullable(),
  folder: id.nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
  favourite: z.boolean(),
  archived: z.boolean(),
  trashed: timestamp.nullable(),
});
export type Metadata = z.infer<typeof metadata>;
export const library = z
  .object({
    version: z.literal(2),
    writeId: id.optional(),
    revision: z.int().nonnegative(),
    active: id.nullable(),
    docs: z.array(resume),
    folders: z.array(folder),
    metadata: z.record(id, metadata),
  })
  .refine((x) => {
    const docs = new Set(x.docs.map((d) => d.id));
    const folders = new Set(x.folders.map((f) => f.id));
    return (
      docs.size === x.docs.length &&
      folders.size === x.folders.length &&
      (!x.active || docs.has(x.active)) &&
      Object.keys(x.metadata).length === docs.size &&
      x.docs.every(({ id }) => {
        const m = x.metadata[id];
        return m && (!m.folder || folders.has(m.folder));
      })
    );
  }, "Invalid document or folder references");
export type Library = z.infer<typeof library>;

export function newMetadata(now = Date.now()): Metadata {
  return {
    created: now,
    modified: now,
    opened: null,
    folder: null,
    tags: [],
    favourite: false,
    archived: false,
    trashed: null,
  };
}

export function readLibrary(
  value: unknown,
  created = Date.now(),
  modified = created,
): Library {
  if ((value as { version?: number })?.version !== 1)
    return library.parse(value);
  const old = legacyLibrary.parse(value);
  return {
    ...old,
    version: 2,
    folders: [],
    metadata: Object.fromEntries(
      old.docs.map((d) => [
        d.id,
        {
          ...newMetadata(created),
          modified,
          opened: d.id === old.active ? modified : null,
        },
      ]),
    ),
  };
}

export function blankJake(title: string) {
  const doc = blank(title);
  doc.small = doc.bold = true;
  doc.contacts = Array.from({ length: 4 }, (_, i) => ({
    id: uid(),
    label: F(),
    url: i === 1 ? "mailto:" : "",
    underline: i !== 0,
  }));
  for (const [name, kind] of [
    ["Education", "heading"],
    ["Experience", "heading"],
    ["Projects", "project"],
    ["Technical Skills", "skill"],
  ] as const) {
    const section = S(name, kind);
    const entry = E(kind);
    if (name === "Experience" || name === "Projects") entry.bullets.push(F());
    section.entries.push(entry);
    doc.sections.push(section);
  }
  return doc;
}

export function visible(lib: Library, id: string) {
  const m = lib.metadata[id];
  return m && !m.archived && m.trashed === null;
}
export function patchMeta(
  lib: Library,
  id: string,
  patch: Partial<Metadata>,
): Library {
  return {
    ...lib,
    metadata: { ...lib.metadata, [id]: { ...lib.metadata[id], ...patch } },
  };
}
export function removeFolder(lib: Library, id: string): Library {
  return {
    ...lib,
    folders: lib.folders.filter((f) => f.id !== id),
    metadata: Object.fromEntries(
      Object.entries(lib.metadata).map(([key, m]) => [
        key,
        m.folder === id ? { ...m, folder: null } : m,
      ]),
    ),
  };
}
export function purge(lib: Library, id: string): Library {
  if (lib.metadata[id].trashed === null)
    throw Error("Move the document to Trash first.");
  const metadata = { ...lib.metadata };
  delete metadata[id];
  return {
    ...lib,
    active: lib.active === id ? null : lib.active,
    docs: lib.docs.filter((d) => d.id !== id),
    metadata,
  };
}
