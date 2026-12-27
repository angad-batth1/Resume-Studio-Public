import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { bundleRuntime } from "./runtime.mjs";
import { build } from "esbuild";

if (process.platform !== "darwin") throw Error("Build this launcher on macOS.");
const run = (command, ...args) =>
  execFileSync(command, args, { stdio: "inherit" });
const standalone = process.argv.includes("--standalone");
const tectonic = standalone ? null : execFileSync("/usr/bin/which", ["tectonic"], {
  encoding: "utf8",
}).trim();
const output = resolve("Resume Studio.app");
const work = resolve("tmp/mac-build");
mkdirSync(work, { recursive: true });
const staging = mkdtempSync(join(work, "package-"));
const app = join(staging, "Resume Studio.app");
const contents = join(app, "Contents");
const resources = join(contents, "Resources");
const iconset = join(staging, "ResumeStudio.iconset");
const target =
  (process.arch === "arm64" ? "arm64" : "x86_64") + "-apple-macos15.0";
function compile(source, destination) {
  run(
    "swiftc",
    "-module-cache-path",
    join(work, "modules"),
    "-target",
    target,
    "-O",
    ...(source.endsWith("Launcher.swift") ? ["-parse-as-library"] : []),
    source,
    "-o",
    destination,
  );
}

try {
  mkdirSync(join(contents, "MacOS"), { recursive: true });
  mkdirSync(resources);
  mkdirSync(iconset);
  copyFileSync("macos/Info.plist", join(contents, "Info.plist"));
  copyFileSync("template.txt", join(resources, "template.txt"));
  cpSync("dist", join(resources, "dist"), { recursive: true });
  writeFileSync(join(resources, "config.json"), JSON.stringify({ port: 4187 }));
  mkdirSync(join(resources, "examples"));
  copyFileSync(
    "examples/starter.tex",
    join(resources, "examples/starter.tex"),
  );
  if (standalone) run("python3", "macos/standalone.py", contents);
  else bundleRuntime(contents, tectonic);
  run(
    process.execPath,
    "--import",
    "tsx",
    "setup.ts",
    contents,
    join(staging, "cold-cache"),
  );

  // Keep the bundle one level below template.txt, just like src/latex.ts.
  await build({
    entryPoints: ["macos/service.ts"],
    outfile: join(resources, "backend/service.mjs"),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
  });
  compile("macos/Icon.swift", join(staging, "icon"));
  run(join(staging, "icon"), iconset);
  run(
    "iconutil",
    "-c",
    "icns",
    iconset,
    "-o",
    join(resources, "ResumeStudio.icns"),
  );
  compile("macos/Launcher.swift", join(contents, "MacOS/ResumeStudio"));
  run("plutil", "-lint", join(contents, "Info.plist"));
  run("codesign", "--force", "--sign", "-", ...(standalone ? ["--options", "runtime"] : []), app);
  run("codesign", "--verify", "--deep", "--strict", app);

  if (existsSync(output)) {
    if (!existsSync(join(output, "Contents/MacOS/ResumeStudio")))
      throw Error(
        "Move the existing Resume Studio.app out of the project first.",
      );
    renameSync(output, join(staging, "previous.app"));
  }
  try {
    renameSync(app, output);
  } catch (error) {
    if (existsSync(join(staging, "previous.app")) && !existsSync(output))
      renameSync(join(staging, "previous.app"), output);
    throw error;
  }
  console.log("Created", output);
} finally {
  if (existsSync(output) || !existsSync(join(staging, "previous.app")))
    rmSync(staging, { recursive: true, force: true });
}
