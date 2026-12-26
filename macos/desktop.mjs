// Run after package:mac on a logged-in Mac. Keep all edits in a throwaway copy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { once } from "node:events";
import { parse } from "../src/parser.ts";
import { newMetadata } from "../src/model.ts";

const root = mkdtempSync(join(tmpdir(), "Resume Desktop Test "));
const app = join(root, "Desktop Test.app");
const executable = join(app, "Contents/MacOS/ResumeStudio");
const config = join(app, "Contents/Resources/config.json");
const file = join(root, "data/studio.json");
const build = resolve("tmp/mac-build/modules");
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const { port } = server.address();
server.close();
try {
  cpSync("Resume Studio.app", app, { recursive: true });
  mkdirSync(join(root, "data"));
  const doc = parse(
    readFileSync("examples/starter.tex", "utf8"),
    "Sample",
  ).doc;
  writeFileSync(
    file,
    JSON.stringify({
      version: 2,
      revision: 0,
      active: doc.id,
      docs: [doc],
      metadata: { [doc.id]: newMetadata() },
      folders: [],
    }),
  );
  writeFileSync(
    config,
    JSON.stringify({
      ...JSON.parse(readFileSync(config)),
      port,
    }),
  );
  execFileSync("plutil", [
    "-replace",
    "CFBundleIdentifier",
    "-string",
    "local.resumestudio.desktop-test",
    join(app, "Contents/Info.plist"),
  ]);
  execFileSync("swiftc", [
    "-module-cache-path",
    build,
    "-parse-as-library",
    "-D",
    "DESKTOP_TEST",
    "macos/Launcher.swift",
    "macos/DesktopTest.swift",
    "-o",
    executable,
  ]);
  execFileSync("codesign", ["--force", "--sign", "-", app]);
  for (const pass of ["edit", "reopen"]) {
    const result = execFileSync(executable, [pass], {
      env: { ...process.env, PATH: "/usr/bin:/bin" },
      encoding: "utf8",
      timeout: 40000,
      killSignal: "SIGKILL",
    });
    assert.match(result, /Desktop checks passed/);
    assert.equal(
      JSON.parse(readFileSync(file)).docs[0].title,
      "Desktop persistence",
    );
    await assert.rejects(
      fetch("http://127.0.0.1:" + port + "/api/health", {
        signal: AbortSignal.timeout(1500),
      }),
    );
    console.log(pass, result.trim());
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
