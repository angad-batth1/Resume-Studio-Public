# Third-party notices

For the self-contained build 6 DMG see the [current component review and distribution hold](docs/release/DMG-AUDIT.md). The ZIP discussion below applies to build 4.

The [project MIT license](LICENSE) applies only to original Resume Studio contributions. Existing notices, license terms and source requirements follow the components below. Preserve these files with the material they cover. Users retain their own document rights.

## Template

- [Jake Gutierrez, 2020](docs/notices/Template.txt) · [Jake’s Resume](https://github.com/jakegut/resume), MIT.
- [Sourabh Bajaj](docs/notices/sb2nov-MIT.txt) · [upstream résumé](https://github.com/sb2nov/resume), MIT. The retained notice is the one published upstream when these documents were prepared.

Keep both copyright and permission notices with copies and substantial portions. The attribution comments in [template.txt](template.txt) identify the lineage. The full notices accompany this source tree. The editor generates escaped fields, applies layout settings, guards engine-specific Unicode commands and adjusts bullet spacing. The unused MarVoSym import has been removed from the template.

## JavaScript and runtime

The [lockfile](package-lock.json) identifies the development dependency tree. The [release inventory](docs/release/Dependencies.csv) identifies shipped components. Its project approval entry records the pre-license build. The following notice files come from the tested app.

| Component | Terms and files to preserve |
| --- | --- |
| React, React DOM, scheduler | MIT · [React](docs/notices/react.txt), [React DOM](docs/notices/react-dom.txt), [scheduler](docs/notices/scheduler.txt) |
| dnd-kit | MIT · [core](docs/notices/@dnd-kit-core.txt), [sortable](docs/notices/@dnd-kit-sortable.txt), [utilities](docs/notices/@dnd-kit-utilities.txt), [accessibility](docs/notices/@dnd-kit-accessibility.txt) |
| Zod and tslib | [Zod MIT](docs/notices/zod.txt), [tslib 0BSD](docs/notices/tslib.txt) |
| Lucide React | [ISC and MIT icon notices](docs/notices/lucide-react.txt) |
| PDF.js and its worker | [Apache 2.0](docs/notices/pdfjs-dist.txt) · JavaScript copyright 2024 Mozilla Foundation |
| Node.js 22.17.0 | [Node and incorporated software licenses](macos/licenses/node-v22.17.0-LICENSE) including V8, ICU and OpenSSL |

Keep the applicable MIT and ISC notices and disclaimers. Preserve the permissive tslib text. For Apache-licensed components, provide the license, keep relevant attribution and NOTICE material, and identify modified files. The release used the arm64 Node executable with upstream build-path prefixes normalized and a local ad-hoc signature. It did not bundle a browser or the developer's npm directory.

## TeX and fonts

The [per-file inventory](docs/release/TeX-inventory.json) lists the source package, revision, internal path and checksum for the tested assets. Catalog labels are summaries. [Original copyright and permission headers](docs/notices/TeX-file-notices.txt) and the full upstream terms take precedence.

- **LaTeX and packages.** Keep the [LPPL](docs/notices/LPPL.txt) and the companion runtime, documentation and source archives together. Check the version and definition of the complete work in each package. This includes LaTeX base, LaTeX3, Babel, graphics, tools, hyperref, helpers and the fullpage files from preprint. For changes, follow the applicable identification, naming, source and maintenance requirements. Retain the embedded MIT notices in titlesec and enumitem.
- **Latin Modern.** Keep the [GUST Font License](docs/notices/GUST-FONT-LICENSE.TXT), [font manifest](docs/notices/MANIFEST-Latin-Modern.TXT) and complete work. GUST requests renaming derived fonts. The tested build uses original outlines.
- **AMSFonts and Computer Modern.** Preserve the [SIL OFL 1.1 and reserved names](docs/notices/OFL.txt) for AMS outlines and mappings. Do not sell the font software by itself. Keep modified fonts under the OFL and respect reserved names. AMS style files retain individual verbatim-copy notices. Keep the original Knuth metrics unchanged under their original names. Font embedding in a résumé does not impose the OFL on the résumé.
- **Data and mappings.** Keep the [Unicode terms](docs/notices/Unicode.txt) and Adobe glyph list attribution and Apache license. Keep hyphen.tex verbatim. Preserve public-domain, CC0 and X11 notices on configuration and mapping files. The release combines existing font map entries and generates English configuration, empty CJK maps and a space-only metric for hyperref. It contains no Zapf Dingbats outlines.
- **Different builds.** The release kit uses a fixed selection from [TeX Live 2022 final](https://ftp.math.utah.edu/pub/tex/historic/systems/texlive/2022/tlnet-final/). This checkout's [packager](macos/runtime.mjs) takes indexed files from the local Tectonic cache. Audit each actual file, including extra fonts and language patterns. The release inventory cannot clear a different cache for distribution.

## Compiler and native libraries

**Keep the bundled compiler build private.** The [Tectonic project notice](docs/notices/Tectonic.txt) covers its MIT code. The [PDF engine source](https://github.com/tectonic-typesetting/tectonic/blob/tectonic%400.17.0/crates/engine_xdvipdfmx/xdvipdfmx/dvipdfmx.c) and several PDF I/O files carry GPL-2.0-or-later terms. Retain [GPL v2](docs/notices/GPL-2.0.txt) and [GPL v3](docs/notices/GPL-3.0.txt). The QA build normalizes compiler build prefixes and signs the executable ad hoc.

The [Cargo review](docs/release/Tectonic-crates.json) covers the upstream lockfile, including build tools and other targets. It is not a list of confirmed linked code. Sixteen registry packages lacked a matching top-level notice in the collector. The QA companion contains available crate notices, the tagged Tectonic source, lockfile and MPL-licensed option-ext source. It does not establish a complete corresponding-source offer. Verify the actual Rust and native link set, license compatibility, modifications, build instructions and required source before conveying the compiler. The external edition leaves that executable out. Do not add it to the ZIP.

For local development builds, [these reference notices](docs/notices/local-build/) cover observed Homebrew versions of Brotli, FreeType, gettext, GLib, Graphite2, HarfBuzz, ICU, libpng and PCRE2. Check the actual dynamic libraries and versions each time. Preserve permissive notices and disclaimers. Portions of this software are copyright © The FreeType Project (www.freetype.org). All rights reserved. See the [FreeType license](macos/licenses/FTL.TXT). Review applicable LGPL terms for GLib and GNU libintl, including source access and users' ability to replace or relink the library. The gettext package COPYING file alone does not resolve libintl's terms. These Homebrew binaries were absent from the tested release ZIPs.

## Release gate

The [manifest](RELEASE-MANIFEST.md) describes historical archives. Before distribution, stage the project license, this index, full relevant notices and required companion materials alongside the app. Verify the final contents and regenerate checksums. Neither the old archives nor this checkout's packaging script automatically include this complete documentation set.
