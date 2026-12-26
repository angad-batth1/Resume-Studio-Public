# Resume Studio Public 3.0 · build 4

**Status · local release candidate.** No public download or distribution approval is implied. These identifiers describe the previously tested artifacts. Adding documentation to the repository does not change those bytes.

| Property | Verified scope |
| --- | --- |
| App | Resume Studio Public.app · local.resumestudio.public.launcher |
| CPU and deployment target | arm64 only · macOS 15.0 minimum · tested on macOS 27.0.1 |
| Signing | Ad hoc · no Developer ID or notarization |
| Common runtime | Node.js 22.17.0 arm64, local PDF.js worker and 199 TeX resources from 47 package groups and generated configuration |
| External-Compiler | 236 app files · requires the separately supplied official Tectonic 0.17.0 Apple Silicon executable |
| LOCAL-QA | 237 app files · compiler included · private testing only |
| First run | Fictional Sky Thistledown sample, per-user storage, authenticated IPv4 loopback service on port 4187 |

## SHA-256

Run `shasum -a 256 -c SHA256SUMS` in the complete local release folder. For a single file, run `shasum -a 256 "filename"` and compare all 64 characters against a trusted copy of this table.

| File | SHA-256 |
| --- | --- |
| Resume-Studio-3.0-arm64-External-Compiler.zip | `b8b5542cd0e4b7a89eed70935de43b930ed6f0952795e7374cc8feacfcf12e99` |
| Resume-Studio-3.0-arm64-LOCAL-QA.zip | `94dc0ea445311c9d8a0292fb21927a2894ac3dee26c2bebaa62c4321b8d4ef4a` |
| Rebuild-kit.zip | `eaef8d00762133186d713059ca8632f14582359c8ba24e4e9a560967ae668a64` |
| [Tectonic arm64 archive](https://github.com/tectonic-typesetting/tectonic/releases/tag/tectonic%400.17.0) | `a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667` |
| Extracted upstream tectonic | `b52b5a730e2b0b33087304f7720f649603953f270a6b1c88bb031e1ae01f7f9c` |

Each app ZIP includes File-manifest.csv and a Companion folder. Keep the companion files with the distribution. The local release folder also contains TEST-REPORT.md, LICENSE-REVIEW.md and separate app file manifests. See [dependencies](docs/release/Dependencies.csv), [TeX files](docs/release/TeX-inventory.json) and [Tectonic lockfile review](docs/release/Tectonic-crates.json).

## Build provenance and validation

The local Rebuild-kit.zip contains the tested source variant. In a fresh extraction with npm 10.9.2, Python 3.13.4, Apple Swift 6.1.2 and the recorded macOS toolchain, use `bash macos/release/rebuild.sh --prepare` online, then `bash macos/release/rebuild.sh --offline` with the prepared caches. Those scripts belong to the separate kit. The checkout here uses a different launcher, import validation and local runtime bundler. It still expects an existing native library.

Two fresh builds with the same inputs produced identical ZIPs. Both extracted apps passed strict signature verification and rendered a first thumbnail in isolated homes with external IP traffic denied. The external compiler was prepositioned for that check. The file picker was not manually tested. Native test copies passed first preview, editing, save and reopen. The release run passed 11 document tests and two packaged-service and installer tests. This did not test Gatekeeper acceptance, Intel hardware or the minimum OS itself.

## Before publishing

These artifacts predate the project MIT license and the additional upstream notice in this documentation. Rebuild with the applicable notices, complete the [license review](THIRD-PARTY-NOTICES.md), establish a private reporting channel, review signing and notarization, rerun offline tests and issue new hashes. The bundled compiler has unresolved corresponding-source and license obligations. Do not publish LOCAL-QA. The source export is controlled separately by [RELEASE-FILES.txt](RELEASE-FILES.txt).
