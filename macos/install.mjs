// Keep the installed bundle directory in place so existing Dock bookmarks survive.
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { prepareLibrary } from "./migrate.mjs";
import { homedir } from "node:os";
import { resolve, join } from "node:path";

if (process.platform !== "darwin") throw Error("Run on macOS.");
const source = resolve("Resume Studio.app");
const target = "/Applications/Resume Studio Public.app";
const run = (tool, ...args) =>
  execFileSync("/usr/bin/" + tool, args, { encoding: "utf8" }).trim();
function check(app) {
  if (
    lstatSync(app).isSymbolicLink() ||
    run(
      "plutil",
      "-extract",
      "CFBundleIdentifier",
      "raw",
      join(app, "Contents/Info.plist"),
    ) !== "local.resumestudio.public.launcher"
  )
    throw Error("Unexpected application at " + app);
  run("codesign", "--verify", "--deep", "--strict", app);
}
check(source);
function requireStopped() {
  if (
    spawnSync("/usr/bin/pgrep", ["-x", "ResumeStudio"]).status !== 1 ||
    spawnSync("/usr/sbin/lsof", ["-nP", "-iTCP:4187", "-sTCP:LISTEN"])
      .status !== 1
  )
    throw Error(
      "Quit Resume Studio and stop the development server before installing.",
    );
}
requireStopped();
const support = join(homedir(), "Library/Application Support/Resume Studio Public");
const backups = join(support, "Backups");
const config = (app) =>
  JSON.parse(readFileSync(join(app, "Contents/Resources/config.json"), "utf8"));
if (config(source).project || !existsSync(join(source, "Contents/MacOS/node")))
  throw Error("Build the standalone app first.");
let update = false;
if (existsSync(target)) {
  check(target);
  const legacy = config(target).project;
  update = !legacy;
  if (
    legacy &&
    !existsSync(join(support, "data")) &&
    realpathSync(legacy) !== realpathSync(".")
  )
    throw Error(
      "Install from the project used by the previous application to migrate its library.",
    );
}
mkdirSync(backups, { recursive: true, mode: 0o700 });
const stage = mkdtempSync(join(backups, "install-" + Date.now() + "-"));
const incoming = join(stage, "Resume Studio.app");
const previous = join(stage, "Previous.app.backup");
run("ditto", source, incoming);
check(incoming);
requireStopped();
console.log(prepareLibrary(resolve("data"), support, stage, update));
requireStopped();
if (existsSync(target)) {
  mkdirSync(previous);
  renameSync(join(target, "Contents"), join(previous, "Contents"));
  try {
    renameSync(join(incoming, "Contents"), join(target, "Contents"));
    check(target);
  } catch (error) {
    if (existsSync(join(target, "Contents")))
      renameSync(join(target, "Contents"), join(incoming, "Contents"));
    renameSync(join(previous, "Contents"), join(target, "Contents"));
    throw error;
  }
  rmSync(incoming, { recursive: true });
  console.log("Previous version saved in", previous);
} else {
  renameSync(incoming, target);
}
run("touch", target);
console.log("Installed", target);
