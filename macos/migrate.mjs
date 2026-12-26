import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { readLibrary } from "../src/model.ts";

function manifest(root) {
  const entries = [];
  function visit(name) {
    const path = join(root, name);
    const info = lstatSync(path);
    if (info.isDirectory()) {
      entries.push([name, "directory"]);
      for (const child of readdirSync(path).sort()) visit(join(name, child));
    } else if (info.isFile()) {
      entries.push([
        name,
        createHash("sha256").update(readFileSync(path)).digest("hex"),
      ]);
    } else throw Error("Unexpected link or special file in library: " + name);
  }
  visit(".");
  return JSON.stringify(entries, null, 2);
}

function validate(folder) {
  const file = join(folder, "studio.json");
  if (!lstatSync(folder).isDirectory() || !lstatSync(file).isFile())
    throw Error("Expected a local library in " + folder);
  return readLibrary(JSON.parse(readFileSync(file, "utf8")));
}

// The installer gives each attempt a private backup directory on the same volume.
// Only a verified, complete directory can become live. Never merge two libraries.
export function prepareLibrary(source, support, stage, update) {
  const live = join(support, "data");
  const marker = join(support, "migration.json");
  if (existsSync(live)) {
    validate(live);
    return "Existing Application Support library left unchanged.";
  }
  if (update || existsSync(marker))
    throw Error(
      "Installed library missing. Restore data from a verified backup before updating.",
    );
  const expected = manifest(source);
  const state = validate(source);
  const backup = join(stage, "data");
  const pending = join(stage, "incoming-data");
  for (const path of [backup, pending]) {
    cpSync(source, path, {
      recursive: true,
      preserveTimestamps: true,
      force: false,
      errorOnExist: true,
    });
    chmodSync(path, 0o700);
    if (manifest(path) !== expected)
      throw Error("Library copy verification failed.");
  }
  validate(pending);
  if (manifest(source) !== expected || existsSync(live))
    throw Error(
      "Library changed during migration. Close all editors and retry.",
    );
  writeFileSync(join(stage, "data-sha256.json"), expected, {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
  renameSync(pending, live);
  if (manifest(live) !== expected)
    throw Error("Installed library verification failed.");
  writeFileSync(
    marker,
    JSON.stringify({
      backup,
      revision: state.revision,
      documents: state.docs.length,
      folders: state.folders.length,
    }),
    { flag: "wx", mode: 0o600, flush: true },
  );
  return `Verified ${state.docs.length} documents, ${state.folders.length} folders and all library files. Backup: ${backup}`;
}
