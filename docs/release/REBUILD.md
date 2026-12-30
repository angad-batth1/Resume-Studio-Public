# Build 9 reproduction

Use an Apple Silicon Mac with Xcode Command Line Tools, Python 3.13 with lzma, Node 22.17.0 and npm 10.9.2. Extract the matching source ZIP. Compare its SHA-256 against Contents/Resources/Licenses/Sources.sha256. From the extraction root run

```sh
shasum -a 256 -c SHA256SUMS
cd project
npm run package:dmg
npm run test:dmg -- release/3.0-build-9/Resume-Studio.dmg
```

The installer uses allowlisted inputs, npm ci with scripts off, pinned Node archives and two Finder metadata wheels. It builds the setup manifest from verified archives, exercises installation from cache and compiles 10, 11 and 12 point samples before signing. Use --offline after an initial build via npm run package:dmg -- --offline. Repeat builds print a unique directory. Disk identifiers and signatures may change.

Build 9 ships neither a linked compiler nor TeX files. The old compiler relink scripts apply to build 6 only. See COMPLIANCE.md for the remaining obligations. Never publish builder caches.

Run `npm run build`, `npm test`, `npm run test:columns`, `npm run test:browser` and `npm run test:library` after the development compiler setup in the README. Keep test profiles separate from the installed application. The DMG test checks a copied app, including a two-column save, restart and PDF export. Use an idle port 4187.

The project subtree in the companion is exactly the list in RELEASE-FILES.txt. Check every listed file against the intended source revision before publishing. Website-only files, candidate audit evidence and final byte counts stay outside the archive. Publish the matching ZIP and DMG with their two SHA-256 files together only after approval. For changes to any listed input, build a fresh pair.

Keep .gitattributes in the checkout. The pinned tslib notice uses upstream CRLF bytes. Git newline conversion can otherwise break the exact license check.
