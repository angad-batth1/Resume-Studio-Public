# Resume Studio 3.0 for Mac · build 6

**Draft for local review only.** This candidate is ad-hoc signed. Gatekeeper rejected it. There is no Developer ID signature or Apple notarization. Distribution is on hold pending license clearance, signing, notarization, validation and owner approval.

Resume Studio keeps your résumés on your Mac. Start with the fictional Sky Thistledown example or create a blank résumé. Edit sections alongside a live PDF preview, organize versions in folders and export PDF, LaTeX or JSON. The Mac app includes the compiler, fonts and runtime for the supported template. It works offline without Terminal or additional installations.

## Compatibility

- Apple Silicon Macs (arm64), targeting macOS 15.0 and later. Tested on macOS 27.0.1 only. The minimum version still needs a hardware or VM test.
- Intel Macs, Windows and Linux are unsupported.

## Installation

1. Quit other copies of Resume Studio. If upgrading, export a library backup first.
2. Open **Resume-Studio.dmg** and drag **Resume Studio** onto **Applications**. If another installation has the same name, stop and check which copy you want to keep.
3. When copying finishes, eject the disk. Open **Resume Studio** from Applications.
4. Allow a few seconds for the first preview while the local compiler prepares its cache.

If macOS blocks the app, keep security protections enabled and wait for a verified release.

## Known limitations

- The app uses a local service on port 4187. Quit any other copy or development server using that port.
- Import supports the included template's commands. Unsupported macros, fonts and external graphics may change or prevent output. CJK typesetting is unsupported.
- Your library is stored locally in the Resume Studio Public folder under Application Support. The installer does not migrate other editions. Use a JSON backup to transfer documents.

## Source and licenses

Keep **Resume-Studio-Sources.zip** beside **Resume-Studio.dmg** with equivalent access at no additional charge. It contains the GPL compiler source, LGPL relinking instructions, MPL source, TeX works and notices. The compiler can be modified and rebuilt. The two downloads have individual SHA-256 sidecars. The app records its matching source digest under Contents/Resources/Licenses/Sources.sha256.

## Candidate checksums

```text
ec1c78ef06111b21af94a9ba21fb7539baeb9730519b1ee71d045a5b80234eea  Resume-Studio.dmg
40ad3ecca912b78857a45dbd32d540cdeacfd31daa38551e33875b04f166dd7d  Resume-Studio-Sources.zip
```

Check both sidecars in the build directory. Replace them after signing and stapling the approved final image.
