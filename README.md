# Resume Studio

Editing a résumé for a particular job often means maintaining several copies of the same LaTeX file and recompiling after every small change. Resume Studio keeps those versions in a local library. Edit a bullet or reorder a project on the left and check the compiled PDF on the right.

![Resume Studio showing Mira Quill’s fictional Lantern Atlas project beside its one-page PDF preview](docs/editor.png)

*The macOS editor running with the [fictional exhibit design portfolio](examples/portfolio.tex).*

## What you can do

- Preview six templates in New Résumé, including a blank Jake’s Resume and five fictional examples. Replace all sample details and metrics before applying.
- Start completely empty, duplicate a version, or import a supported LaTeX or JSON document.
- Reorder sections and entries, format text, attach links and adjust margins, font size and spacing.
- Click a matching field in the PDF preview to edit it. Check page count before exporting.
- Search documents, organize folders, archive drafts and restore items from Trash.
- Export a PDF, editable LaTeX, a document JSON file or a whole-library backup.

## Flexible Layouts in 3.0 Beta 9

Open **Technical Skills** under **Content** and choose **Two Columns**. The first half goes left, including the extra category if the count is odd. Set **Widths** to change the PDF split. The editor keeps both inputs equally wide, stacking them in narrow windows.

Use **Add category** on either side. In a category’s **More actions** menu, move it up or down, send it to the end of the opposite column, duplicate it or delete it. Tab to the menu, press Return, use the arrow keys and press Return again. Drag within a column if you prefer.

**Single Column** shows the left list followed by the right. Assignments and widths stay in the document and JSON. Reordering the single list changes relative order within each side. New categories added while a split is remembered go right. Switch back to see the two lists again. Mixed entry types use the original editor.

A split section moves as a unit. If it exceeds a page, split the section or choose one column. Check PDF reading order with your intended reader. Save JSON for all layout choices. LaTeX describes only the visible layout. Older releases may strip the new metadata when saving.

See the [developer guide](CODEBASE-GUIDE.md) and [DMG rebuild steps](docs/release/REBUILD.md).

## Which version should I use?

The **3.0 build 9 beta** targets Apple Silicon Macs running macOS 15 or later. It is ad hoc signed and unnotarized. With consent, setup downloads about 39 MB once. Public distribution is pending approval and independent testing. See the [release audit](docs/release/DMG-AUDIT.md) and [installation instructions](docs/release/GITHUB-RELEASE.md).

The [build 4 manifest](RELEASE-MANIFEST.md) describes historical ZIPs with a different launcher, packaging recipe and import checks. Its hashes and testing results apply only to those ZIPs.

### Run from source

On a Mac with Node.js 22.17.0, npm and Tectonic 0.17.0 on your PATH, run these commands from the project root.

```sh
npm ci --ignore-scripts
npm run setup:tex
npm run build
npm start
```

The first two steps may use the internet. Open [the local editor](http://127.0.0.1:4187) and double-click **Master Résumé** to try the fictional portfolio. Stop the server with Control-C. After setup, `npm run dev` rebuilds and starts the same server.

### Historical build 4 external-compiler ZIP

If you have the verified 3.0 External-Compiler ZIP, compare its SHA-256 with the [manifest](RELEASE-MANIFEST.md) before extracting it. Keep the accompanying notices and source materials.

1. Obtain the [official Tectonic 0.17.0 Apple Silicon archive](https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.17.0/tectonic-0.17.0-aarch64-apple-darwin.tar.gz) separately. Verify its checksum and extract it. You can do this before going offline.
2. Quit other Resume Studio instances and stop the development server. Place **Resume Studio Public.app** in Applications without overwriting an existing installation.
3. Open the app. When prompted, select the extracted **tectonic** executable. The app checks the file and keeps a per-user copy. A Homebrew executable will not match the pinned binary.

The candidate is ad-hoc signed and has no Apple notarization. Gatekeeper may block it. Keep macOS protections enabled. The self-contained LOCAL-QA build is for private testing only.

### Test or package locally

```sh
npm test
npm run test:browser
npm run test:library
npm run test:columns
```

Run these after setup and build. The three browser suites require installed Google Chrome. For a local native build, see [Contributing](CONTRIBUTING.md). The repository's `npm run package:mac` uses local tools and cached TeX files. It cannot reproduce the candidate ZIPs.

## Privacy and limits

The development server stores plain JSON and thumbnails under `data/`. The native app uses `~/Library/Application Support/Resume Studio Public/`. The browser service has no session login. Other local processes can access it. Do not forward its port. The native app authenticates its local web view.

Use only trusted files. Import supports a subset of Jake’s Resume commands. Layout, unsupported macros and fonts can change on import. Arbitrary LaTeX projects, external graphics and CJK typesetting are outside the tested template. Compilation uses cached resources. Missing packages can stop preview or export.

Check backups for archived and trashed documents and review exported links before sharing. See [Privacy](PRIVACY.md) and [private vulnerability reporting](SECURITY.md).

## License

[MIT](LICENSE) covers original Resume Studio contributions. The template derives from [Jake Gutierrez’s résumé](https://github.com/jakegut/resume) and [Sourabh Bajaj’s template](https://github.com/sb2nov/resume). Their notices and the separate runtime, font and TeX terms are in [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES.md).
