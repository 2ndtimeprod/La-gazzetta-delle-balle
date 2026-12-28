import { useEffect, useRef, useState } from 'react';
import { closeWriting, seeBonus, submitBluff } from '../../lib/api';
import { CATEGORIE, everyone, needed, roles, type RoundProps } from '../../lib/round';
import { useAct } from '../../lib/useAct';
import { useCountdown } from '../../lib/useCountdown';
import { vibrate } from '../../lib/drum';
import RoundHeader from '../../components/RoundHeader';
import Sentence from '../../components/Sentence';
import Toast from '../../components/Toast';
import LiveBluffs from './LiveBluffs';
import FlagAlert from '../../components/FlagAlert';

const C = 2 * Math.PI * 34;

// Cronometro ad anello; il titolo della schermata gli sta accanto.
function Ring({ left, total }: { left: number; total: number }) {
  return (
    <span className="ring" role="timer" aria-label={`${left} secondi`}>
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <circle className="track" cx="42" cy="42" r="34" />
        <circle className="bar" cx="42" cy="42" r="34" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(1, left / total)))} />
      </svg>
      <span className="ring-num"><b>{left}</b><small>SEC</small></span>
    </span>
  );
}

function Pips({ done, total }: { done: number; total: number }) {
  return <span className="pips" aria-label={`${done} di ${total}`}>{Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? 'on' : ''} />)}</span>;
}

export default function Writing({ session, state, refresh }: RoundProps) {
  const r = state.round!;
  const { err, busy, run } = useAct(refresh);
  const { isNarrator, canAdvance } = roles(state);
  const left = useCountdown(r.deadline_at, state.now);
  const holes = r.holes ?? 1;
  const [parts, setParts] = useState<string[]>(() => r.my_bluff ?? Array(holes).fill(''));
  const closed = useRef(false);
  const flagged = !!r.my_flagged;
  // censure da cambiare (da 1): quelle segnalate, o tutte se il narratore non ha scelto
  const toFix = flagged ? (r.my_flag_parts ?? Array.from({ length: holes }, (_, i) => i + 1)) : [];
  // con più censure si dice sempre quali, anche se sono tutte: "le censure 1, 2 e 3"
  const what = holes > 1
    ? (toFix.length === 1 ? `la censura ${toFix[0]}` : `le censure ${toFix.slice(0, -1).join(', ')} e ${toFix[toFix.length - 1]}`) : 'la tua balla';
  const cat = r.category ? (CATEGORIE[r.category] ?? r.category) : null;

  // il narratore ha segnalato la balla come troppo simile: una vibrazione per farsene accorgere
  // e un avviso a tutto schermo che resta finché non lo tocca (torna se viene segnalato di nuovo)
  const [alertOn, setAlertOn] = useState(false);
  const fixKey = toFix.join(',');
  useEffect(() => { setAlertOn(flagged); if (flagged) vibrate([20, 60, 20]); }, [flagged, fixKey]);

  // Balla rifiutata perché troppo simile: stesso avviso a tutto schermo, senza dire a quale risposta somiglia.
  const [rejected, setRejected] = useState(false);
  const send = async () => {
    try { await submitBluff(session, parts); vibrate(12); }
    catch (e) {
      if (['too_close', 'duplicate', 'still_close'].includes((e as Error).cause as string)) { setRejected(true); vibrate([20, 60, 20]); }
      throw e;
    }
  };
  // Punti doppi: avviso privato all'arrivo della frase; valgono da quando lo si chiude.
  const bonus = !isNarrator && !!r.my_bonus;
  const [bonusRead, setBonusRead] = useState(false);
  const closeBonus = () => { setBonusRead(true); seeBonus(session).then(refresh, () => setBonusRead(false)); };
  useEffect(() => { if (bonus && !r.my_bonus!.seen) vibrate([20, 60, 20]); }, [bonus]); // eslint-disable-line react-hooks/exhaustive-deps

  // Allo scadere chiunque chiude la scrittura (il server accetta solo dopo la scadenza).
  useEffect(() => {
    if (r.deadline_at && left === 0 && !closed.current) { closed.current = true; closeWriting(session).then(refresh, refresh); }
  }, [left, r.deadline_at, session, refresh]);

  const sent = r.my_bluff != null;
  const same = sent && r.my_bluff!.every((x, i) => x === parts[i].trim());
  const fixed = toFix.every((n) => parts[n - 1].trim() !== r.my_bluff?.[n - 1]);
  const ready = parts.every((p) => p.trim().length > 0);
  // senza cronometro si aspettano tutti, anche chi risulta offline (telefono bloccato mentre pensa)
  const total = r.deadline_at ? needed(state) : everyone(state);

  return (
    <main className="page">
      <RoundHeader state={state} />
      {(() => {
        const title = isNarrator ? 'La verità, solo per te' : flagged ? 'Cambia la tua balla' : sent ? 'Balla in pagina' : 'Scrivi la tua balla';
        return r.deadline_at
          ? <div className={`timer${left <= 10 ? ' low' : ''}`}><Ring left={left} total={r.write_secs ?? 60} /><h1 className="head sm">{title}</h1></div>
          : <div className="stack"><h1 className="head sm">{title}</h1><p className="label">Senza cronometro: si va avanti quando hanno scritto tutti</p></div>;
      })()}

      {isNarrator ? (
        <>
          <div className="secret" data-label="Riservato al narratore"><Sentence frase={r.frase!} parts={r.truth} /></div>
          <p className="lede">Le balle arrivano qui appena scritte: correggi i refusi intanto. Non far trapelare nulla.</p>
          <LiveBluffs session={session} state={state} refresh={refresh} />
        </>
      ) : (
        <>
          <div className="news"><p className="news-top"><span>Notizia vera, censurata</span>{cat && <b>{cat}</b>}</p><Sentence frase={r.frase!} parts={sent && same ? r.my_bluff! : undefined} censor={r.custom} /></div>
          {bonus && (r.my_bonus!.seen || bonusRead) && <p className="flag-note"><b>Punti doppi:</b> in questo round ogni voto alla tua balla vale 2. Non dirlo a nessuno.</p>}
          {flagged && (
            <p className="flag-note" role="alert"><b>Il narratore ti chiede di cambiare {what}:</b> somiglia troppo a un'altra risposta. Finché non la cambi la balla non è consegnata.</p>
          )}
          {parts.map((v, i) => (
            <div className="field" key={i}>
              <label className="label" htmlFor={`b${i}`}>{holes > 1 ? `Censura ${i + 1}` : 'La tua balla'}{toFix.includes(i + 1) ? ' · da cambiare' : ''}</label>
              {(() => {
                const fp = { id: `b${i}`, className: `input${toFix.includes(i + 1) ? ' to-fix' : ''}`, maxLength: r.custom ? 200 : 80, value: v, autoComplete: 'off', autoCapitalize: 'none',
                  autoFocus: i === 0 && !sent, placeholder: 'Deve sembrare vera', enterKeyHint: (i === holes - 1 ? 'send' : 'next') as 'send' | 'next',
                  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setParts(parts.map((x, j) => (j === i ? e.target.value : x))) };
                // nel round censurato dal narratore le censure possono essere lunghe: campo su più righe
                return r.custom ? <textarea {...fp} rows={2} /> : <input {...fp} />;
              })()}
            </div>
          ))}
        </>
      )}

      {alertOn && !isNarrator ? (
        <FlagAlert kicker="Dal narratore" title={`Cambia ${what}`} cta="Ho capito, la cambio" onClose={() => setAlertOn(false)}>
          Somiglia troppo a un'altra risposta. Finché non la cambi la balla non è consegnata.</FlagAlert>
      ) : rejected ? (
        <FlagAlert kicker="Non è andata in stampa" title="Cambia la tua balla" cta="Ho capito, la cambio" onClose={() => setRejected(false)}>
          Troppo simile a una risposta. {sent && !flagged ? 'Per ora resta quella che avevi mandato prima.' : 'Non è stata consegnata: scrivine una diversa e rimandala.'}</FlagAlert>
      ) : bonus && !r.my_bonus!.seen && !bonusRead && (
        <FlagAlert kicker="Riservato a te" title="Punti doppi" cta="Ho capito, acqua in bocca" onClose={closeBonus}>
          In questo round ogni voto alla tua balla vale 2 punti invece di 1. Gli altri lo scopriranno solo alla rivelazione.</FlagAlert>
      )}
      <div className="actions">
        {(isNarrator || canAdvance) && <div className="progress"><span className="label">Balle consegnate</span><Pips done={r.bluff_count} total={total} />{r.bluff_count < total && <i className="live" />}</div>}
        {!isNarrator && (
          <button className={`btn primary${busy ? ' busy' : ''}`} disabled={busy || !ready || same || !fixed}
            onClick={() => run(send)}>
            {flagged ? (!fixed ? `Prima cambia ${what}` : 'Manda la nuova balla') : sent ? (same ? 'Consegnata: puoi ancora cambiarla' : 'Correggi la balla') : 'Manda in stampa'}
          </button>
        )}
        {canAdvance && <button className="btn small" disabled={busy} onClick={() => run(() => closeWriting(session))}>Chiudi la scrittura ora</button>}
        <Toast msg={err} />
      </div>
    </main>
  );
}
