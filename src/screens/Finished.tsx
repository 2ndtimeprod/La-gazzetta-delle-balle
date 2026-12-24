import { useEffect, useState } from 'react';
import { finalStats, type GameState, type Player, type Stats } from '../lib/api';
import { clearSession, type Session } from '../lib/session';
import { pagelle, type Pagella } from '../lib/pagelle';
import { useFitText } from '../lib/useFitText';
import Masthead from '../components/Masthead';
import Sentence from '../components/Sentence';

type VoceProps = { p: Player; me: boolean; voto?: Pagella };
const Tag = ({ p, me }: { p: Player; me: boolean }) => (
  me || !p.connected ? <span className="tag">{[me && 'tu', !p.connected && 'offline'].filter(Boolean).join(', ')}</span> : null
);

// Chi vince: nome e punti a tutta riga, più la sua balla più creduta dentro la frase.
function Primo({ p, me, voto, best }: VoceProps & { best?: Stats['best'] }) {
  const ref = useFitText<HTMLHeadingElement>(p.name);
  return (
    <section className="pg-primo">
      <div className="pg-testa"><h1 className="nm" ref={ref}>{p.name}</h1><Tag p={p} me={me} /><span className="pts">{p.score}</span></div>
      {voto && <><b className="pg-titolo">{voto.titolo}</b><p>{voto.commento}{best && ' La più creduta:'}</p></>}
      {best && <Sentence frase={best.frase} parts={best.parts} small />}
    </section>
  );
}

function Voce({ p, me, voto }: VoceProps) {
  const ref = useFitText<HTMLSpanElement>(p.name);
  return (
    <li>
      <span className="pts">{p.score}</span>
      <div>
        <div className="pg-nome"><span className="nm" ref={ref}>{p.name}</span><Tag p={p} me={me} /></div>
        {voto && <><b className="pg-titolo">{voto.titolo}</b><p>{voto.commento}</p></>}
      </div>
    </li>
  );
}

// Fine partita: le pagelle. Se le statistiche non arrivano restano nomi e punti.
export default function Finished({ session, state, onLeft, demo }: { session: Session; state: GameState; onLeft: () => void; demo?: Record<string, Stats> | null }) {
  const [stats, setStats] = useState<Record<string, Stats> | null>(demo ?? null);
  useEffect(() => {
    if (demo !== undefined) return; // anteprima
    let vivo = true; let t = 0;
    const carica = (prove: number) => finalStats(session).then((s) => { if (vivo) setStats(s); })
      .catch(() => { if (vivo && prove > 1) t = window.setTimeout(() => carica(prove - 1), 2000); });
    void carica(3);
    return () => { vivo = false; clearTimeout(t); };
  }, [session, demo]);

  const players = state.players.filter((p) => p.id !== state.room.fixed_narrator) // il narratore fisso non gioca
    .sort((a, b) => b.score - a.score || a.seat - b.seat);
  const top = players[0]?.score ?? 0;
  const pari = players.filter((p) => p.score === top).length;
  const primi = top > 0 && pari <= 3 ? pari : 0; // zero punti o troppi a pari merito: solo l'elenco
  const voti = stats ? pagelle(players, stats) : {};
  return (
    <main className="page">
      <Masthead meta="Finale" />
      <div className={`pagelle${primi > 1 ? ' pari' : ''}`}>
        <span className="label">Le pagelle: {top === 0 ? 'nessuno ha fatto punti' : pari > 1 ? `${pari} a pari merito` : 'vince'}</span>
        {players.slice(0, primi).map((p) => <Primo key={p.id} p={p} me={p.id === state.me} voto={voti[p.id]} best={primi === 1 ? stats?.[p.id]?.best : null} />)}
        <ol>{players.slice(primi).map((p) => <Voce key={p.id} p={p} me={p.id === state.me} voto={voti[p.id]} />)}</ol>
      </div>
      <div className="actions">
        <button className="btn primary" onClick={() => { clearSession(session.code); onLeft(); }}>Nuova partita</button>
      </div>
    </main>
  );
}
