import { useMemo } from 'react';
import type { GameState, RoundState } from '../lib/api';
import type { Session } from '../lib/session';
import Lobby from '../screens/Lobby';
import EdizioneStraordinaria from '../components/EdizioneStraordinaria';
import Home from '../screens/Home';
import Finished from '../screens/Finished';
import Writing from '../screens/round/Writing';
import Reading from '../screens/round/Reading';
import Censor from '../screens/round/Censor';
import Voting from '../screens/round/Voting';
import Reveal from '../screens/round/Reveal';
import Explain from '../screens/round/Explain';
import Scores from '../screens/round/Scores';
import RoundHeader from '../components/RoundHeader';
import Drum from '../components/Drum';
import CategoryReveal from '../components/CategoryReveal';
import { FINALI } from './finale';

// Solo in sviluppo (npm run dev): /?anteprima=lobby|tamburo|censura|censurato|scrive|scrive-doppi|doppi|segnalata|segnalata2|narratore|narratore2|lettura|ascolta|vota|saltato|rivela|spiega|punti|fine|fine-pari|fine-12|fine-zero|fine-senza
const S: Session = { code: 'KUBO', playerId: 'p1', secret: 's' };
const P = ['Dom', 'Giulia', 'Ale', 'Bea', 'Marco'].map((name, i) => ({ id: `p${i + 1}`, name, score: [7, 9, 4, 6, 2][i], seat: i, connected: i !== 4 }));
const FRASE = "Alla fine degli anni Novanta l'NSA vietò il Furby nei suoi uffici perché temeva che ____.";

function state(round: Partial<RoundState> | null, me = 'p1', phase = 'playing'): GameState {
  return {
    now: new Date().toISOString(), me, players: P,
    room: { code: 'KUBO', host_player_id: 'p1', settings: { giri: 2, dark: false, estremi: false, timer: true }, phase, round_index: 2 },
    round: round && { id: 1, idx: 2, total: 10, narrator_id: 'p2', phase: 'writing', category: 'Pop culture', jolly: false,
      deadline_at: new Date(Date.now() + 42000).toISOString(), bluff_count: 2, vote_count: 0, frase: FRASE, holes: 1, ...round },
  };
}
const VERA = 'imparasse segreti e li ripetesse in giro';
const TOKENS = FRASE.replace('____', `\u0000${VERA}\u0001`).replace(/\.$/, ' .').split(' ').reduce<{ list: { t: string; sp: boolean; h: number; w: boolean }[]; h: number }>((acc, raw, i) => {
  const start = raw.startsWith('\u0000'); const end = raw.endsWith('\u0001'); const t = raw.replace(/[\u0000\u0001]/g, '');
  const h = start ? 1 : acc.h;
  acc.list.push({ t, sp: i > 0 && t !== '.', h, w: t !== '.' }); acc.h = end ? 0 : h; return acc;
}, { list: [], h: 0 }).list;
const OPTS = [
  { id: 1, parts: ["cantasse l'inno sovietico al buio"] },
  { id: 2, parts: ['imparasse segreti e li ripetesse in giro'], is_true: true },
  { id: 3, parts: ['le sue pile mandassero in tilt i radar'], mine: true },
  { id: 4, parts: ['gli impiegati ci giocassero invece di lavorare'] },
];

export default function Anteprima({ which }: { which: string }) {
  const noop = () => {};
  const st = useMemo(() => ({
    lobby: state(null, 'p1', 'lobby'),
    scrive: state({ my_bluff: null }),
    'scrive-doppi': state({ my_bluff: null, deadline_at: null, my_bonus: { seen: false } }),
    doppi: state({ my_bluff: null, deadline_at: null, my_bonus: { seen: true } }),
    narratore: state({ truth: ['imparasse segreti e li ripetesse in giro'], live: [
      { player_id: 'p3', parts: ["cantasse l'inno sovietico al buio"], original: null, changed: false },
      { player_id: 'p1', parts: ['le sue pile mandassero in tilt i radar'], original: ['le sue pile mandasero in tilt i radar'], changed: false },
      { player_id: 'p4', parts: ['gli impiegati ci giocassero invece di lavorare'], original: null, changed: true, flagged: true },
    ] }, 'p2'),
    segnalata: state({ my_bluff: ['gli impiegati ci giocassero invece di lavorare'], my_flagged: true }),
    segnalata2: state({ frase: '____ Sole ____.', holes: 2, custom: true, my_bluff: ['Una bambina inglese trovò', 'nel tè del nonno'], my_flagged: true, my_flag_parts: [2] }),
    narratore2: state({ frase: '____ Sole ____.', holes: 2, custom: true, truth: ["L'elio fu scoperto prima nel", 'che sulla Terra'], live: [
      { player_id: 'p3', parts: ['Una bambina inglese trovò', 'nel tè del nonno'], original: null, changed: false },
      { player_id: 'p1', parts: ['Il primo nome era', 'perché brillava'], original: null, changed: false, flagged: true, flag_parts: [1] },
    ] }, 'p2'),
    lettura: state({ phase: 'reading', options: [
      { ...OPTS[0], authors: ['p3'] }, { ...OPTS[1] },
      { ...OPTS[2], authors: ['p1'], original: ['le sue pile mandasero in tilt i radar'] }, { ...OPTS[3], authors: ['p4'] },
    ] }, 'p2'),
    ascolta: state({ phase: 'reading', option_count: 4 }),
    vota: state({ phase: 'voting', options: OPTS, voted: ['p3'], my_vote: null }),
    votato: state({ phase: 'voting', options: OPTS, voted: ['p1', 'p3'], my_vote: 2 }),
    saltato: state({ phase: 'voting', options: OPTS, voted: ['p1', 'p3'], my_vote: null }),
    rivela: state({ phase: 'reveal', revealed: true, bonus_player: 'p3', options: [
      { ...OPTS[0], is_true: false, authors: ['p3'], voters: ['p4'] },
      { ...OPTS[1], voters: ['p1', 'p5'] },
      { ...OPTS[2], is_true: false, authors: ['p1'], voters: [] },
      { ...OPTS[3], is_true: false, authors: ['p4', 'p5'], voters: ['p3'] },
    ] }),
    rivelanarr: state({ phase: 'reveal', revealed: false, options: [
      { ...OPTS[0], is_true: false, authors: ['p3'], voters: ['p4'] },
      { ...OPTS[1], voters: ['p1', 'p5'] },
      { ...OPTS[2], is_true: false, authors: ['p1'], voters: [] },
      { ...OPTS[3], is_true: false, authors: ['p4', 'p5'], voters: ['p3'] },
    ] }, 'p2'),
    spiega: state({ phase: 'explain', truth: ['imparasse segreti e li ripetesse in giro'],
      spiegazione: "Nel 1999 un memorandum interno dell'agenzia vietò i Furby negli edifici di Fort Meade: si credeva, a torto, che il pupazzo registrasse le conversazioni. In realtà non aveva alcuna memoria audio, ma il divieto restò in vigore per anni." }),
    punti: state({ phase: 'scores', points: { p1: 1, p2: 0, p3: 2, p4: 1 } }),
    tamburo: state({ phase: 'picking', category: null }, 'p2'),
    censura: state({ phase: 'picking', category: null, pending: true, pending_category: 'Pop culture', tokens: TOKENS }, 'p2'),
    censurato: state({ custom: true, frase: '____ il Furby ____.', holes: 2, write_secs: 90, my_bluff: null }),
  }), []);
  const p = { session: S, refresh: noop };
  const fine = FINALI[which];
  if (fine) return <Finished session={S} state={{ ...state(null, 'p1', 'finished'), players: fine.players }} demo={fine.stats} onLeft={noop} />;
  switch (which) {
    case 'home': return <Home onSession={noop} />;
    case 'categoria': return <CategoryReveal face={new URLSearchParams(location.search).get('cat') ?? 'Food & Drink'} onDone={noop} />;
    case 'edizione': return <><Lobby session={S} state={state(null, 'p1', 'lobby')} refresh={noop} onLeft={noop} /><EdizioneStraordinaria state={state({ phase: 'picking' })} onDone={noop} /></>;
    case 'tutorial': localStorage.removeItem('balle:tutorial-v2'); return <Home onSession={noop} />;
    case 'lobby': return <Lobby {...p} state={st.lobby} onLeft={noop} />;
    case 'scrive': return <Writing {...p} state={st.scrive} />;
    case 'scrive-doppi': case 'doppi': return <Writing {...p} state={st[which]} />;
    case 'censura': return <Censor {...p} state={st.censura} onDone={noop} />;
    case 'censurato': return <Writing {...p} state={st.censurato} />;
    case 'narratore': return <Writing {...p} state={st.narratore} />;
    case 'segnalata': return <Writing {...p} state={st.segnalata} />;
    case 'segnalata2': return <Writing {...p} state={st.segnalata2} />;
    case 'narratore2': return <Writing {...p} state={st.narratore2} />;
    case 'lettura': return <Reading {...p} state={st.lettura} />;
    case 'ascolta': return <Reading {...p} state={st.ascolta} />;
    case 'vota': return <Voting {...p} state={st.vota} />;
    case 'votato': return <Voting {...p} state={st.votato} />;
    case 'saltato': return <Voting {...p} state={st.saltato} />;
    case 'rivela-narratore': return <Reveal {...p} state={st.rivelanarr} />;
    case 'rivela': return <Reveal {...p} state={st.rivela} />;
    case 'spiega': return <Explain {...p} state={st.spiega} />;
    case 'punti': return <Scores {...p} state={st.punti} />;
    default: {
      const dark = which === 'tamburo-dark';
      return (
        <main className="page">
          <RoundHeader state={st.tamburo} />
          <div><h1 className="head">Tocca a te, Giulia</h1><p className="lede">Afferra il tamburo, dagli una spinta e lascialo andare.</p></div>
          <Drum dark={dark} interactive onSpin={() => new Promise((r) => setTimeout(() => r(dark ? 'Dark/Politically incorrect' : 'Science'), 300))} />
        </main>
      );
    }
  }
}
