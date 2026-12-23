import { useEffect, useRef, useState } from "react";
import { encode, rank } from "./maia";
export function useMaia(fen: string, elo: number, on: boolean) {
  const worker = useRef<Worker | null>(null);
  const [res, setRes] = useState<{ id: string; moves: ReturnType<typeof rank>; error: string }>({ id: "", moves: [], error: "" });
  const id = `${elo} ${fen}`;
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);
  useEffect(() => {
    if (!on) return;
    const w = (worker.current ??= new Worker("/maia-worker.js"));
    w.onmessage = ({ data }) => {
      if (data.id === id) setRes({ id, moves: data.error ? [] : rank(fen, data.logits), error: data.error ?? "" });
    };
    w.onerror = () => setRes({ id, moves: [], error: "worker failed to start" });
    w.postMessage({ id, elo, tokens: encode(fen) });
  }, [id, on]);
  return on && res.id === id ? res : { id, moves: [], error: "" };
}
