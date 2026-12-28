import { useEffect, useMemo, useState } from 'react';
import { startWriting } from '../../lib/api';
import { archiveHole, censorPreview } from '../../lib/censor';
import { CATEGORIE, timerOn, type RoundProps } from '../../lib/round';
import { useAct } from '../../lib/useAct';
import { vibrate } from '../../lib/drum';
import RoundHeader from '../../components/RoundHeader';
import Sentence from '../../components/Sentence';
import ReportFact from '../../components/ReportFact';
import Toast from '../../components/Toast';

// Tamburo fermo: il narratore vede la frase intera, senza nulla censurato, e tocca le parole da nascondere.
// "Applica la censura consigliata" applica la censura dell'archivio, "Azzera" toglie tutto. Se la scelta coincide
// con l'archivio si pubblica come un round normale.
export default function Censor({ session, state, refresh, onDone }: RoundProps & { onDone: () => void }) {
  const r = state.round!;
  const tokens = r.tokens!;
  const archive = useMemo(() => archiveHole(tokens), [tokens]);
  const [sel, setSel] = useState<Set<number>>(() => new Set());
  const [swapped, setSwapped] = useState(false); // frase scartata: tutto fermo finché non arriva la nuova
  const act = useAct(refresh);
  const { err, run } = act;
  const busy = act.busy || swapped;
  useEffect(() => { // se la rilettura fallisce si riprova, altrimenti la schermata resterebbe ferma
    if (!swapped) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [swapped, refresh]);
  useEffect(() => { window.scrollTo(0, 0); }, []); // anche quando arriva una frase nuova
  const pv = censorPreview(tokens, sel);
  const isArchive = sel.size === archive.size && [...sel].every((i) => archive.has(i));
  const timer = timerOn(state);
  const [scelta, setScelta] = useState<number | null>(null); // durata toccata dal narratore; senza, 60 o 90 secondi in base alle parole
  const secs = scelta ?? (pv.words > 6 && !isArchive ? 90 : 60);
  const problem = sel.size === 0 ? 'Tocca almeno una parola da censurare'
    : !pv.kept ? 'Lascia almeno una parola visibile'
    : pv.holes > 3 ? `${pv.holes} censure: al massimo 3, unisci le parole censurate` : '';

  const toggle = (i: number) => {
    const n = new Set(sel); if (n.has(i)) n.delete(i); else n.add(i);
    setSel(n); vibrate(5);
  };
  const publish = () => run(async () => {
    await startWriting(session, isArchive ? undefined : [...sel].sort((a, b) => a - b), timer ? secs : undefined);
    vibrate(12); onDone();
  });

  return (
    <main className="page">
      <RoundHeader state={state} />
      <div className="stack">
        <h1 className="head sm">Scegli cosa censurare</h1>
        <p className="lede">Tocca le parole da nascondere, oppure applica la censura consigliata: gli altri vedranno solo le parole che lasci.</p>
      </div>
      <div className="secret" data-label={`Riservato al narratore${r.pending_category ? ' · ' + (CATEGORIE[r.pending_category] ?? r.pending_category) : ''}`}>
        <p className="censor-text">
          {tokens.map((t, i) => (
            <span key={i}>{t.sp && ' '}{t.w
              ? <button className={`tok${sel.has(i) ? ' on' : ''}${t.h ? ' arch' : ''}`} aria-pressed={sel.has(i)} disabled={busy} onClick={() => toggle(i)}>{t.t}</button>
              : <span className="punct">{t.t}</span>}</span>
          ))}
        </p>
        <p className="censor-legend"><span className="arch-mark">sottolineato</span> la censura consigliata</p>
      </div>
      <div className="censor-tools">
        <button className="btn" disabled={busy || isArchive} onClick={() => { setSel(new Set(archive)); vibrate(8); }}>Applica la censura consigliata</button>
        <button className="btn link" disabled={busy || sel.size === 0} onClick={() => setSel(new Set())}>Azzera</button>
      </div>
      <div className="stack">
        <span className="label">Gli altri vedranno</span>
        <Sentence frase={pv.frase} quote censor />
        <span className={`censor-count${problem ? ' bad' : ''}`}>
          {problem || `${pv.words} ${pv.words === 1 ? 'parola censurata' : 'parole censurate'} · ${pv.holes} ${pv.holes === 1 ? 'censura' : 'censure'}`}
        </span>
      </div>
      {timer && (
        <div className="rules-row"><b>Secondi per scrivere</b>
          <div className="seg">
            {[60, 90, 120].map((n) => <button key={n} className={secs === n ? 'on' : ''} aria-pressed={secs === n} disabled={busy} onClick={() => { setScelta(n); vibrate(5); }}>{n}</button>)}
          </div>
        </div>
      )}
      <div className="actions">
        <button className={`btn primary${busy ? ' busy' : ''}`} disabled={busy || !!problem} onClick={publish}>Manda in stampa</button>
        <Toast msg={err} />
        <ReportFact session={session} disabled={busy} refresh={refresh} onSwapped={() => setSwapped(true)} />
      </div>
    </main>
  );
}
