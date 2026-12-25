import type { Player, Stats } from './api';

// Pagelle di fine partita: a ogni giocatore un titolo e un commento ricavati dai voti.
// Si assegnano in ordine di classifica; un titolo già dato si ripete solo se non ne resta un altro adatto.
export type Pagella = { titolo: string; commento: string };

const uno = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
const vere = (n: number) => uno(n, 'notizia vera', 'notizie vere');
const voti = (n: number) => uno(n, 'voto', 'voti');

type Regola = { titolo: string; se: (s: Stats, max: { fooled: number; truths: number }) => boolean; commento: (s: Stats) => string };

const riassunto = (s: Stats) => !s.cast
  ? `Non ha mai votato${s.fooled ? `, ma le sue balle hanno preso ${voti(s.fooled)}` : ''}.`
  : s.truths
  ? `Ha riconosciuto ${vere(s.truths)} su ${s.cast}${s.fooled ? ` e preso ${voti(s.fooled)} con le sue balle` : ''}.`
  : `Nessuna notizia vera riconosciuta${s.fooled ? `, ${voti(s.fooled)} alle sue balle` : ''}.`;

const REGOLE: Regola[] = [
  { titolo: 'Assenza ingiustificata', se: (s) => !s.cast && !s.lies, commento: () => 'Né una balla né un voto in tutta la partita.' },
  { titolo: 'Penna avvelenata', se: (s, m) => s.fooled >= 2 && s.fooled === m.fooled, commento: (s) => `Le sue balle hanno preso ${voti(s.fooled)}.` },
  { titolo: 'Fiuto da cronista', se: (s) => s.cast >= 2 && s.truths === s.cast, commento: (s) => `${vere(s.truths)} su ${s.cast}: non ci casca mai.` },
  { titolo: 'Occhio lungo', se: (s, m) => s.truths >= 2 && s.truths === m.truths, commento: (s) => `Ha riconosciuto ${vere(s.truths)} su ${s.cast}.` },
  { titolo: 'Colpisce e abbocca', se: (s) => s.fooled >= 2 && s.cast - s.truths >= 2, commento: (s) => `Prende ${voti(s.fooled)} con le sue balle, poi crede a ${s.cast - s.truths} di quelle altrui.` },
  { titolo: 'Abbocca a tutto', se: (s) => s.cast >= 2 && !s.truths, commento: (s) => `${voti(s.cast)}, ${s.cast} balle bevute.` },
  { titolo: 'Doppio gioco', se: (s) => s.truths >= 2 && s.fooled >= 2, commento: riassunto },
  { titolo: 'Inchiostro sprecato', se: (s) => s.lies >= 2 && !s.fooled, commento: (s) => `${s.lies} balle scritte, neanche un voto.` },
];
const RIEMPITIVI = ['Senza infamia e senza lode', 'Può fare di più', 'Firma in crescita', 'Da rivedere'];

export function pagelle(sorted: Player[], stats: Record<string, Stats>): Record<string, Pagella> {
  const di = (p: Player): Stats => stats[p.id] ?? { cast: 0, truths: 0, lies: 0, fooled: 0, best: null };
  const max = { fooled: Math.max(0, ...sorted.map((p) => di(p).fooled)), truths: Math.max(0, ...sorted.map((p) => di(p).truths)) };
  const usati = new Set<string>();
  const out: Record<string, Pagella> = {};
  for (const p of sorted) {
    const s = di(p);
    const adatte = REGOLE.filter((r) => r.se(s, max));
    const r = adatte.find((x) => !usati.has(x.titolo));
    const libero = RIEMPITIVI.find((t) => !usati.has(t));
    const doppia = adatte[0];
    const nuova = r ? { titolo: r.titolo, commento: r.commento(s) }
      : libero && !(doppia && !s.cast) ? { titolo: libero, commento: riassunto(s) }
      : doppia ? { titolo: doppia.titolo, commento: doppia.commento(s) }
      : { titolo: RIEMPITIVI[0], commento: riassunto(s) };
    usati.add(nuova.titolo);
    out[p.id] = nuova;
  }
  return out;
}
