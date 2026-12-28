import { advance } from '../../lib/api';
import { nameOf, roles, type RoundProps } from '../../lib/round';
import { useAct } from '../../lib/useAct';
import RoundHeader from '../../components/RoundHeader';
import Avatar from '../../components/Avatar';
import Sentence from '../../components/Sentence';
import Toast from '../../components/Toast';
import Waiting from '../../components/Waiting';

// Le balle compaiono una alla volta, la vera per ultima, ognuna col suo timbro.
// Prima le vede solo il narratore (autori, voti, punti); con "Mostra a tutti" arrivano su ogni telefono.
export default function Reveal({ session, state, refresh }: RoundProps) {
  const r = state.round!;
  const { err, busy, run } = useAct(refresh);
  const { canAdvance, isNarrator } = roles(state);
  const shown = !!r.revealed;
  const names = (ids?: string[]) => (ids ?? []).map((i) => nameOf(state.players, i));
  const opts = [...(r.options ?? [])].sort((a, b) => Number(a.is_true) - Number(b.is_true) || (a.voters?.length ?? 0) - (b.voters?.length ?? 0));
  const lies = opts.filter((o) => !o.is_true);
  const truth = opts.find((o) => o.is_true);
  const step = 0.55;
  const faces = (ids: string[]) => ids.map((id) => { const p = state.players.find((x) => x.id === id); return p && <Avatar key={id} p={p} />; });

  return (
    <main className="page">
      <RoundHeader state={state} />
      <div className="stack">
        <h1 className="head sm">Lo smascheramento</h1>
        <Sentence frase={r.frase!} quote censor={r.custom} />
      </div>
      {!shown && !isNarrator ? <Waiting>{nameOf(state.players, r.narrator_id)} sta guardando chi ci è cascato: tra poco lo svela a tutti</Waiting> : (
      <>
        <ul className="lies">
          {lies.map((o, i) => {
            const v = o.voters ?? [];
            const doppi = !!r.bonus_player && !!o.authors?.includes(r.bonus_player);
            return (
              <li key={o.id} className={v.length ? 'hit' : ''} style={{ animationDelay: `${i * step}s` }}>
                <b>{o.parts.join(' · ')}</b>
                <div className="rv-row">
                  <span>di {names(o.authors).join(', ')}{doppi && <b className="rv-doppi">punti doppi</b>}</span>
                  {v.length
                    ? <><span className="rv-who">{faces(v)}{v.length > 1 ? 'ci cascano' : 'ci casca'} {names(v).join(', ')}</span><span className="plus">+{v.length * (doppi ? 2 : 1)}</span></>
                    : <span>nessuno ci casca</span>}
                </div>
              </li>
            );
          })}
        </ul>
        {truth && (
          <section className="slab" style={{ animationDelay: `${lies.length * step}s` }}>
            <div className="slab-top"><h2>{truth.parts.join(' · ')}</h2><span className="stamp" style={{ animationDelay: `${lies.length * step + 0.35}s` }}>Vera</span></div>
            <div className="rv-row">
              {truth.voters?.length
                ? <><span className="rv-who">{faces(truth.voters)}{names(truth.voters).join(', ')} {truth.voters.length > 1 ? 'indovinano' : 'indovina'}</span><span className="plus">+1</span></>
                : <span>Nessuno ha indovinato</span>}
            </div>
          </section>
        )}
      </>)}
      <div className="actions">
        {isNarrator && !shown && <p className="label center">Per ora lo vedi solo tu</p>}
        {canAdvance
          ? <button className="btn primary" disabled={busy} onClick={() => run(() => advance(session, shown ? 'reveal:shown' : 'reveal'))}>
              {shown ? "Leggi l'articolo" : 'Mostra a tutti'}</button>
          : shown && <Waiting>Il narratore sta per leggere com'è andata</Waiting>}
        <Toast msg={err} />
      </div>
    </main>
  );
}
