import { useState, useEffect, type ReactNode } from "react";
import {
  GraduationCap,
  BriefcaseBusiness,
  Users,
  CodeXml,
  FolderOpen,
  UserRound,
  List,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronRight,
  Plus,
  Link,
  SlidersHorizontal,
  RotateCcw,
  Pencil,
  FileText,
} from "lucide-react";
import { Menu, Text, Sort, type Save } from "./ui";
import {
  uid,
  widths,
  supportsColumns,
  skillColumns,
  setColumns,
  E,
  S,
  F,
  kinds,
  defaults,
  type Doc,
  type Entry,
  type Kind,
  type Section,
} from "./model";

const names = {
  heading: "Four-field heading",
  position: "Nested position",
  project: "Project",
  skill: "Skill category",
  item: "List item",
};
function icon(s: Section) {
  const title = s.title.text.toLowerCase();
  return title.includes("educat")
    ? GraduationCap
    : title.includes("leader")
      ? Users
      : s.kind === "project"
        ? FolderOpen
        : s.kind === "skill"
          ? CodeXml
          : s.kind === "heading"
            ? BriefcaseBusiness
            : List;
}
function Url({
  label,
  value,
  update,
}: {
  label: string;
  value: string;
  update: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <input
        aria-label={label}
        type="url"
        maxLength={2048}
        placeholder="https://"
        value={value}
        onChange={(e) => update(e.target.value)}
      />
    </label>
  );
}
function Details({ e, s, save }: { e: Entry; s: Section; save: Save }) {
  const [links, show] = useState(!!(e.url || e.repo));
  const edu = /education/i.test(s.title.text);
  const labels = {
    heading: [
      edu ? "Institution · top left" : "Organization / role · top left",
      "Dates / location · top right",
      edu ? "Program · bottom left" : "Position · bottom left",
      "Location / dates · bottom right",
    ],
    project: ["Project name", "Technologies", "Dates"],
    skill: ["Category", "Skills"],
    position: ["Position", "Dates"],
    item: ["Text"],
  }[e.kind];
  function add(prefix = "") {
    const f = F(prefix);
    e.bullets.push(f);
    save();
    requestAnimationFrame(() => document.getElementById(f.id)?.focus());
  }
  return (
    <div className={"details " + e.kind}>
      <div className="grid">
        {labels.map((l, i) => (
          <Text key={l} label={l} f={e.fields[i]} save={save} />
        ))}
      </div>
      {e.kind === "project" && (
        <>
          <button className="small" onClick={() => show(!links)}>
            <Link />
            Project links {links ? <ChevronDown /> : <ChevronRight />}
          </button>
          {links && (
            <div className="grid">
              <Url
                label="Project URL"
                value={e.url}
                update={(v) => {
                  e.url = v;
                  save(e.id + "url");
                }}
              />
              <Url
                label="Repository URL"
                value={e.repo}
                update={(v) => {
                  e.repo = v;
                  save(e.id + "repo");
                }}
              />
            </div>
          )}
        </>
      )}
      {!["skill", "item"].includes(e.kind) && (
        <>
          <div className="label">Bullet points</div>
          <Sort
            items={e.bullets}
            save={save}
            render={(f, h, actions, i) => (
              <div className="bullet">
                {h}
                <Text bullet f={f} label={"Bullet " + (i + 1)} save={save} />
                {actions()}
              </div>
            )}
          />
          <div className="flex">
            <button className="add" onClick={() => add()}>
              <Plus />
              Add bullet
            </button>
            {edu && (
              <>
                <button className="small" onClick={() => add("Coursework: ")}>
                  + Coursework
                </button>
                <button className="small" onClick={() => add("Awards: ")}>
                  + Awards
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
const layoutLabels = {
  font: ["Font size", 10, 12, 1, "pt"],
  name: ["Name size", 14, 40, 0.01, "pt"],
  horizontal: ["Horizontal margin", 0.2, 1.5, 0.05, "in"],
  vertical: ["Vertical margin", 0.2, 1.5, 0.05, "in"],
  section: ["Section spacing", -10, 20, 0.5, "pt"],
  entry: ["Entry spacing", -12, 15, 0.5, "pt"],
  bullet: ["Bullet spacing", -6, 15, 0.5, "pt"],
  line: ["Line spacing", 0.8, 2, 0.05, "×"],
} as const;
function Layout({ d, save }: { d: Doc; save: Save }) {
  return (
    <div className="layout">
      <h3>Jake’s Resume</h3>
      <p>Letter · 8.5 × 11 in</p>
      {(Object.keys(layoutLabels) as (keyof typeof defaults)[]).map((k) => {
        const [label, min, max, step, unit] = layoutLabels[k];
        return (
          <label key={k}>
            {label}
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={d.layout[k]}
              onChange={(e) => {
                Object.assign(d.layout, { [k]: Number(e.target.value) });
                save(k);
              }}
            />
            <span>
              {d.layout[k]} {unit}
            </span>
          </label>
        );
      })}
      <button
        className="outline"
        onClick={() => {
          d.layout = { ...defaults };
          save();
        }}
      >
        <RotateCcw /> Reset to original template
      </button>
    </div>
  );
}

export function Editor({
  d,
  save,
  target,
}: {
  d: Doc;
  save: Save;
  target?: { id: string };
}) {
  const project = d.sections.find((s) => s.kind === "project") ?? d.sections[0];
  const [layout, set] = useState(false),
    [open, expand] = useState<Record<string, boolean>>({
      [project?.id]: true,
      [project?.entries[0]?.id]: true,
      personal: !project || !d.name.text,
    });
  const [renaming, rename] = useState("");
  function toggle(id: string) {
    expand({ ...open, [id]: !open[id] });
  }
  useEffect(() => {
    if (!target) return;
    const id = target.id,
      visible: Record<string, boolean> = {};
    set(false);
    if (d.name.id === id || d.contacts.some((c) => c.label.id === id))
      visible.personal = true;
    for (const s of d.sections) {
      if (s.title.id === id) {
        visible[s.id] = true;
        rename(s.id);
      }
      for (const e of s.entries)
        if ([...e.fields, ...e.bullets].some((f) => f.id === id))
          visible[s.id] = visible[e.id] = true;
    }
    expand((old) => ({ ...old, ...visible }));
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    });
  }, [target]);
  function addSection(kind: Kind) {
    const title = prompt("Section title");
    if (!title?.trim()) return;
    const s = S(title, kind);
    d.sections.push(s);
    addEntry(s, kind);
  }
  function addEntry(s: Section, kind: Kind, index = s.entries.length) {
    const e = E(kind);
    if (s.layout && kind === "skill") e.column = "right";
    s.entries.splice(index, 0, e);
    expand({ ...open, [s.id]: true, [e.id]: true });
    save();
    requestAnimationFrame(() =>
      document.getElementById(e.fields[0].id)?.focus(),
    );
  }
  function options(fn: (k: Kind) => void): ReactNode {
    return kinds.map((k) => (
      <button key={k} onClick={() => fn(k)}>
        {names[k]}
      </button>
    ));
  }
  function arrow(id: string) {
    return open[id] ? <ChevronDown /> : <ChevronRight />;
  }
  return (
    <section className="editor">
      <div className="bar tabs">
        <button
          aria-pressed={!layout}
          className={!layout ? "active" : ""}
          onClick={() => set(false)}
        >
          <FileText />
          Content
        </button>
        <button
          aria-pressed={layout}
          className={layout ? "active" : ""}
          onClick={() => set(true)}
        >
          <SlidersHorizontal />
          Layout
        </button>
        {!layout && (
          <Menu
            label="Add section"
            cls="small"
            face={
              <>
                <Plus />
                Add section
              </>
            }
          >
            <strong>Choose a layout</strong>
            {options(addSection)}
          </Menu>
        )}
      </div>
      <div className="scroll" key={String(layout)}>
        {layout ? (
          <Layout d={d} save={save} />
        ) : (
          <>
            <div className="group">
              <div className="row personal">
                <button
                  className="headingButton"
                  aria-expanded={!!open.personal}
                  onClick={() => toggle("personal")}
                >
                  <UserRound />
                  Personal information
                  <span className="summary">{d.name.text}</span>
                  {arrow("personal")}
                </button>
              </div>
              {open.personal && (
                <div className="personalBody">
                  <Text f={d.name} label="Full name" save={save} />
                  <Sort
                    items={d.contacts}
                    save={save}
                    render={(c, h, actions) => {
                      const email = c.url.startsWith("mailto:");
                      const label = email
                        ? "Email"
                        : /^[+()0-9 -]+$/.test(c.label.text)
                          ? "Phone"
                          : "Display text";

                      return (
                        <div className="contact">
                          {h}
                          <div className="grid">
                            <Text f={c.label} label={label} save={save} />
                            <Url
                              value={c.url}
                              label="Link (optional)"
                              update={(v) => {
                                c.url = v;
                                save(c.id);
                              }}
                            />
                          </div>
                          {actions(
                            <button
                              onClick={() => {
                                c.underline = !c.underline;
                                save();
                              }}
                            >
                              {c.underline ? "Remove underline" : "Underline"}
                            </button>,
                          )}
                        </div>
                      );
                    }}
                  />
                  <button
                    className="add"
                    onClick={() => {
                      d.contacts.push({
                        id: uid(),
                        label: F(),
                        url: "",
                        underline: true,
                      });
                      save();
                    }}
                  >
                    <Plus />
                    Add contact
                  </button>
                </div>
              )}
            </div>
            <Sort
              items={d.sections}
              save={save}
              render={(s, h, actions) => {
                const Icon = icon(s);
                return (
                  <div className={"group " + (open[s.id] ? "opened" : "")}>
                    <div className="row">
                      {h}
                      <button
                        className="headingButton"
                        aria-expanded={!!open[s.id]}
                        onClick={() => toggle(s.id)}
                      >
                        <Icon />
                        <b>{s.title.text || "Untitled section"}</b>
                        <span className="count">{s.entries.length}</span>
                      </button>
                      {s.hidden && (
                        <button
                          title="Show section"
                          onClick={() => {
                            s.hidden = false;
                            save();
                          }}
                        >
                          <EyeOff />
                        </button>
                      )}
                      {actions(
                        <>
                          <button
                            onClick={() => {
                              rename(renaming === s.id ? "" : s.id);
                              expand({ ...open, [s.id]: true });
                              requestAnimationFrame(() =>
                                document.getElementById(s.title.id)?.focus(),
                              );
                            }}
                          >
                            <Pencil />
                            Rename
                          </button>
                          <button
                            onClick={() => {
                              s.hidden = !s.hidden;
                              save();
                            }}
                          >
                            {s.hidden ? <Eye /> : <EyeOff />}
                            {s.hidden ? "Show" : "Hide"}
                          </button>
                        </>,
                      )}
                      <button
                        title="Toggle section"
                        onClick={() => toggle(s.id)}
                      >
                        {arrow(s.id)}
                      </button>
                    </div>
                    {open[s.id] && (
                      <div className="entries">
                        {renaming === s.id && (
                          <div className="flex">
                            <Text
                              label="Section title"
                              f={s.title}
                              save={save}
                            />
                            <button onClick={() => rename("")}>Done</button>
                          </div>
                        )}
                        {supportsColumns(s) && (
                          <div className="skillLayout">
                            <label>
                              Layout{" "}
                              <select
                                aria-label="Skills layout"
                                value={s.layout?.columns ?? 1}
                                onChange={(event) => {
                                  setColumns(
                                    s,
                                    event.target.value === "2" ? 2 : 1,
                                  );
                                  save();
                                }}
                              >
                                <option value="1">Single Column</option>
                                <option value="2">Two Columns</option>
                              </select>
                            </label>
                            {s.layout?.columns === 2 && (
                              <label>
                                Widths{" "}
                                <select
                                  aria-label="Column widths"
                                  value={s.layout.left}
                                  onChange={(event) => {
                                    s.layout!.left =
                                      widths[event.target.selectedIndex];
                                    save();
                                  }}
                                >
                                  {widths.map((w) => (
                                    <option key={w} value={w}>
                                      {w} / {100 - w}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                          </div>
                        )}
                        {supportsColumns(s) && s.layout?.columns === 2 ? (
                          <SkillColumns s={s} save={save} />
                        ) : (
                          <>
                            <Sort
                              items={s.entries}
                              save={save}
                              render={(e, drag, more, index) => (
                                <div className="entry">
                                  <div className="row">
                                    {drag}
                                    <button
                                      className="entryTitle"
                                      aria-expanded={!!open[e.id]}
                                      onClick={() => toggle(e.id)}
                                    >
                                      {arrow(e.id)}
                                      <b>{e.fields[0].text || names[e.kind]}</b>
                                    </button>
                                    {more(
                                      e.kind === "heading" && (
                                        <button
                                          onClick={() =>
                                            addEntry(s, "position", index + 1)
                                          }
                                        >
                                          <Plus />
                                          Add nested position
                                        </button>
                                      ),
                                    )}
                                  </div>
                                  {open[e.id] && (
                                    <Details e={e} s={s} save={save} />
                                  )}
                                </div>
                              )}
                            />
                            <div className="flex">
                              <button
                                className="add"
                                onClick={() => addEntry(s, s.kind)}
                              >
                                <Plus />
                                Add{" "}
                                {s.kind === "heading"
                                  ? "entry"
                                  : names[s.kind].toLowerCase()}
                              </button>
                              <Menu
                                label="Other layouts"
                                face={<ChevronDown />}
                              >
                                {options((k) => addEntry(s, k))}
                              </Menu>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}

function SkillColumns({ s, save }: { s: Section; save: Save }) {
  const groups = skillColumns(s);
  // Sort mutates its array. Commit both lists together as one undoable edit.
  function commit(focus?: Entry) {
    setColumns(s, 2, groups);
    save();
    if (focus)
      requestAnimationFrame(() =>
        document.getElementById(focus.fields[0].id)?.focus(),
      );
  }
  return (
    <div className="skillColumns">
      {(["left", "right"] as const).map((side) => {
        const other = side === "left" ? "right" : "left";
        const items = groups[side];
        return (
          <section key={side} aria-label={side + " column"}>
            <div className="label">
              {side === "left" ? "Left" : "Right"} column
            </div>
            <Sort
              items={items}
              save={() => commit()}
              render={(e, drag, more, i) => (
                <div className="entry">
                  <div className="row">
                    {drag}
                    <b>{e.fields[0].text || "Skill category"}</b>
                    {more(
                      <button
                        onClick={() => {
                          items.splice(i, 1);
                          groups[other].push(e);
                          commit(e);
                        }}
                      >
                        Move to {other} column
                      </button>,
                    )}
                  </div>
                  <Details e={e} s={s} save={save} />
                </div>
              )}
            />
            <button
              className="add"
              onClick={() => {
                const e = E("skill");
                items.push(e);
                commit(e);
              }}
            >
              <Plus />
              Add category
            </button>
          </section>
        );
      })}
    </div>
  );
}
