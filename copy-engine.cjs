const f = require("fs");
f.mkdirSync("public/engine", { recursive: true });
for (const e of ["js", "wasm"]) {
  const n = `stockfish-19-lite-single.${e}`;
  f.copyFileSync(`node_modules/stockfish/bin/${n}`, `public/engine/${n}`);
}
f.mkdirSync("public/maia", { recursive: true });
f.copyFileSync("models/maia3-5m.fp16.onnx", "public/maia/model.onnx");
for (const n of ["ort.wasm.min.js", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"])
  f.copyFileSync(`node_modules/onnxruntime-web/dist/${n}`, `public/maia/${n}`);
