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
  const [preview, setPreview] = useState<{ line: Move[]; at: number } | null>(null);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const el = useRef<HTMLDivElement>(null);
  const board = useRef<Api | null>(null);

  const path = [...moves.slice(0, ply), ...(preview?.line.slice(0, preview.at) ?? [])];
  const fen = path.at(-1)?.after ?? start;
  const game = new Chess(start);
  path.forEach((m) => game.move(m.san)); // keeps repetition history
  const over = game.isGameOver();
  const { lines, error } = useEngine(fen, human ? 1 : count, over);
  const maia = useMaia(fen, elo, human && !over);
  const likely = maia.moves.slice(0, count);
  const evals = useEngine(fen, count, !human || !likely.length, likely.map((m) => m.uci).join(" "));

  const go = (n: number) => { setPreview(null); setPly(Math.max(0, Math.min(moves.length, n))); };
  const seek = (at: number) => preview && setPreview({ ...preview, at: Math.max(0, Math.min(preview.line.length, at)) });
  const play = (from: string, to: string) => {
    const legal = game.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    let m = legal[0];
    if (legal.length > 1) {
      const p = window.prompt("Promote to q, r, b or n", "q");
      m = legal.find((x) => x.promotion === p) ?? m;
    }
    if (!m) return;
    if (preview) return setPreview({ line: [...preview.line.slice(0, preview.at), m], at: preview.at + 1 });
    setMoves([...moves.slice(0, ply), m]);
    setPly(ply + 1);
  };

  useEffect(() => {
    board.current = Chessground(el.current!, {});
    return () => board.current?.destroy();
  }, []);
  useEffect(() => {
    const turn = game.turn() === "w" ? "white" : "black";
    const last = path.at(-1);
    const dests = new Map<Key, Key[]>();
    for (const m of game.moves({ verbose: true }))
      dests.set(m.from as Key, [...(dests.get(m.from as Key) ?? []), m.to as Key]);
    board.current?.set({
      fen, turnColor: turn, orientation: flip ? "black" : "white",
      check: game.inCheck() ? turn : false,
      lastMove: last ? [last.from as Key, last.to as Key] : undefined,
      movable: { free: false, color: turn, dests, events: { after: play } },
    });
    board.current?.setAutoShapes([...(human && likely[0] ? [{ u: likely[0].uci, brush: "green" }] : []), ...lines.filter(Boolean).map((l, i) => ({ u: l.pv[0], brush: i ? "paleBlue" : "blue" }))].map(({ u, brush }) => ({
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

  const material = game.board().flat().reduce((a, p) => a + (p ? ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 })[p.type] * (p.color === "w" ? 1 : -1) : 0), 0);
  const cards = human
    ? likely.map((c, i) => {
        const same = best?.pv[0] === c.uci;
        const l = same ? best : evals.lines.find((x) => x?.pv[0] === c.uci);
        return { uci: c.uci, l, p: c.p as number | undefined, v: variation(fen, l?.pv ?? [c.uci]), top: i === 0, same };
      })
    : lines.filter(Boolean).map((l, i) => ({ uci: l.pv[0], l: l as Line | undefined, p: undefined as number | undefined, v: variation(fen, l.pv), top: false, same: i === 0 }));
  const engineMove = best ? variation(fen, best.pv)[0]?.san : undefined;
  const fresh = () => { setStart(DEFAULT_POSITION); setMoves([]); setPly(0); setPreview(null); };

  return (
    <main className="mx-auto max-w-[1500px] overflow-x-clip p-3 md:p-5">
      <header className="banner">
        <img src="/logo.jpg" alt="" className="h-14 w-14 rounded-xl" />
        <div className="mr-auto"><h1 className="text-2xl font-bold">Chess <span className="text-accent">Mind</span></h1><p className="text-sm text-slate-400">Engine precision + human insight</p></div>
        <div className="flex gap-2">
          {["Stockfish Mode", "Human Mode"].map((n, i) => <button key={n} aria-pressed={human === !!i} onClick={() => setHuman(!!i)}>{n}</button>)}
        </div>
        {human && <label>Elo <select value={elo} onChange={(e) => setElo(+e.target.value)}>{[800, 1000, 1200, 1500, 1800, 2000, 2200, 2500].map((n) => <option key={n}>{n}</option>)}</select></label>}
        <label>Candidates <select value={count} onChange={(e) => setCount(+e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label>
      </header>

      <div className="workspace">
        <div className="order-3 space-y-4 xl:order-1">
          <section className="panel">
            <h2>Position</h2>
            <dl>
              <dt>Status</dt><dd role="status">{status}</dd>
              <dt>Move number</dt><dd>{game.moveNumber()}</dd>
              <dt>Legal moves</dt><dd>{game.moves().length}</dd>
              <dt>Material</dt><dd>{material ? `${material > 0 ? "White" : "Black"} +${Math.abs(material)}` : "Even"}</dd>
              <dt>Castling rights</dt><dd>{fen.split(" ")[2]}</dd>
            </dl>
          </section>
          <section className="panel">
            <h2>Move history</h2>
            {!moves.length && <p className="text-slate-400">Make a move or import a game.</p>}
            <ol className="flex max-h-60 flex-wrap gap-1 overflow-y-auto">
              {moves.map((m, i) => <li key={i}><button aria-pressed={!preview && ply === i + 1} onClick={() => go(i + 1)}>{m.before.split(" ")[5]}{m.color === "w" ? "." : "…"} {m.san}</button></li>)}
            </ol>
          </section>
          <section className="panel space-y-2">
            <h2>FEN / PGN</h2>
            <textarea aria-label="FEN or PGN" placeholder="Paste a FEN or PGN" className="h-24 w-full" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex flex-wrap gap-2"><button onClick={load}>Import</button><button onClick={() => setText(fen)}>Export FEN</button><button onClick={exportPgn}>Export PGN</button></div>
            <p className="text-sm">{message}</p>
          </section>
        </div>

        <section className="order-1 xl:order-2">
          <div className="mx-auto w-full max-w-[min(100%,78vh)]">
            <div className="flex gap-2">
              <div className="flex w-10 flex-col items-center gap-1">
                <b className="text-xs">{score(best)}</b>
                <div className={`flex w-3 flex-1 overflow-hidden rounded-full bg-slate-800 ${flip ? "flex-col" : "flex-col-reverse"}`}><div className="evalfill" style={{ height: `${white}%` }} /></div>
              </div>
              <div className="board aspect-square flex-1"><div ref={el} className="h-full w-full" /></div>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button onClick={() => (preview ? seek(preview.at - 1) : go(ply - 1))} disabled={preview ? !preview.at : !ply}>Undo</button>
              <button onClick={() => (preview ? seek(preview.at + 1) : go(ply + 1))} disabled={preview ? preview.at === preview.line.length : ply === moves.length}>Redo</button>
              <button onClick={() => setFlip(!flip)}>Flip</button>
              <button onClick={fresh}>New game</button>
              <button aria-pressed={!!preview} onClick={() => setPreview(preview ? null : { line: [], at: 0 })}>{preview ? "Return to original" : "What if?"}</button>
            </div>
            {preview && <div className="panel mt-3">
              <p className="text-sm text-accent">Exploring a variation. Your game is unchanged; move pieces or pick another candidate.</p>
              <div className="mt-2 flex flex-wrap gap-1">{preview.line.map((m, i) => <button key={i} aria-pressed={preview.at === i + 1} onClick={() => seek(i + 1)}>{m.san}</button>)}</div>
            </div>}
          </div>
        </section>

        <aside className="order-2 space-y-3 xl:order-3">
          <section className="panel">
            <h2>{human ? `Human predictions · ${elo}` : "Engine analysis"}</h2>
            <p className="text-3xl font-bold">{score(best)} <span className="text-sm font-normal text-slate-400">{best ? `depth ${best.depth}` : ""}</span></p>
            {best && <p className="text-sm text-slate-400">{quality(best)}</p>}
            {human && <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="vs">Most likely human<b>{cards[0]?.v[0]?.san ?? "…"}</b></div>
              <div className="vs">Stockfish best<b>{engineMove ?? "…"}</b></div>
            </div>}
          </section>
          {error && <p role="alert" className="text-red-300">{error}</p>}
          {human && maia.error && <p role="alert" className="text-red-300">The Maia model is unavailable, so no human moves can be shown. Stockfish moves are not a substitute. ({maia.error})</p>}
          {!cards.length && !over && !error && !(human && maia.error) && [1, 2, 3].map((n) => <div key={n} className="panel h-24 animate-pulse" aria-label="Loading analysis" />)}
          {over && <p className="panel">The game is over.</p>}
          {cards.map((c) => c.v[0] && <button key={c.uci} className={`panel card ${(human ? c.top : c.same) ? "lead" : ""}`} onClick={() => setPreview({ line: [...(preview?.line.slice(0, preview.at) ?? []), ...c.v], at: (preview?.at ?? 0) + 1 })}>
            <span className="flex items-baseline gap-2"><b className="text-xl">{c.v[0].san}</b>{c.p !== undefined && <span className="text-accent">{(c.p * 100).toFixed(1)}%</span>}<span className="ml-auto">{score(c.l)}</span></span>
            {c.p !== undefined && <span className="my-1 block h-1 rounded bg-slate-800"><span className="block h-1 rounded bg-accent" style={{ width: `${c.p * 100}%` }} /></span>}
            <span className="block text-xs text-accent">{[c.top && "Most likely human move", c.same && "Stockfish’s best move"].filter(Boolean).join(" · ")}</span>
            <span className="block text-sm text-slate-300">{explain(c.v[0])} {safety(c.v[0])} {human && !c.same && compare(c.l, best, c.v[0].color)}</span>
            <span className="block text-sm text-slate-400">{c.v.slice(0, 8).map((m) => m.san).join(" ")}</span>
          </button>)}
          {human && <p className="text-xs text-slate-400">Percentages are Maia-3 estimates with both players at {elo}; not validated by this app.</p>}
        </aside>
      </div>
    </main>
  );
}
