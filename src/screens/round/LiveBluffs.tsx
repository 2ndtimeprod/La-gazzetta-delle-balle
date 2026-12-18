import { useState } from 'react';
import { editBluff, flagBluff, type LiveBluff } from '../../lib/api';
import { nameOf, type RoundProps } from '../../lib/round';
import { useAct } from '../../lib/useAct';
import { vibrate } from '../../lib/drum';
import Sentence from '../../components/Sentence';
import Toast from '../../components/Toast';
import Pen from '../../components/PenIcon';

// Solo il narratore, durante la scrittura: ogni balla appare appena consegnata e si può già correggere.
// Se l'autore la riscrive, la correzione si perde e la balla è segnata come cambiata.
// "Troppo simile" avvisa in privato l'autore (senza dire se somiglia alla vera o a un'altra balla):
// finché non la riscrive la balla non conta come consegnata.
export default function LiveBluffs({ session, state, refresh }: RoundProps) {
  const r = state.round!;
  const { err, busy, run } = useAct(refresh);
  const [edit, setEdit] = useState<{ id: string; parts: string[] } | null>(null);
  // scelta delle censure da segnalare (solo con più censure): id dell'autore e censure scelte (da 1)
  const [pick, setPick] = useState<{ id: string; sel: number[] } | null>(null);
  const flag = (id: string, sel: number[]) => run(async () => { await flagBluff(session, id, sel); vibrate(8); setPick(null); });
  const live = r.live ?? [];
  const writers = state.players.filter((p) => p.id !== r.narrator_id && !p.kicked);
  const pending = writers.filter((p) => !live.some((b) => b.player_id === p.id));

  const card = (b: LiveBluff) => {
    const name = nameOf(state.players, b.player_id);
    if (edit?.id === b.player_id) {
      const same = edit.parts.every((p, i) => p.trim() === b.parts[i]);
      return (
        <div key={b.player_id} className="live-edit">
          <Sentence frase={r.frase!} parts={edit.parts.map((p) => p.trim())} small />
          {edit.parts.map((v, i) => (
            <input key={i} className="input" aria-label={`Balla di ${name}${edit.parts.length > 1 ? `, censura ${i + 1}` : ''}`} value={v}
              maxLength={r.custom ? 200 : 80} autoFocus={i === 0} autoComplete="off"
              onChange={(e) => setEdit({ ...edit, parts: edit.parts.map((x, j) => (j === i ? e.target.value : x)) })} />
          ))}
          <p className="orig">Scritta da {name}: {(b.original ?? b.parts).join(' · ')}</p>
          <div className="row2">
            <button className="btn small" disabled={busy} onClick={() => setEdit({ ...edit, parts: [...(b.original ?? b.parts)] })}>Ripristina</button>
            <button className="btn small" disabled={busy} onClick={() => setEdit(null)}>Annulla</button>
          </div>
          <button className={`btn small primary${busy ? ' busy' : ''}`} disabled={busy || same || edit.parts.some((p) => !p.trim())}
            onClick={() => run(async () => { await editBluff(session, b.player_id, edit.parts); vibrate(10); setEdit(null); })}>Salva la correzione</button>
        </div>
      );
    }
    return (
      <div key={b.player_id} className={`read-card in-arrivo${b.flagged ? ' flagged' : ''}`}>
        <span className="letter">{name.slice(0, 1).toUpperCase()}</span>
        <div>
          <Sentence frase={r.frase!} parts={b.parts} small />
          <span className={`sub${b.changed || b.flagged ? ' bad' : b.original ? ' k' : ''}`}>
            {name}{b.original ? ' · corretta da te' : ''}{b.changed ? ' · cambiata' : ''}{b.flagged ? ' · deve cambiarla' : ''}
          </span>
          {pick?.id === b.player_id ? (
            <div className="flag-pick">
              <span className="label">Quali censure sono troppo simili?</span>
              {b.parts.map((part, i) => {
                const on = pick.sel.includes(i + 1);
                return (
                  <button key={i} className={`flag-part${on ? ' on' : ''}`} aria-pressed={on}
                    onClick={() => setPick({ ...pick, sel: on ? pick.sel.filter((x) => x !== i + 1) : [...pick.sel, i + 1] })}>
                    <small>Censura {i + 1}</small>{part}
                  </button>
                );
              })}
              <div className="row2">
                <button className="btn small" disabled={busy} onClick={() => setPick(null)}>Annulla</button>
                <button className="btn small primary" disabled={busy || !pick.sel.length} onClick={() => flag(b.player_id, pick.sel)}>Fagliela cambiare</button>
              </div>
            </div>
          ) : (
            <button className="flag-btn" disabled={busy || !!edit || !!pick}
              onClick={() => b.flagged ? flag(b.player_id, []) : b.parts.length > 1 ? setPick({ id: b.player_id, sel: [] }) : flag(b.player_id, [1])}>
              {b.flagged ? `Togli la segnalazione${b.parts.length > 1 ? ` (${(b.flag_parts ?? b.parts.map((_, i) => i + 1)).map((x) => 'censura ' + x).join(', ')})` : ''}` : 'Troppo simile: fagliela cambiare'}
            </button>
          )}
        </div>
        <button className="pen" aria-label={`Correggi la balla di ${name}`} disabled={busy || !!edit}
          onClick={() => setEdit({ id: b.player_id, parts: [...b.parts] })}><Pen /></button>
      </div>
    );
  };

  return (
    <section className="stack">
      <h2 className="section-title"><span>Balle in arrivo</span><span>{live.length}/{writers.length}</span></h2>
      <div className="read-list">
        {live.map(card)}
        {pending.map((p) => <p key={p.id} className="live-wait">{p.name} sta scrivendo</p>)}
      </div>
      <Toast msg={err} />
    </section>
  );
}
