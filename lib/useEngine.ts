import { useEffect, useRef, useState } from "react";
import { parseInfo, Line } from "./uci";

export function useEngine(fen: string, count: number, over: boolean, only = "") {
  const [result, setResult] = useState<{ key: string; lines: Line[] }>({ key: "", lines: [] });
  const [error, setError] = useState("");
  const worker = useRef<Worker | null>(null);
  // One search at a time: a new request waits for the previous "bestmove".
  const s = useRef({ busy: false, fen: "", key: "", next: null as null | { fen: string; count: number; only: string } });
  const start = () => {
    const st = s.current, n = st.next;
    if (!n || !worker.current) return;
    Object.assign(st, { next: null, busy: true, fen: n.fen, key: n.fen + n.count + n.only });
    for (const c of [`setoption name MultiPV value ${n.count}`, `position fen ${n.fen}`, n.only ? `go depth 16 searchmoves ${n.only}` : "go depth 18"])
      worker.current.postMessage(c);
  };
  useEffect(() => {
    const w = new Worker("/engine/stockfish-19-lite-single.js");
    worker.current = w;
    w.onerror = () => setError("Stockfish could not load. Run npm install, then reload.");
    w.onmessage = (e) => {
      const st = s.current, text = String(e.data);
      if (text.startsWith("bestmove")) { st.busy = false; start(); return; }
      const line = parseInfo(text, st.fen.split(" ")[1] === "w");
      if (!line || st.next) return;
      const key = st.key;
      setResult((r) => {
        const lines = r.key === key ? [...r.lines] : [];
        lines[line.id - 1] = line;
        return { key, lines };
      });
    };
    w.postMessage("uci");
    s.current.busy = false;
    start();
    return () => w.terminate();
  }, []);
  useEffect(() => {
    s.current.next = over ? null : { fen, count, only };
    if (s.current.busy) worker.current?.postMessage("stop");
    else start();
  }, [fen, count, over, only]);
  return { lines: !over && result.key === fen + count + only ? result.lines : [], error };
}
