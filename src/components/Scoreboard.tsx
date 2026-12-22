import { useLayoutEffect, useRef } from 'react';
import type { Player } from '../lib/api';
import { useCountUp } from '../lib/useCountUp';

type RowProps = { p: Player; pos: number; me: boolean; gain: number };

// Corpo del nome in base alla posizione, come i titoli di una prima pagina; un nome lungo si stringe finché entra.
const SIZES = [88, 60, 48, 38, 32];

function Row({ p, pos, me, gain, size, showPos }: RowProps & { size: number; showPos?: boolean }) {
  const n = useCountUp(p.score, p.score - gain);
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current; if (!el) return;
      el.style.fontSize = '';
      const k = el.clientWidth / el.scrollWidth;
      if (k < 1) el.style.fontSize = `${Math.max(16, Math.floor(parseFloat(getComputedStyle(el).fontSize) * k) - 1)}px`;
    };
    fit(); document.fonts?.ready.then(fit);
  }, [p.name, size]);
  const corpo = `calc(${size}px * var(--board-k))`;
  return (
    <li className={pos === 1 ? 'lead' : ''} style={{ ['--corpo' as string]: corpo }}>
      {showPos && <span className="pos">{pos}</span>}
      <span className="nm" ref={ref}>{p.name}</span>
      {(me || !p.connected) && <span className="tag">{[me && 'tu', !p.connected && 'offline'].filter(Boolean).join(', ')}</span>}
      {gain > 0 && <span className="plus">+{gain}</span>}
      <span className="pts">{n}</span>
    </li>
  );
}

// Podio di fine partita: tre gradini stampati, il primo al centro e più alto.
function Pod({ p, pos, me }: Omit<RowProps, 'gain'>) {
  return (
    <div className={`pod p${pos}${me ? ' me' : ''}`}>
      <span className="nm">{p.name}</span>
      <span className="pts">{p.score}<small>{p.score === 1 ? 'punto' : 'punti'}</small></span>
      <span className="step" aria-label={`${pos}° posto`}>{pos}</span>
    </div>
  );
}

export default function Scoreboard({ players, me, gained, podium }: { players: Player[]; me: string; gained?: Record<string, number>; podium?: boolean }) {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.seat - b.seat);
  const top = podium && sorted.length >= 3 ? sorted.slice(0, 3) : [];
  const rest = sorted.slice(top.length);
  const rank = (p: Player) => sorted.findIndex((x) => x.score === p.score) + 1; // a pari punti stesso posto e stesso corpo
  const crowded = sorted.filter((p) => rank(p) === 1).length > 2;
  const size = (p: Player) => (podium ? 28 : SIZES[Math.min(rank(p) - 1 + (crowded ? 2 : 0), SIZES.length - 1)]);
  return (
    <>
      {top.length > 0 && (
        <section className="podium" aria-label="Podio">
          {top.map((p, i) => <Pod key={p.id} p={p} pos={i + 1} me={p.id === me} />)}
        </section>
      )}
      {rest.length > 0 && (
        <ol className="board" start={top.length + 1}>
          {rest.map((p) => <Row key={p.id} p={p} pos={rank(p)} me={p.id === me} gain={gained?.[p.id] ?? 0} size={size(p)} showPos={podium} />)}
        </ol>
      )}
    </>
  );
}
