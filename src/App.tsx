import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { configured } from './lib/supabase';
import { clearSession, lastSession, type Session } from './lib/session';
import { useRoomState } from './lib/useRoomState';
import { useHeartbeat } from './lib/useHeartbeat';
import Home from './screens/Home';
import Lobby from './screens/Lobby';
import Playing from './screens/Playing';
import Finished from './screens/Finished';
import './theme/fonts';
import './theme/tokens.css';
import './theme/base.css';
import './theme/game.css';
import './theme/pagelle.css';
import './theme/drum.css';
import './theme/tutorial.css';
import './theme/intro.css';
import './theme/catrev.css';
import './theme/debate.css';
import './theme/reading.css';
import './theme/censor.css';
import './theme/title.css';
import './theme/prova.css';
import ProvaBar from './components/ProvaBar';
import { loadProva } from './lib/prova';
import { creatore } from './lib/creatore';
import { InkFilter } from './components/Title';
import Intro from './components/Intro';
import EdizioneStraordinaria from './components/EdizioneStraordinaria';
import Tutorial from './components/Tutorial';
import Toast from './components/Toast';
import Waiting from './components/Waiting';

import Anteprima from './dev/Anteprima';
const ANTEPRIMA = import.meta.env.DEV ? new URLSearchParams(location.search).get('anteprima') : null;

creatore(); // /?creatore si salva all'apertura, anche se si rientra subito in una stanza

const DEAD = ['Stanza non trovata.', 'Sessione non valida.'];

function Screens() {
  const [session, setSession] = useState<Session | null>(() => lastSession());
  const { state, owner, error, refresh } = useRoomState(session);
  useHeartbeat(session, refresh);

  // Sessione salvata ma stanza sparita o giocatore non più valido: torna alla home. Se la stanza si era
  // caricata in questa visita, è stato il direttore (giocatore tolto o stanza chiusa): lo si dice in home.
  const [notice, setNotice] = useState('');
  const seen = useRef<string | null>(null);
  if (state && session) seen.current = session.code;
  useEffect(() => {
    if (!(session && error && DEAD.includes(error))) return;
    if (seen.current === session.code) {
      setNotice(error === 'Stanza non trovata.' ? 'La stanza è stata chiusa.'
        : 'Il direttore ti ha tolto dalla stanza. Rientra con il codice e lo stesso nome.');
    }
    clearSession(session.code); setSession(null);
  }, [session, error]);

  // Inizio partita: da 'lobby' a 'playing' si vede l'edizione straordinaria (non al rientro a partita in corso).
  const phase = state?.room.phase ?? null;
  const prev = useRef<string | null>(null);
  const [edi, setEdi] = useState(false);
  useEffect(() => {
    if (prev.current === 'lobby' && phase === 'playing') setEdi(true);
    prev.current = phase;
  }, [phase]);
  const endEdi = useCallback(() => setEdi(false), []);

  const code = session?.code;
  const prova = useMemo(() => (code ? loadProva(code) : null), [code]); // stesso array a ogni render: ProvaBar ci tiene il battito
  const view = (() => {
  if (ANTEPRIMA) return <Anteprima which={ANTEPRIMA} />;
  if (!configured) {
    return <main className="page"><Toast msg="Mancano VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY." /></main>;
  }
  if (!session) return <Home onSession={(s) => { setNotice(''); setSession(s); }} notice={notice} />;
  if (!state || !owner) return <main className="page"><Waiting>Caricamento della redazione</Waiting><Toast msg={error} /></main>;
  if (state.room.phase === 'lobby') {
    return <Lobby key={owner.playerId} session={owner} state={state} refresh={refresh} onLeft={() => setSession(null)} />;
  }
  if (state.room.phase === 'finished') return <Finished key={owner.playerId} session={owner} state={state} onLeft={() => setSession(null)} />;
  return <><Playing key={owner.playerId} session={owner} state={state} refresh={refresh} onLeft={() => setSession(null)} />{edi && <EdizioneStraordinaria state={state} onDone={endEdi} />}</>;
  })();
  return <>{view}{prova && session && <ProvaBar sessions={prova} session={session} state={state} onPick={setSession} />}</>;
}

export default function App() {
  return <><InkFilter /><Screens /><Intro /><Tutorial /></>;
}
