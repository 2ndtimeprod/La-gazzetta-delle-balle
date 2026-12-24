import { useState } from 'react';
import { reportFact, type ReportReason } from '../lib/api';
import type { Session } from '../lib/session';
import { useAct } from '../lib/useAct';
import Toast from './Toast';

const MOTIVI: [ReportReason, string][] = [
  ['poco_interessante', 'Poco interessante'], ['scritta_male', 'Scritta male'],
  ['poco_strana', 'Poco strana'], ['altro', 'Altro'],
];

const show = (el: HTMLElement | null) => { el?.scrollIntoView({ block: 'nearest' }); }; // i motivi si aprono sotto il bordo dello schermo

// Temporaneo: il narratore scarta la frase con un motivo e ne riceve un'altra della stessa categoria.
// La frase scartata finisce in `fact_reports`, da rivedere. Per toglierlo basta non usarlo più in Censor.
export default function ReportFact({ session, disabled, refresh, onSwapped }: { session: Session; disabled: boolean; refresh: () => void; onSwapped: () => void }) {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState(false); // segnalata, ma la categoria non ha altre frasi
  const { err, busy, run } = useAct(refresh);
  const send = (m: ReportReason) => run(async () => {
    if (await reportFact(session, m)) onSwapped(); else setLast(true);
  });

  if (last) return <p className="muted" role="status" style={{ textAlign: 'center' }}>Segnalata. In questa categoria non ci sono altre frasi: gioca questa.</p>;
  if (!open) return <button className="btn link" disabled={disabled} onClick={() => setOpen(true)}>Segnala e cambia frase</button>;
  return (
    <div className="stack" ref={show}>
      <span className="label">Perché la scarti?</span>
      <div className="report-reasons">
        {MOTIVI.map(([id, t]) => <button key={id} className="btn small" disabled={busy || disabled} onClick={() => send(id)}>{t}</button>)}
      </div>
      <button className="btn link" disabled={busy} onClick={() => setOpen(false)}>Annulla</button>
      <Toast msg={err} />
    </div>
  );
}
