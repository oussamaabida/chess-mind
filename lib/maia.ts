// Input encoding and move vocabulary of CSSLab/maia3 (utils.py, dataset.py).
import { Chess } from "chess.js";
const sq = (s: string) => (+s[1] - 1) * 8 + s.charCodeAt(0) - 97;
const mirror = (u: string) => u[0] + (9 - +u[1]) + u[2] + (9 - +u[3]) + u.slice(4);
export function moveIndex(uci: string, black: boolean) {
  const u = black ? mirror(uci) : uci;
  return u[4] ? 4096 + (sq(u) % 8) * 32 + (sq(u.slice(2)) % 8) * 4 + "qrbn".indexOf(u[4]) : sq(u) * 64 + sq(u.slice(2, 4));
}
export function encode(fen: string) {
  const g = new Chess(fen), t = new Float32Array(768), black = g.turn() === "b";
  for (const p of g.board().flat()) if (p)
    t[(black ? sq(p.square) ^ 56 : sq(p.square)) * 12 + "pnbrqk".indexOf(p.type) + (p.color === g.turn() ? 0 : 6)] = 1;
  return t;
}
/** Probabilities over legal moves only, most likely first. */
export function rank(fen: string, logits: ArrayLike<number>) {
  const g = new Chess(fen), black = g.turn() === "b";
  const moves = g.moves({ verbose: true }).map((m) => ({ uci: m.lan, x: logits[moveIndex(m.lan, black)] }));
  const max = Math.max(...moves.map((m) => m.x)), sum = moves.reduce((a, m) => a + Math.exp(m.x - max), 0);
  return moves.map((m) => ({ uci: m.uci, p: Math.exp(m.x - max) / sum })).sort((a, b) => b.p - a.p);
}
