import { defineConfig } from "nitro";

export default defineConfig({
  serverDir: "./server",
  externals: { external: ['unpdf', '@electric-sql/pglite', '@napi-rs/canvas', 'tesseract.js'], traceInclude: ['unpdf', '@electric-sql/pglite', '@napi-rs/canvas', 'tesseract.js'] },
  runtimeConfig: {
    scaleSerialPort: "",
    scaleSerialBaudRate: 2400,
    weatherApiKey: "",
  },
});
