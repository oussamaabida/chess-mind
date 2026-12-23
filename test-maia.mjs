import assert from "node:assert";
import fs from "node:fs";
import * as ort from "onnxruntime-web";
import { encode, moveIndex, rank } from "./lib/maia.ts";
const ref = JSON.parse(fs.readFileSync("maia-reference.json"));
const s = await ort.InferenceSession.create(fs.readFileSync("models/maia3-5m.fp16.onnx"), { graphOptimizationLevel: "basic" });
for (const r of ref) {
  const t = encode(r.fen);
  assert.deepEqual([...t.keys()].filter((i) => t[i]), r.t);
  for (const [u, i] of Object.entries(r.mv)) assert.equal(moveIndex(u, r.fen.includes(" b ")), i, u);
}
console.log("PASS: encoding and move indices match official maia3 code");
for (const fen of [ref[0].fen, ref[1].fen]) for (const elo of [800, 1000, 1200, 1500, 1800, 2000, 2200, 2500]) {
  const r = () => new ort.Tensor("float32", [elo], [1]);
  const out = await s.run({ tokens: new ort.Tensor("float32", encode(fen), [1, 64, 12]), elo_self: r(), elo_oppo: r() });
  console.log(elo, rank(fen, out.logits_move.data).slice(0, 3).map((m) => `${m.uci} ${(m.p * 100).toFixed(1)}`).join(", "));
}
process.exit(0);
