import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { getState, type GameState } from './api';
import type { Session } from './session';

// Stato della stanza: Realtime segnala "qualcosa è cambiato", poi si rilegge via get_state
// (così ognuno riceve solo ciò che gli spetta). Ricarica anche al ritorno in primo piano.
export function useRoomState(session: Session | null) {
  // Lo stato resta legato alla sessione che l'ha chiesto: nella stanza di prova, cambiando giocatore,
  // la schermata di prima resta finché non arriva quella nuova (niente "Caricamento" a ogni tocco).
  const [view, setView] = useState<{ of: Session; state: GameState } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realtime, setRealtime] = useState('idle');

  // Le risposte di una sessione vecchia (es. la stanza di ieri ripresa all'apertura) non devono toccare
  // quella nuova: un "stanza non trovata" arrivato in ritardo cancellava la sessione appena creata.
  const current = useRef(session);
  current.current = session;

  const refresh = useCallback(async () => {
    if (!session) return;
    try { const s = await getState(session); if (current.current === session) { setView({ of: session, state: s }); setError(null); } }
    catch (e) {
      if (current.current !== session) return;
      setView((v) => (v && v.of !== session ? null : v)); // cambio di giocatore fallito: non si resta su quello di prima
      setError((e as Error).message);
    }
  }, [session]);
  const latest = useRef(refresh);
  latest.current = refresh;

  const code = session?.code ?? null;
  useEffect(() => { setError(null); void refresh(); }, [refresh]);

  // Il canale dipende solo dalla stanza: cambiando giocatore nella stanza di prova resta aperto.
  useEffect(() => {
    if (!code) return;
    const reload = () => void latest.current();
    const ch = supabase.channel(`room-${code}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_code=eq.${code}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${code}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rounds', filter: `room_code=eq.${code}` }, reload)
      .subscribe((s) => { setRealtime(s); if (s === 'SUBSCRIBED') reload(); });
    const onVis = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void supabase.removeChannel(ch); };
  }, [code]);

  const ok = view && view.of.code === code ? view : null;
  return { state: ok?.state ?? null, owner: ok?.of ?? null, error, realtime, refresh };
}
