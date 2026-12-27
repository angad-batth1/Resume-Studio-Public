# Privacy and network behavior

## What stays on disk

The development server saves documents and their metadata in plain JSON under `data/` by default. The native candidate uses the user's Application Support folder under `Resume Studio Public/`. Local storage can contain editor preferences and pending edits. Thumbnails, migration and restore snapshots, installer backups, temporary compiler files, test outputs and exported files can retain document content. Deleting a document does not erase every copy. Review those locations separately before sharing a machine or folder.

A JSON library backup may contain other versions, archived documents and trash. PDF and LaTeX exports may include contact details and link destinations even when the visible label is generic. Check exports before sharing. Avoid synced folders if files must stay on one device.

## Connections

Build 8 asks before fetching Tectonic and TeX Live from GitHub release infrastructure and ftp.math.utah.edu. Those hosts see ordinary request metadata including your IP and the requested packages. Only fixed public URLs are requested. Setup runs before opening the editor and sends no document data. Verified files stay in Application Support under Resume Studio Public Runtime/7. Setup can repeat after damage or removal. No scheduled update check runs.

The editor uses a local HTTP service on IPv4 loopback. It sends requests to relative API paths, loads its PDF worker locally and compiles generated LaTeX using Tectonic in cached-only and untrusted modes. The reviewed application source contains no analytics endpoint, automatic cloud backup or résumé upload feature.

The development service checks host and origin but has no session login. Other local processes can access it. Keep it off shared systems and do not forward its port. The native launcher issues a temporary session credential to its web view. The tested 3.0 release kit uses a nonpersistent WebKit session. This development checkout uses the default WebKit store. The launcher restricts navigation to the local application.

The external-compiler edition verifies a separately supplied executable and keeps a local copy in its Compiler folder. Dependency installation and TeX cache preparation can contact package servers and run installation scripts. Following a link from an export can contact the destination or open another application. Operating system services, browser extensions, third-party tools and backup or sync settings can create independent connections. This is a source review, not a guarantee about every runtime environment.
