import { supabase } from './supabase';
import { saveSession, type Session } from './session';

export type Settings = { giri: number; dark: boolean; estremi: boolean; timer?: boolean; dibattito?: boolean }; // timer assente = acceso (stanze vecchie); le nuove nascono con timer false
export type Player = { id: string; name: string; score: number; seat: number; connected: boolean; debate_used?: boolean; kicked?: boolean };
export type Option = {
  id: number; parts: string[]; mine?: boolean;
  is_true?: boolean; authors?: string[]; voters?: string[]; original?: string[] | null;
};
export type LiveBluff = { player_id: string; parts: string[]; original: string[] | null; changed: boolean; flagged?: boolean; flag_parts?: number[] | null };
export type Token = { t: string; sp: boolean; h: number; w: boolean }; // parola della frase intera (h: buco dell'archivio)
export type RoundState = {
  id: number; idx: number; total: number; narrator_id: string; phase: string;
  category: string | null; jolly: boolean; drum_face?: string | null; drum_at?: string | null; deadline_at: string | null;
  bluff_count: number; vote_count: number;
  debate_by?: string | null; debate_until?: string | null;
  revealed?: boolean; live_rev?: number; live?: LiveBluff[];
  custom?: boolean; write_secs?: number; pending?: boolean; pending_category?: string; tokens?: Token[];
  frase?: string; holes?: number; truth?: string[]; spiegazione?: string;
  my_bluff?: string[] | null; my_flagged?: boolean; my_flag_parts?: number[] | null; submitted?: string[];
  my_bonus?: { seen: boolean } | null; bonus_player?: string | null; // punti doppi: in privato durante la mano, a tutti alla rivelazione
  options?: Option[]; option_count?: number; voted?: string[]; my_vote?: number | null; points?: Record<string, number>;
};
// Statistiche di fine partita (final_stats): voti dati, notizie vere riconosciute, balle scritte, voti presi, balla più creduta.
export type Stats = { cast: number; truths: number; lies: number; fooled: number; best: { frase: string; parts: string[]; votes: number } | null };
export type GameState = {
  now: string; me: string;
  room: { code: string; host_player_id: string; settings: Settings; phase: string; round_index: number; fixed_narrator?: string | null };
  round: RoundState | null; players: Player[];
};

const MESSAGES: Record<string, string> = {
  bad_name: 'Il nome deve avere da 1 a 20 caratteri.',
  room_not_found: 'Stanza non trovata.',
  game_started: 'La partita è già iniziata: si rientra solo se il direttore ti ha tolto, con lo stesso nome.',
  narrator_online: 'Il narratore è presente: comanda lui. Se ha problemi, toglilo dalla stanza.',
  not_allowed: 'Comanda il narratore.',
  kick_self: 'Non puoi togliere te stesso.',
  bad_player: 'Giocatore non trovato.',
  room_full: 'La stanza è piena (massimo 12).',
  name_taken: 'Questo nome è già preso nella stanza.',
  not_host: 'Solo chi ha creato la stanza può farlo.',
  too_few_players: 'Servono almeno 3 giocatori.',
  unauthorized: 'Sessione non valida.',
  not_narrator: 'Solo il narratore può farlo.',
  bad_phase: 'Azione non possibile in questa fase.',
  // stesso testo per too_close (la vera) e duplicate (un'altra balla): se fossero diversi si capirebbe qual è la vera
  too_close: 'Troppo simile a una risposta: scrivine una diversa.',
  edit_too_far: 'Correzione troppo diversa da quello che ha scritto il giocatore: solo maiuscole, accenti e refusi.',
  bad_censor: 'Si possono censurare solo parole.',
  nothing_kept: 'Lascia almeno una parola visibile.',
  too_many_holes: 'Al massimo 3 censure: unisci le parole censurate.',
  edit_true: 'La risposta vera non si corregge.',
  still_close: 'È ancora troppo simile: cambiala di più.',
  duplicate: 'Troppo simile a una risposta: scrivine una diversa.',
  bad_text: 'Testo non valido (1-80 caratteri).',
  bad_secs: 'Il cronometro può durare 60, 90 o 120 secondi.',
  bad_parts: 'Compila tutti i campi.',
  already_voted: 'Hai già votato.',
  own_bluff: 'Non puoi votare la tua balla.',
  no_facts: 'Fatti esauriti per questa categoria.',
  debate_off: 'Il dibattito è disattivato in questa stanza.',
  debate_narrator: 'Il narratore non può lanciare un dibattito.',
  debate_used: 'Hai già usato il tuo dibattito.',
  debate_running: 'C\'è già un dibattito in corso.',
  too_many_rooms: 'Troppe stanze aperte in questo momento: riprova tra poco.',
};

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(MESSAGES[error.message] ?? error.message, { cause: error.message });
  return data as T;
}

type Joined = { code: string; player_id: string; secret: string };
const toSession = (j: Joined): Session => ({ code: j.code, playerId: j.player_id, secret: j.secret });

export async function createRoom(name: string, settings?: Partial<Settings>): Promise<Session> {
  const s = toSession(await rpc<Joined>('create_room', { p_name: name, p_settings: settings ?? null }));
  saveSession(s);
  return s;
}

export async function joinRoom(code: string, name: string): Promise<Session> {
  const s = toSession(await rpc<Joined>('join_room', { p_code: code, p_name: name }));
  saveSession(s);
  return s;
}

const who = (s: Session) => ({ p_code: s.code, p_player: s.playerId, p_secret: s.secret });

export const getState = (s: Session) => rpc<GameState>('get_state', who(s));
export const finalStats = (s: Session) => rpc<Record<string, Stats>>('final_stats', who(s));
export const startGame = (s: Session) => rpc<void>('start_game', who(s));
export const heartbeat = (s: Session) => rpc<void>('heartbeat', who(s));
export const skipNarrator = (s: Session) => rpc<void>('skip_narrator', who(s));
export const leaveRoom = (s: Session) => rpc<void>('leave_room', who(s));
export const setFixedNarrator = (s: Session, target: string | null) => rpc<void>('set_fixed_narrator', { ...who(s), p_target: target });
export const movePlayer = (s: Session, target: string, dir: -1 | 1) => rpc<void>('move_player', { ...who(s), p_target: target, p_dir: dir });
export const kickPlayer = (s: Session, target: string) => rpc<void>('kick_player', { ...who(s), p_target: target });
export const deleteRoom = (s: Session) => rpc<void>('delete_room', who(s));
export const updateSettings = (s: Session, p: Partial<Settings>) => rpc<void>('update_settings', { ...who(s), p_settings: p });
export const spin = (s: Session) => rpc<{ face: string }>('spin', who(s));
// secs: durata del cronometro scelta dal narratore (60, 90, 120); senza, decide il server
export const startWriting = (s: Session, censor?: number[], secs?: number) => rpc<void>('start_writing', { ...who(s), p_censor: censor ?? null, ...(secs ? { p_secs: secs } : {}) });
export type ReportReason = 'poco_interessante' | 'scritta_male' | 'poco_strana' | 'altro';
// Scarta la frase estratta; false = segnalata ma la categoria non ne ha altre, resta la stessa.
export const reportFact = (s: Session, motivo: ReportReason) => rpc<boolean>('report_fact', { ...who(s), p_motivo: motivo });
export const pickCategory = (s: Session, c: string) => rpc<void>('pick_category', { ...who(s), p_category: c });
export const submitBluff = (s: Session, parts: string[]) => rpc<void>('submit_bluff', { ...who(s), p_parts: parts });
export const closeWriting = (s: Session) => rpc<void>('close_writing', who(s));
export const startDebate = (s: Session) => rpc<void>('start_debate', who(s));
export const castVote = (s: Session, option: number) => rpc<void>('cast_vote', { ...who(s), p_option: option });
// Avviso dei punti doppi letto: da qui valgono.
export const seeBonus = (s: Session) => rpc<void>('see_bonus', who(s));
// Passa il voto (solo modalità creatore): conta come votato, senza punti.
export const skipVote = (s: Session) => rpc<void>('skip_vote', who(s));
// `from`: la fase vista sullo schermo; se nel frattempo è cambiata il server non fa nulla (niente salti da doppio tocco).
export const advance = (s: Session, from?: string) => rpc<void>('advance', { ...who(s), p_from: from ?? null });
// parts: censure da cambiare (da 1); vuoto = segnalazione tolta
export const flagBluff = (s: Session, target: string, parts: number[]) => rpc<void>('flag_bluff_parts', { ...who(s), p_target: target, p_parts: parts });
export const editBluff = (s: Session, target: string, parts: string[]) => rpc<void>('edit_bluff', { ...who(s), p_target: target, p_parts: parts });
export const editOption = (s: Session, option: number, parts: string[]) => rpc<void>('edit_option', { ...who(s), p_option: option, p_parts: parts });
