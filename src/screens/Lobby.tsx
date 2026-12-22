import { useState } from 'react';
import { leaveRoom, movePlayer, setFixedNarrator, startGame, updateSettings, type GameState, type Settings } from '../lib/api';
import { clearSession, type Session } from '../lib/session';
import Avatar from '../components/Avatar';
import HostTools from '../components/HostTools';
import Masthead from '../components/Masthead';
import Toast from '../components/Toast';
import Waiting from '../components/Waiting';

type Props = { session: Session; state: GameState; onLeft: () => void; refresh: () => void };

export default function Lobby({ session, state, onLeft, refresh }: Props) {
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [manage, setManage] = useState(false);
  const { room, players, me } = state;
  const isHost = room.host_player_id === me;
  const st = room.settings;
  const enough = players.filter((p) => p.connected).length >= 3;
  const fixed = room.fixed_narrator ?? null;
  const turn = players.filter((p) => p.id !== fixed); // l'ordine in cui passa il ruolo di narratore

  const act = async (f: () => Promise<unknown>) => {
    try { await f(); setErr(''); refresh(); } catch (e) { setErr((e as Error).message); }
  };
  const set = (p: Partial<Settings>) => act(() => updateSettings(session, p));
  const leave = () => act(async () => { await leaveRoom(session); clearSession(session.code); onLeft(); });
  const share = async () => {
    const url = `${location.origin}${location.pathname}?c=${room.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Sotto Censura', text: `Entra nella stanza ${room.code}`, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    } catch { /* annullato */ }
  };

  const on = { timer: st.timer !== false, dibattito: st.dibattito !== false, dark: !!st.dark };
  const tile = (k: keyof typeof on, title: string) => (
    <button key={k} className={on[k] ? 'on' : ''} aria-pressed={on[k]} disabled={!isHost} onClick={() => set({ [k]: !on[k] })}>
      {title}<small>{on[k] ? 'acceso' : 'spento'}</small>
    </button>
  );
  const arrow = (d: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

  return (
    <main className="page">
      <Masthead meta={isHost && <button className="mast-action" aria-expanded={manage} onClick={() => setManage(!manage)}>Gestisci</button>} />
      {manage && <HostTools session={session} state={state} refresh={refresh} onClose={() => setManage(false)} />}
      <section className="code-row">
        <div><span className="label">Codice della stanza</span><h1 className="code">{room.code}</h1></div>
        <button className="btn small" onClick={share}>{copied ? 'Copiato' : 'Invita'}</button>
      </section>

      <section>
        <div className="roster-head"><h2>La redazione</h2><span className="label">{players.length} di 12{fixed ? '' : ', in ordine di turno'}</span></div>
        <ol className="roster">
          {players.map((p, i) => (
            <li key={p.id} className={p.connected ? '' : 'offline'}>
              <span className="no">{p.id === fixed ? '' : turn.indexOf(p) + 1}</span>
              <Avatar p={p} size="sm" />
              <span className="who">
                <span className="nm">{p.name}</span>
                <span className="tag">{[p.id === me && 'tu', p.id === room.host_player_id && 'direttore', p.id === fixed && 'narra sempre', !p.connected && 'offline'].filter(Boolean).join(', ')}</span>
              </span>
              {isHost && !fixed && (
                <span className="order">
                  <button aria-label={`${p.name} prima`} disabled={i === 0} onClick={() => act(() => movePlayer(session, p.id, -1))}>{arrow('M12 19V5M5 12l7-7 7 7')}</button>
                  <button aria-label={`${p.name} dopo`} disabled={i === players.length - 1} onClick={() => act(() => movePlayer(session, p.id, 1))}>{arrow('M12 5v14M5 12l7 7 7-7')}</button>
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className="rules">
        <div className="rules-row"><b>Giri</b>
          <div className="seg">
            {[1, 2, 3].map((g) => <button key={g} className={st.giri === g ? 'on' : ''} aria-pressed={st.giri === g} disabled={!isHost} onClick={() => set({ giri: g })}>{g}</button>)}
          </div>
        </div>
        <label className="rules-row"><b>Narratore</b>
          <select value={fixed ?? ''} disabled={!isHost} onChange={(e) => act(() => setFixedNarrator(session, e.target.value || null))}>
            <option value="">a turno</option>
            {players.map((p) => <option key={p.id} value={p.id}>sempre {p.name}</option>)}
          </select>
        </label>
        <div className="tiles">{tile('timer', 'Cronometro')}{tile('dibattito', 'Dibattito')}{tile('dark', 'Dark')}</div>
      </section>

      <div className="actions stuck">
        {isHost
          ? <button className="btn primary" disabled={!enough} onClick={() => act(() => startGame(session))}>
              {enough ? 'Si va in stampa' : 'Servono almeno 3 giocatori'}</button>
          : <Waiting>Il direttore sta impaginando la partita</Waiting>}
        {!isHost && <p className="muted">Le impostazioni le sceglie il direttore, cioè chi ha creato la stanza.</p>}
        <Toast msg={err} />
      </div>
      <button className="btn link" onClick={leave}>Esci dalla stanza</button>
    </main>
  );
}
