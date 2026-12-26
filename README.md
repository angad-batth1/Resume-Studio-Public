# Resume Studio

Edit a résumé locally, preview it with Tectonic and export PDF, LaTeX or JSON. The three files in `examples/` contain fictional people, organizations and projects. They are import fixtures for the editor. The editor supplies the preamble from `template.txt`.

## Local development

Use a disposable working copy with Node.js 22.17, npm and Tectonic 0.17. The thumbnail generator uses macOS tools. Check [privacy and network behavior](PRIVACY.md) before installing dependencies.

1. Run `npm ci` and `npm run setup:tex` to install dependencies and populate a local TeX cache. These steps can use the internet.
2. Run `npm run build` and then `npm test`. Generated PDFs stay in `tmp/verified/`.
3. Run `npm start` and open `http://127.0.0.1:4187` in a dedicated browser profile. Stop the server with Control-C when finished.

A fresh development library starts with two examples. The third is available from the starter menu. Keep the default data directory separate from any other library. A custom STUDIO_DATA path can select and migrate an existing library.

## macOS source

The optional native build requires macOS 15 or later, Swift command line tools and matching runtime licenses. The candidate uses a separate app identifier, port and Application Support folder. Packaging and installation are separate commands. Packaging creates a local app bundle from installed tools and cached resources. Installation writes to Applications and copies the development library on first use. Keep both steps outside the release tree and use fictional data only.

The template retains its upstream attribution. Third-party notices are in `macos/licenses/`. No project-wide license has been selected here. Review [the release checklist](RELEASE-AUDIT.md) before sharing any source or artifact.
