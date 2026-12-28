import { CATEGORIE, type RoundProps } from '../lib/round';
import ScoresMenu from './ScoresMenu';
import ThemeButton from './ThemeButton';

// Testatina in cima alle schermate di gioco: round e narratore, classifica a tendina, cambio di edizione.
// Sotto, la categoria su una fascia rossa a tutta larghezza: i giocatori la dimenticavano (Dom, 28/12/2026).
export default function RoundHeader({ state }: Pick<RoundProps, 'state'>) {
  const r = state.round!;
  const mine = r.narrator_id === state.me;
  const narr = state.players.find((p) => p.id === r.narrator_id);
  const cat = r.category ?? r.pending_category;
  return (
    <header className="round-top">
      <nav className="capsule" aria-label="Round">
        <span className={`cap-main${mine || narr?.connected ? '' : ' off'}`}>
          <span className="cap-meta">Round {r.idx + 1} di {r.total}</span>
          <b className="cap-who">{mine ? 'Narri tu' : narr && `${narr.connected ? 'Narra' : 'Offline:'} ${narr.name}`}</b>
        </span>
        {r.phase !== 'scores' && <ScoresMenu state={state} />}
        <ThemeButton />
      </nav>
      {cat && <p className="cat-band"><span>Categoria</span><b>{CATEGORIE[cat] ?? cat}</b></p>}
    </header>
  );
}
