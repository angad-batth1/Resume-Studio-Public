# Resume Studio 3.0 beta 7

Local candidate only. No upload, notarization or permission to distribute. Build 6 remains a separate historical candidate. See [reproduction](REBUILD.md), [license scope](COMPLIANCE.md) and [release text](GITHUB-RELEASE.md).

## Release controls

Use only the DMG, source ZIP and two sidecars produced together. Compare the mounted inventory against App-files.json and review Audit/Mach-O.txt and Audit/JavaScript.csv. The app and Node have ad hoc hardened runtime signatures. Only Node requests JIT. The disk image is unsigned. Target arm64 macOS 15+. No Developer ID, timestamp or notarization is claimed. See [Apple’s approval guidance](https://support.apple.com/en-us/102445).

The image test copies into disposable storage, ejects, checks source binding, runs setup from pinned archives and exercises the application in an isolated home without external IP access or access to /Users. This does not reproduce browser quarantine or a new OS account. Test an actual browser download on independent minimum and current supported Macs before approval. Check Finder drag, per-app approval, consent, interruption and retry, offline restart, save and PDF export. Stop for a helper warning or unavailable approval. Check licensing with the owner before enabling the download.

Use the external release record for final measurements, which cannot be embedded in their own source digest.
