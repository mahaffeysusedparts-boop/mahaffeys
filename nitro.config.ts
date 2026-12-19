import { cp, mkdir, realpath, rm } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig } from "nitro";

export default defineConfig({
  serverDir: "./server",
  hooks: {
    async compiled(nitro) {
      // Price sheets resolve unpdf at runtime for a worker thread, so the bundler
      // never sees an import to trace. Nitro 3 also ignores externals.traceInclude.
      // The production image ships only .output, without /app/node_modules.
      if (nitro.options.dev) return;
      const manifest = findPackageJSON("unpdf", join(nitro.options.rootDir, "package.json"));
      if (!manifest) throw new Error("unpdf is not installed; PDF extraction cannot be included in the server output");
      const source = await realpath(dirname(manifest));
      const destination = join(nitro.options.output.serverDir, "node_modules", "unpdf");
      await mkdir(dirname(destination), { recursive: true });
      await rm(destination, { recursive: true, force: true });
      await cp(source, destination, { recursive: true, dereference: true });
    },
  },
  runtimeConfig: {
    scaleSerialPort: "",
    scaleSerialBaudRate: 2400,
    weatherApiKey: "",
  },
});
