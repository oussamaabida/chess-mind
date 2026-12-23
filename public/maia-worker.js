importScripts("/maia/ort.wasm.min.js");
ort.env.wasm.wasmPaths = "/maia/";
ort.env.wasm.numThreads = 1;
let session;
onmessage = async ({ data: { id, tokens, elo } }) => {
  try {
    session ??= ort.InferenceSession.create("/maia/model.onnx", { graphOptimizationLevel: "basic" });
    const rating = () => new ort.Tensor("float32", [elo], [1]);
    const out = await (await session).run({ tokens: new ort.Tensor("float32", tokens, [1, 64, 12]), elo_self: rating(), elo_oppo: rating() });
    postMessage({ id, logits: out.logits_move.data });
  } catch (e) { session = undefined; postMessage({ id, error: String(e) }); }
};
