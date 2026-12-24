import { useEffect } from 'react';
import { heartbeat, type GameState } from '../lib/api';
import { saveSession, type Session } from '../lib/session';

// Cambiando giocatore la schermata compare subito: le animazioni d'ingresso (quasi 1 s) restano ai cambi di fase.
let fine = 0;
function senzaIngresso() {
  document.body.classList.add('prova-cambio');
  clearTimeout(fine);
  fine = window.setTimeout(() => document.body.classList.remove('prova-cambio'), 2000);
}

// Barra della stanza di prova: cambia giocatore con un tocco e tiene vivi i battiti di tutti.
export default function ProvaBar({ sessions, session, state, onPick }: {
  sessions: Session[]; session: Session; state: GameState | null; onPick: (s: Session) => void;
}) {
  useEffect(() => {
    const beat = () => sessions.forEach((s) => { heartbeat(s).catch(() => {}); });
    const t = setInterval(beat, 15000);
    return () => clearInterval(t);
  }, [sessions]);
  const nome = (id: string) => state?.players.find((p) => p.id === id)?.name ?? '?';
  return (
    <nav className="prova-bar" aria-label="Stanza di prova">
      <span>Prova:</span>
      {sessions.map((s) => (
        <button key={s.playerId} className={s.playerId === session.playerId ? 'on' : ''}
          onClick={() => { senzaIngresso(); saveSession(s); onPick(s); }}>
          {nome(s.playerId)}{state?.round?.narrator_id === s.playerId ? ' (N)' : ''}
        </button>
      ))}
    </nav>
  );
}
