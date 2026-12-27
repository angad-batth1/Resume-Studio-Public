import { createStudioServer, port } from "../server.ts";

import { existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

// Resolve from the packaged service, independently of PATH and the working directory.
process.env.STUDIO_TECTONIC ??= fileURLToPath(
  new URL("../../MacOS/tectonic", import.meta.url),
);
process.env.STUDIO_TEX_BUNDLE ??= fileURLToPath(
  new URL("../TeX", import.meta.url),
);

const manifest = new URL("../runtime.json", import.meta.url);
if (existsSync(manifest)) {
  process.env.STUDIO_ENGINE_HASH = JSON.parse(readFileSync(manifest, "utf8")).engine;
}

const session = randomBytes(32).toString("hex");
const server = createStudioServer(session);
server.once("error", (error: NodeJS.ErrnoException) => {
  // Even a second instance must never navigate to an existing listener.
  if (error.code === "EADDRINUSE") process.exit(11);
  throw error;
});

server.listen(port, "127.0.0.1", () => {
  // The parent holds the write end exclusively. EOF also covers a launcher crash.
  function stop() {
    if (!server.listening) return;
    process.stdin.destroy();
    server.cancelRenders();
    server.close();
    // Let current saves finish. Closing abandoned requests cancels their compilers.
    setTimeout(() => server.closeAllConnections(), 3000).unref();
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  process.stdin.once("end", stop).resume();
  process.stdout.write(session + "\n");
});
