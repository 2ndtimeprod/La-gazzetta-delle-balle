import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../lib/api';

// Classifica a tendina, disponibile in ogni fase del round. Si chiude toccando fuori o cambiando fase.
export default function ScoresMenu({ state }: { state: GameState }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [open]);
  const players = state.players.filter((p) => p.id !== state.room.fixed_narrator) // il narratore fisso non gioca
    .sort((a, b) => b.score - a.score || a.seat - b.seat);
  return (
    <div className="scores-menu" ref={box}>
      <button className="theme-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        Classifica
        <svg className={open ? 'up' : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ol className="scores-drop">
          {players.map((p) => (
            <li key={p.id} className={p.id === state.me ? 'me' : ''}>
              <span className="no">{players.findIndex((x) => x.score === p.score) + 1}</span>
              <span className="nm">{p.name}{p.id === state.me && ' (tu)'}</span>
              <b>{p.score}</b>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
