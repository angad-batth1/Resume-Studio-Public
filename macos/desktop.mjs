// Run after package:mac on a logged-in Mac. Keep all edits in a throwaway copy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { once } from "node:events";

const root = mkdtempSync(join(tmpdir(), "Resume Desktop Test "));
const app = join(root, "Desktop Test.app");
const executable = join(app, "Contents/MacOS/ResumeStudio");
const config = join(app, "Contents/Resources/config.json");
const file = join(root, "profile/data/studio.json");
const build = resolve("tmp/mac-build/modules");
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const { port } = server.address();
server.close();
try {
  cpSync("Resume Studio.app", app, { recursive: true });
  const beta = existsSync(join(app,"Contents/Resources/runtime.json"));
  if (beta) {
    // Exercise first-launch checks with the same verified archive cache as test:dmg.
    const runtime = join(root,"Resume Studio Public Runtime/7");
    const resources = join(app,"Contents/Resources");
    const plan = JSON.parse(readFileSync(join(resources,"runtime.json")));
    for (const [url] of Object.values(plan.archives)) {
      const name = url.split("/").pop();
      cpSync(join("tmp/public-inputs",name),join(runtime,"downloads",name));
    }
    execFileSync(process.execPath,[join(resources,"setup.mjs"),"install",runtime]);
  }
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
    "-O",
    "-target",
    (process.arch === "arm64" ? "arm64" : "x86_64") + "-apple-macos15.0",
    "-D",
    "DESKTOP_TEST",
    ...(beta ? ["-D", "BETA"] : []),
    "macos/Launcher.swift",
    "macos/DesktopTest.swift",
    "-o",
    executable,
  ]);
  execFileSync("codesign", ["--force", "--sign", "-", app]);
  for (const pass of ["edit", "reopen"]) {
    const result = execFileSync(executable, [pass], {
      env: { HOME: root, CFFIXED_USER_HOME: root, TMPDIR: root, PATH: "/usr/bin:/bin" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      timeout: 120000,
      killSignal: "SIGKILL",
    });
    assert.match(result, /Desktop checks passed/);
    assert.equal(
      JSON.parse(readFileSync(file)).docs[0].title,
      "Desktop persistence",
    );
    assert.equal(JSON.parse(readFileSync(file)).docs.length, 1);
    assert.equal(readFileSync(join(root, "Export.pdf")).subarray(0, 5).toString(), "%PDF-");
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
