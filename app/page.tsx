"use client";
import { useEffect, useRef, useState } from "react";
import { Chess, Move, DEFAULT_POSITION } from "chess.js";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Key } from "chessground/types";
import { useEngine } from "../lib/useEngine";
import type { Line } from "../lib/uci";
import { useMaia } from "../lib/useMaia";

const score = (l?: Line) => !l ? "…" : l.mate !== undefined ? `${l.mate < 0 ? "-" : ""}M${Math.abs(l.mate)}` : `${l.cp! > 0 ? "+" : ""}${(l.cp! / 100).toFixed(1)}`;
const quality = (l: Line) => {
  if (l.mate !== undefined) return l.mate > 0 ? "White has a forced mate" : "Black has a forced mate";
  const a = Math.abs(l.cp!), side = l.cp! > 0 ? "White" : "Black";
  return a < 50 ? "Roughly equal" : a < 150 ? `${side} is slightly better` : a < 300 ? `${side} is clearly better` : `${side} is winning`;
};
function variation(fen: string, pv: string[]) {
  const g = new Chess(fen), out: Move[] = [];
  for (const u of pv) {
    try { out.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })); } catch { break; }
  }
  return out;
}
// Describes only what the move itself shows; it is not a strategic judgement.
const explain = (m: Move) => [
  m.san.includes("#") ? "Delivers checkmate." : m.san.includes("+") ? "Gives check." : "",
  m.captured ? `Captures on ${m.to}.` : "",
  m.promotion ? "Promotes a pawn." : "",
  /[kq]/.test(m.flags) ? "Castles the king." : "",
].join(" ").trim() || `Moves the ${({ p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" })[m.piece]} to ${m.to}.`;

const safety = (m: Move) => {
  const g = new Chess(m.after), them = g.turn();
  if (!g.attackers(m.to, them).length) return "";
  return g.attackers(m.to, m.color).length ? "The moved piece can be captured but is defended." : "The moved piece is left undefended and can be captured.";
};
const compare = (l: Line | undefined, best: Line | undefined, color: "w" | "b") => {
  if (l?.cp === undefined || best?.cp === undefined) return "";
  const loss = ((best.cp - l.cp) * (color === "w" ? 1 : -1)) / 100;
  return loss < 0.2 ? "Stockfish rates it about as good as its best move." : `Stockfish rates it ${loss.toFixed(1)} pawns worse than its best move.`;
};

export default function Page() {
  const [start, setStart] = useState(DEFAULT_POSITION);
  const [moves, setMoves] = useState<Move[]>([]);
  const [ply, setPly] = useState(0);
  const [count, setCount] = useState(3);
  const [human, setHuman] = useState(false);
  const [elo, setElo] = useState(1500);
  const [flip, setFlip] = useState(false);
  const [preview, setPreview] = useState<{ moves: Move[]; at: number } | null>(null);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const el = useRef<HTMLDivElement>(null);
  const board = useRef<Api | null>(null);

  const fen = ply ? moves[ply - 1].after : start;
  const shownFen = preview ? preview.moves[preview.at].after : fen;
  const game = new Chess(start);
  moves.slice(0, ply).forEach((m) => game.move(m.san)); // keeps repetition history
  const shown = preview ? new Chess(shownFen) : game;
  const over = game.isGameOver();
  const { lines, error } = useEngine(fen, human ? 1 : count, over);
  const maia = useMaia(fen, elo, human && !over);
  const likely = maia.moves.slice(0, count);
  const evals = useEngine(fen, count, !human || !likely.length, likely.map((m) => m.uci).join(" "));

  const go = (n: number) => { setPreview(null); setPly(Math.max(0, Math.min(moves.length, n))); };
  const play = (from: string, to: string) => {
    const legal = game.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    let m = legal[0];
    if (legal.length > 1) {
      const p = window.prompt("Promote to q, r, b or n", "q");
      m = legal.find((x) => x.promotion === p) ?? m;
    }
    if (!m) return;
    setMoves([...moves.slice(0, ply), m]);
    setPly(ply + 1);
  };

  useEffect(() => {
    board.current = Chessground(el.current!, {});
    return () => board.current?.destroy();
  }, []);
  useEffect(() => {
    const turn = shown.turn() === "w" ? "white" : "black";
    const last = preview ? preview.moves[preview.at] : moves[ply - 1];
    const dests = new Map<Key, Key[]>();
    if (!preview) for (const m of game.moves({ verbose: true }))
      dests.set(m.from as Key, [...(dests.get(m.from as Key) ?? []), m.to as Key]);
    board.current?.set({
      fen: shownFen, turnColor: turn, orientation: flip ? "black" : "white",
      check: shown.inCheck() ? turn : false,
      lastMove: last ? [last.from as Key, last.to as Key] : undefined,
      movable: { free: false, color: preview ? undefined : turn, dests, events: { after: play } },
    });
    board.current?.setAutoShapes(preview ? [] : [...(human && likely[0] ? [{ u: likely[0].uci, brush: "green" }] : []), ...lines.filter(Boolean).map((l, i) => ({ u: l.pv[0], brush: i ? "paleBlue" : "blue" }))].map(({ u, brush }) => ({
      orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush,
    })));
  });

  const load = () => {
    const t = text.trim(), g = new Chess();
    try {
      if (/^([pnbrqk1-8]+\/){7}/i.test(t)) g.load(t);
      else if (t) g.loadPgn(t);
      else throw new Error("Paste a FEN or PGN first.");
      const h = g.history({ verbose: true });
      setStart(h[0]?.before ?? g.fen()); setMoves(h); setPly(h.length); setPreview(null); setMessage("Loaded.");
    } catch (e) { setMessage(`Could not load: ${(e as Error).message}`); }
  };
  const exportPgn = () => {
    const g = new Chess(start);
    moves.forEach((m) => g.move(m.san));
    setText(g.pgn());
  };

  const best = lines[0];
  const white = !best ? 50 : best.mate !== undefined ? (best.mate > 0 ? 100 : 0) : 100 / (1 + Math.exp(-best.cp! / 250));
  const status = game.isCheckmate() ? "Checkmate" : game.isDraw() ? "Draw" : `${game.turn() === "w" ? "White" : "Black"} to move${game.inCheck() ? ", in check" : ""}`;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <section>
        <h1 className="mb-3 font-serif text-3xl">Chess Mind</h1>
        <div className="mx-auto flex max-w-[640px] gap-2">
          <div className={`flex w-4 overflow-hidden bg-black ${flip ? "flex-col" : "flex-col-reverse"}`} title={`Evaluation ${score(best)}`}>
            <div className="bg-stone-100 transition-all duration-500" style={{ height: `${white}%` }} />
          </div>
          <div className="aspect-square flex-1"><div ref={el} className="h-full w-full" /></div>
        </div>
        <p className="mt-3" role="status">{status}. Evaluation {score(best)}{best && `, depth ${best.depth}`}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button onClick={() => go(ply - 1)} disabled={!ply}>Undo</button>
          <button onClick={() => go(ply + 1)} disabled={ply === moves.length}>Redo</button>
          <button onClick={() => setFlip(!flip)}>Flip board</button>
          <button onClick={() => { setStart(DEFAULT_POSITION); setMoves([]); setPly(0); setPreview(null); }}>New game</button>
        </div>
        <ol className="mt-3 flex flex-wrap gap-1">
          {moves.map((m, i) => <li key={i}><button className={ply === i + 1 ? "bg-slate-600" : ""} onClick={() => go(i + 1)}>{m.before.split(" ")[5]}{m.color === "w" ? "." : "…"} {m.san}</button></li>)}
        </ol>
      </section>
      <aside className="space-y-3">
        <div className="flex gap-2">
          {["Stockfish Mode", "Human Mode"].map((n, i) => <button key={n} aria-pressed={human === !!i} className={human === !!i ? "bg-slate-600" : ""} onClick={() => { setHuman(!!i); setPreview(null); }}>{n}</button>)}
        </div>
        {human && <label className="flex justify-between">Player rating
          <select className="bg-slate-800 px-2" value={elo} onChange={(e) => { setElo(+e.target.value); setPreview(null); }}>
            {[800, 1000, 1200, 1500, 1800, 2000, 2200, 2500].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>}
        <label className="flex justify-between">Candidate moves
          <select className="bg-slate-800 px-2" value={count} onChange={(e) => { setCount(+e.target.value); setPreview(null); }}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        {preview && <div className="flex gap-2">
          <button onClick={() => setPreview({ ...preview, at: Math.max(0, preview.at - 1) })}>Previous</button>
          <button onClick={() => setPreview({ ...preview, at: Math.min(preview.moves.length - 1, preview.at + 1) })}>Next</button>
          <button onClick={() => setPreview(null)}>Back to game</button>
        </div>}
        {human && maia.error && <p role="alert" className="text-red-300">The Maia model is unavailable, so no human moves can be shown. Stockfish moves are not a substitute. Run npm install and reload. ({maia.error})</p>}
        {human && !over && !maia.error && !likely.length && <p>Loading Maia…</p>}
        {human && likely.length > 0 && <>
          <p className="text-sm">Stockfish best: <b>{lines[0] ? variation(fen, lines[0].pv)[0]?.san : "…"}</b> ({score(lines[0])}). Percentages are Maia-3’s estimate for two {elo}-rated players.</p>
          {likely.map((c, i) => {
            const best = lines[0], same = best?.pv[0] === c.uci;
            const l = same ? best : evals.lines.find((x) => x?.pv[0] === c.uci);
            const v = variation(fen, l?.pv ?? [c.uci]);
            return <button key={c.uci} className="block w-full p-3 text-left" onClick={() => setPreview({ moves: v, at: 0 })}>
              <span className="flex justify-between text-lg"><b>{v[0].san} {(c.p * 100).toFixed(1)}%</b><span>{score(l)}</span></span>
              <span className="block text-green-300">{[i === 0 && "Most likely human move", same && "Stockfish’s best move"].filter(Boolean).join(". ")}</span>
              <span className="block text-slate-300">{explain(v[0])} {safety(v[0])} {!same && compare(l, best, v[0].color)}</span>
              <span className="block text-slate-400">Engine line: {v.slice(0, 8).map((m) => m.san).join(" ")}</span>
            </button>;
          })}
        </>}
        {!human && lines.filter(Boolean).map((l) => {
          const v = variation(fen, l.pv);
          return v[0] && <button key={l.id} className="block w-full p-3 text-left" onClick={() => setPreview({ moves: v, at: 0 })}>
            <span className="flex justify-between text-lg"><b>{v[0].san}</b><span>{score(l)}</span></span>
            <span className="block text-slate-300">{quality(l)}. {explain(v[0])}</span>
            <span className="block text-slate-400">{v.slice(0, 10).map((m) => m.san).join(" ")}</span>
          </button>;
        })}
        {!human && !lines.length && !error && <p>{game.isGameOver() ? "The game is over." : "Stockfish is thinking…"}</p>}
        <textarea aria-label="FEN or PGN" placeholder="Paste a FEN or PGN" className="h-28 w-full rounded border border-slate-600 p-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="flex gap-2">
          <button onClick={load}>Import</button>
          <button onClick={() => setText(fen)}>Export FEN</button>
          <button onClick={exportPgn}>Export PGN</button>
        </div>
        <p className="text-sm">{message}</p>
      </aside>
    </main>
  );
}
