import type { Player, Stats } from '../lib/api';

// Partite finte per l'anteprima delle pagelle: fine, fine-pari, fine-12, fine-zero, fine-senza (statistiche non arrivate).
const FURBY = "Alla fine degli anni Novanta l'NSA vietò il Furby nei suoi uffici perché temeva che ____.";
type Riga = [name: string, truths: number, fooled: number, cast?: number, lies?: number];
const partita = (righe: Riga[], senza = false) => {
  const players: Player[] = righe.map(([name, t, f], i) => ({ id: `p${i + 1}`, name, score: t + f, seat: i, connected: i !== 4 }));
  const stats: Record<string, Stats> = Object.fromEntries(righe.map(([, truths, fooled, cast = 4, lies = 4], i) => [`p${i + 1}`,
    { truths, fooled, cast, lies, best: fooled ? { frase: FURBY, parts: ["cantasse l'inno sovietico al buio"], votes: Math.min(2, fooled) } : null }]));
  return { players, stats: senza ? null : stats };
};
const BASE: Riga[] = [['Dom', 4, 1], ['Giulia', 2, 5], ['Ale', 2, 1], ['Bea', 1, 3], ['Marco', 0, 1]];
export const FINALI: Record<string, ReturnType<typeof partita>> = {
  fine: partita(BASE),
  'fine-senza': partita(BASE, true),
  'fine-pari': partita([['Dom', 4, 3], ['Massimiliano De Santis'.slice(0, 20), 2, 5], ['Ale', 1, 1], ['Bea', 0, 0]]),
  'fine-12': partita([['Dom', 4, 1, 11, 11], ['Mariantonietta Rossi', 7, 14, 11, 11], ['Ale', 2, 1, 11, 11], ['Bea', 1, 3, 11, 11], ['Marco', 0, 1, 11, 11], ['Gio', 3, 0, 11, 11],
    ['Francesca', 5, 5, 11, 11], ['Luca', 7, 2, 11, 11], ['Sara', 1, 1, 11, 11], ['Teo', 0, 0, 0, 0], ['Vale', 3, 3, 11, 11], ['Nico', 2, 0, 11, 11]]),
  'fine-zero': partita([['Dom', 0, 0, 0, 0], ['Ale', 0, 0, 0, 2], ['Bea', 0, 0, 0, 0]]),
};
