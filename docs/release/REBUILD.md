# Rebuild the compiler and exercise replacement

Check the ZIP against Contents/Resources/Licenses/Sources.sha256 inside the matching app. Extract to a fresh directory on Apple Silicon without spaces or commas in its path. Run commands from that directory. These are developer instructions. The app needs no build tools.

Use Apple Command Line Tools, Python 3.13, Cargo and rustc 1.94.0 for aarch64-apple-darwin, pkgconf 2.3.0 providing pkg-config and CMake 3.31.6 on PATH. The release build uses the pins in project/macos/toolchain.py. An existing matching toolchain works offline.

```sh
shasum -a 256 -c SHA256SUMS
python3 rebuild.py
build/tectonic --version
otool -L build/tectonic
```

The script extracts the five native libraries and tagged compiler, checks registry archives against Cargo.lock and builds offline. The compiler uses the original CLI with external HarfBuzz, CoreText, Graphite2, static ICU data and the Apple SDK. Build paths are normalized. A dated edit omits a shared-only Graphite2 CMake test. Raw link maps and build logs can contain local paths. Keep them private.

The 183 inactive registry packages have normalized Cargo manifests only under resolution. Placeholders support Cargo resolution. A different target or feature set needs another dependency review. The 254 compiled registry archives are unchanged under upstream, including option-ext. The actual TECkit and PDF sources are under crates/engine_xetex/xetex and crates/pdf_io/pdf_io in the Tectonic archive.

## Relink with changes

In another fresh extraction run the following commands one at a time. After the first, edit or replace the desired sources in build/engine/tectonic-tectonic-0.17.0/crates, including the embedded TECkit or PDF routines. Preserve interface compatibility. For a native library change, unpack its archive separately, modify and rearchive with one top-level directory before the native stage. For registry changes use a local Cargo path patch and update the lock as appropriate.

```sh
python3 rebuild.py vendor
python3 rebuild.py native compiler
```

The second command builds all objects and relinks from source. Use a fresh extraction to avoid stale objects when repeating. The following optional test uses a writable copy from the matching image in a disposable macOS account with no existing library. Quit other instances. Never modify an installed copy.

```sh
ditto "/Volumes/Resume Studio/Resume Studio.app" "Rebuilt.app"
cp build/tectonic Rebuilt.app/Contents/MacOS/tectonic
codesign --force --sign - --options runtime Rebuilt.app/Contents/MacOS/tectonic
codesign --force --sign - --options runtime Rebuilt.app
codesign --verify --strict --deep Rebuilt.app
Rebuilt.app/Contents/MacOS/ResumeStudio
```

No signing secret is needed for a local rebuild. A replacement changes the app signature and has no Apple notarization or Developer ID guarantee. Keep platform protections enabled.

## Full installer

The project directory contains public sources, package lock, notices and scripts. Run `npm run package:dmg` there using Node 22.17.0 and npm 10.9.2. It retrieves verified public archives and builder tools, including all registry archives for inventory verification. With populated caches use `npm run package:dmg -- --offline`. This separate packaging process uses pristine inputs and generates its own source companion. Timestamps, signatures, linker identifiers and image hashes can change.

Keep the upstream TeX Live runtime, sources and documentation together with supplemental latexchanges.tex. See individual .ins or .dtx instructions for extraction where present. No TeX compilation is needed to reproduce the selected unmodified files. The script project/macos/standalone.py generates the format entry, language configuration, maps and space metric.
