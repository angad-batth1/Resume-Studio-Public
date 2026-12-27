// Only the native consent dialog starts "install". "check" never uses the network.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, renameSync,
  rmSync, lstatSync, readdirSync, chmodSync } from "node:fs";

const [mode, root] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(new URL("./runtime.json", import.meta.url)));
const hash = (data, expected) => createHash(expected.length === 128 ? "sha512" : "sha256")
  .update(data).digest("hex") === expected;
function matches(file, digest) {
  try { return lstatSync(file).isFile() && hash(readFileSync(file), digest); }
  catch { return false; }
}
function verify(dir) {
  const tex = join(dir, "TeX");
  if (!lstatSync(dir).isDirectory() || !lstatSync(tex).isDirectory() ||
      !matches(join(dir, "tectonic"), plan.engine) ||
      !(lstatSync(join(dir, "tectonic")).mode & 0o100) ||
      readdirSync(tex).length !== Object.keys(plan.assets).length + 1 ||
      !lstatSync(join(tex, "SHA256SUM")).isFile() ||
      readFileSync(join(tex, "SHA256SUM"), "utf8") !== plan.bundle + "\n")
    throw Error("Invalid runtime");
  for (const [name, [,, digest]] of Object.entries(plan.assets))
    if (!matches(join(tex, name), digest)) throw Error(name);
}
function install() {
  const cache = join(root, "downloads");
  mkdirSync(cache, {recursive:true, mode:0o700});
  const stage = mkdtempSync(join(root, "stage-"));
  const tex = join(stage, "TeX");
  mkdirSync(tex);
  const maps = {};
  try {
    let count = 0;
    for (const [pkg, [url, digest]] of Object.entries(plan.archives)) {
      const archive = join(cache, basename(url));
      if (!matches(archive, digest)) {
        if (!url.startsWith("https://github.com/tectonic-typesetting/tectonic/releases/download/") &&
            !url.startsWith("https://ftp.math.utah.edu/pub/tex/historic/systems/texlive/2022/tlnet-final/archive/"))
          throw Error("Unexpected origin");
        const part = join(stage, "partial");
        execFileSync("/usr/bin/curl", ["-qfsS", "--proto", "=https", "--connect-timeout", "15",
          "--max-time", "180", "--retry", "2", "--max-filesize", "64000000",
          ...(pkg === "engine" ? ["-L", "--max-redirs", "2"] : []), "-o", part, url]);
        if (!matches(part, digest)) throw Error("Checksum failed for " + pkg);
        renameSync(part, archive);
      }
      const members = Object.entries(plan.assets).filter(([name,[key]]) =>
        key === pkg && name !== "pdfglyphlist.txt");
      const fragments = Object.entries(plan.maps).filter(([, [key]]) => key === pkg);
      const paths = [...members, ...fragments].map(([, [,path]]) => path);
      const unpack = mkdtempSync(join(stage, "extract-"));
      execFileSync("/usr/bin/tar", ["-xf", archive, "-C", unpack,
        ...(pkg === "engine" ? ["tectonic"] : paths)]);
      if (pkg === "engine") renameSync(join(unpack,"tectonic"), join(stage,"tectonic"));
      for (const [name,[,path]] of members) renameSync(join(unpack,path), join(tex,name));
      for (const [name,[,path]] of fragments) maps[name] = readFileSync(join(unpack,path));
      rmSync(unpack,{recursive:true});
      console.log(++count);
    }
    for (const [name, data] of Object.entries(plan.generated))
      writeFileSync(join(tex,name), Buffer.from(data,"base64"));
    writeFileSync(join(tex,"pdfglyphlist.txt"), readFileSync(join(tex,"glyphlist.txt")));
    writeFileSync(join(tex,"pdftex.map"), Buffer.concat(Object.keys(maps).sort()
      .flatMap((key,i) => i ? [Buffer.from("\n"), maps[key]] : [maps[key]])));
    writeFileSync(join(tex,"SHA256SUM"), plan.bundle + "\n");
    chmodSync(join(stage,"tectonic"),0o700);
    verify(stage);
    const target = join(root,"current");
    try { renameSync(target, join(stage,"obsolete")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    renameSync(stage,target);
    rmSync(join(target,"obsolete"), {recursive:true,force:true});
    rmSync(cache,{recursive:true,force:true});
  } finally { rmSync(stage,{recursive:true,force:true}); }
}
if (mode === "install") install();
verify(join(root,"current"));
