import { CATEGORIE, type RoundProps } from '../lib/round';

// Testatina in cima alle schermate di gioco: categoria, round, narratore. L'edizione si cambia in home.
export default function RoundHeader({ state }: Pick<RoundProps, 'state'>) {
  const r = state.round!;
  const mine = r.narrator_id === state.me;
  const narr = state.players.find((p) => p.id === r.narrator_id);
  return (
    <nav className="capsule" aria-label="Round">
      <span className="cap-main">
        {(r.category ?? r.pending_category)
          ? <span className="cap-cat">{CATEGORIE[(r.category ?? r.pending_category)!] ?? r.category ?? r.pending_category}</span>
          : <span className="cap-cat">Si gira il tamburo</span>}
        <span className="cap-meta">Round {r.idx + 1} di {r.total}</span>
      </span>
      {mine
        ? <span className="cap-chip"><span className="cap-who"><small>Narri</small><b>Tu</b></span></span>
        : narr && (
          <span className={`cap-chip${narr.connected ? '' : ' off'}`}>
            <span className="cap-who"><small>{narr.connected ? 'Narra' : 'Offline'}</small><b>{narr.name}</b></span>
          </span>
        )}
    </nav>
  );
}
