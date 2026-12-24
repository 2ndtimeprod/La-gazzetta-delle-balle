import type { Player } from '../lib/api';
import { useCountUp } from '../lib/useCountUp';
import { useFitText } from '../lib/useFitText';

type RowProps = { p: Player; pos: number; me: boolean; gain: number };

// Corpo del nome in base alla posizione, come i titoli di una prima pagina; un nome lungo si stringe finché entra.
const SIZES = [88, 60, 48, 38, 32];

function Row({ p, pos, me, gain, size }: RowProps & { size: number }) {
  const n = useCountUp(p.score, p.score - gain);
  const ref = useFitText<HTMLSpanElement>(`${p.name}${size}`);
  const corpo = `calc(${size}px * var(--board-k))`;
  return (
    <li className={pos === 1 ? 'lead' : ''} style={{ ['--corpo' as string]: corpo }}>
      <span className="nm" ref={ref}>{p.name}</span>
      {(me || !p.connected) && <span className="tag">{[me && 'tu', !p.connected && 'offline'].filter(Boolean).join(', ')}</span>}
      {gain > 0 && <span className="plus">+{gain}</span>}
      <span className="pts">{n}</span>
    </li>
  );
}

export default function Scoreboard({ players, me, gained }: { players: Player[]; me: string; gained?: Record<string, number> }) {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.seat - b.seat);
  const rank = (p: Player) => sorted.findIndex((x) => x.score === p.score) + 1; // a pari punti stesso posto e stesso corpo
  const crowded = sorted.filter((p) => rank(p) === 1).length > 2;
  const size = (p: Player) => SIZES[Math.min(rank(p) - 1 + (crowded ? 2 : 0), SIZES.length - 1)];
  return (
    <ol className="board">
      {sorted.map((p) => <Row key={p.id} p={p} pos={rank(p)} me={p.id === me} gain={gained?.[p.id] ?? 0} size={size(p)} />)}
    </ol>
  );
}
