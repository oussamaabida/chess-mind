export type Line = { id: number; depth: number; cp?: number; mate?: number; pv: string[] };

/** Parse a UCI info line; scores are converted to White's point of view. */
export function parseInfo(s: string, whiteToMove: boolean): Line | null {
  const m = s.match(/^info .*?\bdepth (\d+).*?\bmultipv (\d+).*?\bscore (cp|mate) (-?\d+).*? pv (.+)$/);
  if (!m || /bound/.test(s)) return null;
  const v = Number(m[4]) * (whiteToMove ? 1 : -1);
  return { depth: +m[1], id: +m[2], [m[3]]: v, pv: m[5].trim().split(" ") };
}
