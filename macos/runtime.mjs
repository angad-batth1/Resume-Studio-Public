// Build-time only. Copy native code, resolve links, then sign from the inside out.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

const run = (tool, ...args) =>
  execFileSync(tool, args, { encoding: "utf8" }).trim();
const system = (path) => /^\/(System\/Library|usr\/lib)\//.test(path);
const links = (path) =>
  run(
    "otool",
    "-arch",
    process.arch === "arm64" ? "arm64" : "x86_64",
    "-L",
    path,
  )
    .split("\n")
    .slice(path.endsWith(".dylib") ? 2 : 1)
    .map((line) => line.trim().split(" (compatibility")[0])
    .filter((path) => !system(path));

export function bundleRuntime(contents, tectonic) {
  const bin = join(contents, "MacOS");
  const libs = join(contents, "Frameworks");
  const resources = join(contents, "Resources");
  const licenses = join(resources, "Licenses");
  mkdirSync(libs);
  if (!existsSync(`macos/licenses/node-${process.version}-LICENSE`))
    throw Error(
      `Add the upstream Node.js ${process.version} LICENSE to macos/licenses before packaging.`,
    );
  for (const file of ["FTL.TXT", `node-${process.version}-LICENSE`])
    copyFileSync(join("macos/licenses", file), join(licenses, file));
  for (const pkg of [
    "react",
    "react-dom",
    "scheduler",
    "zod",
    "lucide-react",
    "pdfjs-dist",
    "tslib",
    "@dnd-kit/core",
    "@dnd-kit/sortable",
    "@dnd-kit/utilities",
    "@dnd-kit/accessibility",
  ]) {
    copyFileSync(
      join("node_modules", pkg, pkg === "tslib" ? "LICENSE.txt" : "LICENSE"),
      join(licenses, pkg.replace("/", "-") + ".txt"),
    );
  }
  const sources = new Map();
  const versions = new Set();
  function copy(source, target) {
    const real = realpathSync(source);
    if (sources.has(target)) {
      if (sources.get(target) !== real)
        throw Error("Conflicting libraries for " + target);
      return;
    }
    sources.set(target, real);
    const library = target.endsWith(".dylib");
    const edits = library ? ["-id", "@rpath/" + basename(target)] : [];
    if (target !== join(bin, "node")) {
      const root = dirname(dirname(real));
      const pkg = basename(dirname(root));
      versions.add(pkg + " " + basename(root));
      for (const file of readdirSync(root).filter((n) =>
        /^(licen[sc]e|copying|lgpl)/i.test(n),
      ))
        copyFileSync(join(root, file), join(licenses, pkg + "-" + file));
    }
    copyFileSync(real, target);
    chmodSync(target, 0o755);
    for (const link of links(real)) {
      const name = basename(link);
      const dep = /^@(loader_path|rpath)\//.test(link)
        ? join(dirname(real), name)
        : link;
      copy(dep, join(libs, name));
      const local =
        (library ? "@loader_path/" : "@executable_path/../Frameworks/") + name;
      if (local !== link) edits.push("-change", link, local);
    }
    if (edits.length) run("install_name_tool", ...edits, target);
    if (
      links(target).some(
        (path) =>
          !path.startsWith("@loader_path/") &&
          !path.startsWith("@executable_path/../Frameworks/"),
      )
    )
      throw Error("Unresolved library in " + target);
    run("codesign", "--force", "--sign", "-", target);
  }
  copy(process.execPath, join(bin, "node"));
  copy(tectonic, join(bin, "tectonic"));
  writeFileSync(
    join(licenses, "Runtime.txt"),
    [
      "Local build for this Mac. Native load paths relocated and binaries ad-hoc signed.",
      "Node.js " + process.version,
      ...versions,
      "GLib and GNU libintl use LGPL-2.1-or-later. See glib-LGPL-2.1-or-later.txt.",
      "Portions of this software are copyright © The FreeType Project (www.freetype.org). All rights reserved.",
      "TeX packages, patterns and fonts retain their individual licenses. Review before redistribution.",
    ].join("\n") + "\n",
  );
  bundleTeX(resources);
}

// Take only indexed resources from the warmed default bundle. Never copy
// preferences, generated formats, temporary projects or the general cache.
function bundleTeX(resources) {
  const cache =
    process.env.TECTONIC_CACHE_DIR ||
    join(homedir(), "Library/Caches/TectonicProject.Tectonic");
  const bundles = join(cache, "bundles");
  const hashFile = readdirSync(join(bundles, "hashes")).find((n) =>
    n.endsWith("default_bundle_v33.tar"),
  );
  if (!hashFile) throw Error("Run npm run setup:tex with Tectonic 0.17 first.");
  const hash = readFileSync(join(bundles, "hashes", hashFile), "utf8").trim();
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error("Invalid TeX bundle digest");
  const source = join(bundles, "data", hash);
  const sizes = new Map(
    readFileSync(source + ".index", "utf8")
      .split("\n")
      .map((line) => {
        const [name, , size] = line.split(" ");
        return [name, Number(size)];
      }),
  );
  const tex = join(resources, "TeX");
  mkdirSync(tex);
  const digest = createHash("sha256");
  for (const name of readdirSync(source).sort()) {
    if (!sizes.has(name) || name === "SHA256SUM") continue;
    const path = join(source, name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size !== sizes.get(name))
      throw Error("Invalid TeX resource " + name);
    const bytes = readFileSync(path);
    digest.update(name + "\0").update(bytes);
    writeFileSync(join(tex, name), bytes);
  }
  // Tectonic keys regenerated formats by the bundle digest.
  writeFileSync(join(tex, "SHA256SUM"), digest.digest("hex") + "\n");
}
