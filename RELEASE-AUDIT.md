# Local release checklist

Stop if any check fails. Keep findings local and record only relative paths and redacted categories. Never place the search terms, private inputs or scan output in the release tree.

## Before building

- [ ] Work in a new directory with no repository history. Inspect every entry in `RELEASE-FILES.txt` and reconcile it with the exceptions in `.gitignore`. Do not copy a working directory recursively.
- [ ] Compare the exact file set from a fresh export made from the allowlist. Do this before installing dependencies. The following commands should produce no output.

```sh
find . ! -type d ! -type f -print
find . -type f | sed 's|^./||' | LC_ALL=C sort | diff -u RELEASE-FILES.txt -
find . -type f -links +1 -print
```

- [ ] Inspect hidden files, extended attributes, filenames and file types. Reject links, binaries, archives, dependencies, app bundles, generated assets, credentials, local settings, data, backups, test output and hooks. Allow only the three fictional TeX fixtures under `examples/` and the reviewed documentation image `docs/editor.png`. Check the image and its metadata on each change.
- [ ] Search locally for name variants, usernames, home paths, addresses, phone digits, handles, schools, employers, project titles, repository URLs, document IDs and unique phrases. Include encoded variants. Use a private list outside the tree and a scanner that prints filenames only. Inspect possible authentication values separately. Review third-party notices without removing required attribution.
- [ ] Verify new examples use invented identities, reserved example domains and fictional phone numbers. Ensure tests never fall back to a real library or private reference. Confirm the [MIT license](LICENSE) covers only original contributions and include the [upstream notices](THIRD-PARTY-NOTICES.md).

## Disposable verification

- [ ] Build and test in a separate throwaway copy with a fresh profile, an isolated working directory and synthetic data. Use previously reviewed dependencies and an offline TeX cache. Run `npm run build` and `npm test`. Review browser tests separately with outbound access blocked.
- [ ] Inspect the server bind address, host and origin checks, session handling, relative API calls, browser worker, navigation, subprocesses, package lifecycle scripts and lockfile destinations. Check for telemetry, remote fonts, update checks and uploads. Observe local traffic with external access blocked during startup, save, preview, import and export. Investigate unexpected connections.
- [ ] Inspect PDF text, links, metadata, XMP, attachments and rendered pages. Check screenshots and thumbnails visually and with local OCR. Check generated bundles, source maps, native strings, embedded paths, icons, fonts, TeX resources and license notices. Keep generated build and test outputs outside the source export.
- [ ] Repeat the file and privacy checks on a fresh allowlisted copy. Recheck the distribution terms for all included files. Verify [release hashes and outstanding issues](RELEASE-MANIFEST.md). Keep the review local until any unresolved findings have been cleared.
