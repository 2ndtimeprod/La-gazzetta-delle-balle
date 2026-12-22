import { advance } from '../../lib/api';
import { nextNarrator, roles, type RoundProps } from '../../lib/round';
import { useAct } from '../../lib/useAct';
import RoundHeader from '../../components/RoundHeader';
import Avatar from '../../components/Avatar';
import Scoreboard from '../../components/Scoreboard';
import Toast from '../../components/Toast';
import Waiting from '../../components/Waiting';

export default function Scores({ session, state, refresh }: RoundProps) {
  const r = state.round!;
  const { err, busy, run } = useAct(refresh);
  const { canAdvance } = roles(state);
  const last = r.idx + 1 >= r.total;
  const players = state.players.filter((p) => p.id !== state.room.fixed_narrator);
  const next = last ? undefined : nextNarrator(state);
  const title = !players.some((p) => p.score > 0) ? 'Ancora nessun punto' : r.idx === 0 ? 'In testa dopo il primo round' : `In testa dopo ${r.idx + 1} round`;
  return (
    <main className="page">
      <RoundHeader state={state} />
      <div>
        <h1 className="lede">{title}</h1>
        <Scoreboard players={players} me={state.me} gained={r.points} />
      </div>
      <div className="actions">
        {next && <div className="next"><Avatar p={next} size="lg" /><span><span className="label">Prossimo narratore</span><b>{next.name}</b></span></div>}
        {canAdvance
          ? <button className="btn primary" disabled={busy} onClick={() => run(() => advance(session, 'scores'))}>{last ? "Ultima edizione: vedi chi vince" : 'Prossimo round'}</button>
          : last && <Waiting>Si stampa l'edizione finale</Waiting>}
        <Toast msg={err} />
      </div>
    </main>
  );
}
