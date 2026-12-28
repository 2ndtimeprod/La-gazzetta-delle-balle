import { useState } from 'react';
import { advance, castVote, skipVote } from '../../lib/api';
import { creatore } from '../../lib/creatore';
import { everyone, roles, type RoundProps } from '../../lib/round';
import { useAct } from '../../lib/useAct';
import { vibrate } from '../../lib/drum';
import RoundHeader from '../../components/RoundHeader';
import Sentence from '../../components/Sentence';
import Toast from '../../components/Toast';
import Waiting from '../../components/Waiting';

const LETTERS = 'ABCDEFGHIJKLM';

// Fase "voting": le frasi intere, già corrette dal narratore (scegli, poi conferma).
export default function Voting({ session, state, refresh }: RoundProps) {
  const r = state.round!;
  const { err, busy, run } = useAct(refresh);
  const { me, isNarrator, canAdvance } = roles(state);
  const [pick, setPick] = useState<number | null>(null);
  const voted = !!r.voted?.includes(me);
  const skipped = voted && r.my_vote == null;
  const canVote = !isNarrator && !skipped; // il voto si cambia finché non hanno votato tutti
  const chosen = pick ?? r.my_vote ?? null;
  const same = voted && chosen === r.my_vote;
  const opts = r.options ?? [];
  const letter = (id: number) => LETTERS[opts.findIndex((o) => o.id === id)];

  const title = isNarrator ? 'Si vota' : skipped ? 'Voto saltato' : voted ? 'Voto depositato' : 'Qual è la notizia vera?';

  return (
    <main className="page">
      <RoundHeader state={state} />
      <h1 className="head sm">{title}</h1>
      <div className="opts">
        {opts.map((o, i) => (
          <button key={o.id} className={`opt${chosen === o.id ? ' on' : ''}${o.mine ? ' mine' : ''}`}
            disabled={!canVote || o.mine} onClick={() => { setPick(o.id); vibrate(6); }}>
            <span className="letter">{LETTERS[i]}</span>
            {o.mine ? <span>La tua balla: non puoi votarla</span> : <Sentence frase={r.frase!} parts={o.parts} small />}
          </button>
        ))}
      </div>
      <div className="actions">
        {(isNarrator || voted) && <Waiting>Hanno votato {r.voted?.length ?? 0} di {everyone(state)}</Waiting>}
        {canVote && (
          <button className={`btn primary${busy ? ' busy' : ''}`} disabled={busy || chosen == null || same}
            onClick={() => run(async () => { await castVote(session, chosen!); vibrate([10, 40, 10]); })}>
            {chosen == null ? 'Scegli una risposta' : same ? `Hai votato la ${letter(chosen)}: puoi cambiare` : voted ? `Cambio: voto la ${letter(chosen)}` : `Ci credo: voto la ${letter(chosen)}`}
          </button>
        )}
        {canVote && !voted && creatore() && (
          <button className="btn small" disabled={busy} onClick={() => run(() => skipVote(session))}>La so già: salto il voto</button>
        )}
        {canAdvance && <button className="btn small" disabled={busy} onClick={() => run(() => advance(session, 'voting'))}>Chiudi le votazioni e rivela</button>}
        <Toast msg={err} />
      </div>
    </main>
  );
}
