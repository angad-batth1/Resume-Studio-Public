# Resume Studio 3.0 (6) · local macOS release audit

**Distribution on hold.** The installer is for local evaluation. No upload, notarization, publication or installation into Applications has been performed. Approval is still required. The historical build 4 ZIPs have separate hashes and test results.

## Build and repeat the checks

Use a logged-in Apple Silicon Mac with Command Line Tools, Python 3.13 with lzma support, Node.js 22.17.0 and npm. The reference toolchain used macOS 27.0.1, Swift 6.1.2, Python 3.13 and npm 10.9.2. These are builder prerequisites. The app needs only the OS on a supported Mac.

```sh
npm run package:dmg
npm run test:dmg -- release/3.0-build-6/Resume-Studio.dmg
(cd release/3.0-build-6 && shasum -a 256 -c Resume-Studio.dmg.sha256 Resume-Studio-Sources.zip.sha256)
```

The build creates a temporary export from [the allowlist](../../RELEASE-FILES.txt), performs a locked npm install with lifecycle scripts disabled, verifies the upstream archives and runs three cold-cache layout compiles. It checks every bundled Mach-O, signs locally, builds a compressed read-only HFS+ disk image and verifies the mounted payload. It never invokes the local installer or migration command. Subsequent builds use new directories under `release/`. Use the path printed by the command. With the public download caches in `tmp/` populated, run `npm run package:dmg -- --offline`. This reproduces the build process. Volume identifiers, dates and signatures can change the bytes, so use each image's own hash.

The integration test needs free loopback port 4187, disk-image access, a logged-in desktop and macOS sandbox-exec. It mounts read-only, copies the app to temporary storage, ejects the volume and launches the copy with an empty user home. It denies direct access to /Users and outbound IP except localhost. It then runs the embedded service twice in the test home to edit and reopen a synthetic document, request a PDF and render it with sips.

## Build 6 verification

Use the image, companion, two SHA-256 sidecars, App-files.json and Audit directory produced together by the build. The source export precedes disk creation. Final measurements and follow-up checks belong in the release record outside that export.

The launcher and source-built compiler target arm64 macOS 15.0, Node targets 11.0. Every external load command must resolve to an Apple system path. The app contains the fictional Sky Thistledown starter, template, generated port configuration, production code, offline resources and notices. The audit rejects unexpected files, links, extra volume entries, account and machine markers, credential patterns and unapproved runtime dependencies. It verifies the app signature and compares every file hash before and after mounting. The integration test also checks the embedded source digest and the ZIP's internal checksums. An isolated profile on a development Mac cannot establish clean-OS compatibility.

## Local verification record · December 27, 2026

**Distribution remains on hold.** Both checksum sidecars verified. These hashes describe this candidate only. The source ZIP contains the pre-image project snapshot. Final verification notes and checksums were recorded afterward.

```text
ec1c78ef06111b21af94a9ba21fb7539baeb9730519b1ee71d045a5b80234eea  Resume-Studio.dmg
40ad3ecca912b78857a45dbd32d540cdeacfd31daa38551e33875b04f166dd7d  Resume-Studio-Sources.zip
```

| Check | Observed result |
| --- | --- |
| Local image | 63,949,893 bytes. Disk integrity passed. Read-only mount contained Resume Studio.app, the Applications symlink, hidden artwork and Finder metadata. View settings, icon coordinates and background alias passed. All 252 app files matched before and after mounting. |
| Privacy and linkage | The allowlist and path, credential, account, host and extended attribute checks passed. No personal material identified. Three arm64 executables, 44 dynamic load references to 36 distinct macOS system libraries and frameworks. No bundled dylibs. See Audit/Mach-O.txt and App-files.json. |
| Source companion | 242,436,186 bytes. The embedded source digest, checksum sidecar, all internal checksums and seven shared reports matched. Verified 108 public project files against the build export, 388 upstream entries and five Rust library dependencies against the pinned cache. No local identity markers found in generated materials. Third-party archives were verified as upstream bytes. Their unrelated fixtures were not individually vetted. |
| Compiler rebuild | Ran the documented offline vendor, native and compiler stages on an extracted candidate with a comment added to the embedded TECkit source. The resulting locally signed helper worked in a disposable public app copy. The final companion's compiler inputs, resolver manifests and rebuild script matched those tested. This verifies a source relink, without making a claim of binary reproducibility or legal sufficiency. |
| App and service | All 11 document tests passed. On macOS 27.0.1 the final DMG copy ran after ejection with a fresh home, external IP blocked and access to user directories denied. Native first launch made the fictional library and rendered its thumbnail. The embedded service saved an edit, reopened it after restart, exported a PDF and rendered it. Missing-library recovery preserved the damaged profile without reseeding. |
| Limitations | An earlier relink test encountered a Node startup abort with output redirected, then a busy test port on immediate retry. The relink test passed on retry and the final DMG test passed. Cause unconfirmed. Repeat on a clean macOS 15 Mac and a current Mac, including quarantined launch, drag and drop, manual editing and the native export dialog. The current host warns that several hdiutil options are deprecated. |
| Signing | Strict nested signatures passed locally. Developer ID Application identity count was zero. The app and helpers are ad hoc, the DMG is unsigned, and Gatekeeper rejected the app. No notarization or publication was attempted. |

## Redistribution review

See the [component and obligation table](COMPLIANCE.md), the [relinking instructions](REBUILD.md) and the generated per-file evidence in Audit. Keep distribution on hold. Historical build 5 checks do not establish that build 6 passed.

## Signing and approval

The app and both helper executables use local ad-hoc signatures with hardened runtime. Only Node receives the JIT entitlement. Strict signature checks pass. No valid Developer ID Application identity was found. The DMG is unsigned, Gatekeeper rejected the app and nothing was submitted to Apple.

Follow [Apple's notarization requirements](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution). After resolving the license issues, sign helpers, app and final disk image inside out with Developer ID Application, secure timestamps and hardened runtime on executables. Check entitlements, nested signatures and privacy again. Obtain explicit approval before any submission, including the Apple notary service. After approved notarization, inspect the result, staple and validate the ticket, reassess Gatekeeper, repeat offline and clean-machine tests, and regenerate checksums and release notes. Publish only after a passing final audit and explicit owner approval.
