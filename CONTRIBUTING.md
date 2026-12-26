# Contributing to Resume Studio

Keep each change focused on one behavior. Explain the problem, how to reproduce it with fictional data, the expected result and what changed. Keep formatting sweeps, dependency upgrades and unrelated refactors separate. Submit only material you can contribute under the [project license](LICENSE). Preserve third-party attribution.

## Set up a disposable workspace

Use the [source setup](README.md#run-from-source) with Node 22.17.0, npm and Tectonic 0.17.0. Use a fresh browser profile. Leave STUDIO_DATA unset in a fresh checkout. Pointing it at an existing library can trigger a migration. Use the fictional [examples](examples/) for tests and screenshots.

| Area | Start here |
| --- | --- |
| Document format and import | `src/model.ts`, `src/parser.ts` |
| Generated LaTeX and spacing | `src/latex.ts`, `template.txt` |
| Editing, preview and library | `src/Editor.tsx`, `src/Preview.tsx`, `src/Home.tsx` |
| Local storage and compilation | `server.ts`, `src/api.ts` |
| Native window and startup | `macos/Launcher.swift`, `macos/service.ts` |

## Check your change

- Run `npm run build` and `npm test` after warming the TeX cache. For bug fixes add a regression case that fails on the old behavior. Cover a normal input and an error or boundary case.
- For layout changes inspect the compiled pages in `tmp/verified/`. Check wrapping, page count, text selection and links. A successful compile alone cannot detect a spacing regression.
- For editor and library changes run `npm run test:browser` and `npm run test:library` after building. They use Chrome, disposable storage and loopback ports 4193 and 4194. Keep screenshots in `tmp/` private.
- For native changes use an Apple Silicon Mac with Swift command line tools, the matching Node license, Tectonic and its warmed default v33 cache. Run `npm run package:mac`, then `npm run test:mac` and `npm run test:desktop`. The latter opens a temporary app in a logged-in desktop session. Check minimum OS versions of all native libraries. A local package can require a newer system than the release candidate.
- For documentation changes verify relative links, examples, commands, screenshot content and license references. Report checks actually run and any skipped checks.

The development launcher expects an existing library. Only use `npm run install:mac` for an intentional local installation after initializing fictional data and stopping the app and server. It writes to Applications and Application Support and can copy the development library. Installation is unnecessary for tests.

## Before sharing

Review every changed file, including hidden files. This repository ignores unlisted files by default. Add each intended path to both `.gitignore` and `RELEASE-FILES.txt`. Never add a blanket exception for a directory's contents. Follow the [release audit](RELEASE-AUDIT.md) and update [third-party notices](THIRD-PARTY-NOTICES.md) if dependencies change. Use [private reporting](SECURITY.md) for vulnerabilities.
