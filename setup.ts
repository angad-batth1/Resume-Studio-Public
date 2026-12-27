import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blank, S, E, F } from "./src/model.ts";
import { generate } from "./src/latex.ts";

const beta = process.argv.includes("--beta");
const [contents, cache] = process.argv.slice(2).filter(arg => arg !== "--beta");
const cwd = mkdtempSync(join(tmpdir(), "studio-setup-"));
try {
  const doc = blank("Setup");
  doc.name.text = "Setup";
  const section = S("Section", "heading");
  const entry = E("heading");
  entry.fields = [F("Bold"), F("Right"), F("Italic"), F("Location")];
  const sample = F("Bold Italic");
  sample.marks = [
    { from: 0, to: 8, style: "bold" },
    { from: 5, to: 11, style: "italic" },
  ];
  entry.bullets.push(sample);
  entry.fields[1] = sample;
  doc.bold = true;
  section.title = sample;
  const project = E("project");
  project.fields[0] = sample;
  project.fields[1] = F("Tools");
  doc.contacts = [
    {
      label: F("Contact"),
      url: "mailto:test@example.com",
      id: crypto.randomUUID(),
      underline: true,
    },
    { label: F("Phone"), url: "", id: crypto.randomUUID(), underline: false },
  ];
  section.entries.push(project);
  section.entries.push(entry);
  doc.sections.push(section);
  for (const font of [10, 11, 12] as const) {
    doc.layout.font = font;
    writeFileSync(join(cwd, "setup.tex"), generate(doc));
    execFileSync(
      contents ? join(contents, beta ? "tectonic" : "MacOS/tectonic") : "tectonic",
      [
        "--untrusted",
        ...(contents
          ? ["--only-cached", "--bundle", join(contents, beta ? "TeX" : "Resources/TeX")]
          : []),
        "setup.tex",
      ],
      {
        env: contents
          ? { PATH: "/usr/bin:/bin", HOME: cwd, TECTONIC_CACHE_DIR: cache }
          : process.env,
        cwd,
        stdio: "inherit",
      },
    );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
