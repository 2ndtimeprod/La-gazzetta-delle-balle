// Test delle migration su Postgres locale (pglite): sicurezza e partita completa simulata.
// Uso: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { fuzzystrmatch } from '@electric-sql/pglite/contrib/fuzzystrmatch';
import { readFileSync, readdirSync } from 'node:fs';

const db = new PGlite({ extensions: { fuzzystrmatch } });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

await db.exec(`create role anon nologin; create role authenticated nologin;
  create schema extensions; create publication supabase_realtime;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;`);
for (const f of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort())
  await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'));
await db.exec(readFileSync('supabase/seed/facts_sample.sql', 'utf8'));

const as = async (role, sql, params) => { await db.exec(`set role ${role}`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); } };
const rpc = async (fn, ...args) => (await as('anon',
  `select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0].r;
const fails_with = async (msg, fn, ...args) => { try { await rpc(fn, ...args); return false; }
  catch (e) { return e.message.includes(msg); } };

// --- Sicurezza: anon non legge i dati segreti
for (const t of ['facts', 'bluffs', 'votes', 'round_options', 'player_secrets', 'app_config', 'round_points', 'player_presence', 'round_pending', 'fact_reports', 'round_bonus']) {
  let denied = false;
  try { await as('anon', `select * from public.${t}`); } catch { denied = true; }
  ok(denied, `anon non può leggere ${t}`);
}
for (const t of ['rooms', 'players', 'rounds']) {
  let r = false; try { await as('anon', `select * from public.${t}`); r = true; } catch {}
  ok(r, `anon può leggere ${t} (per Realtime)`);
}
let w = false; try { await as('anon', `insert into public.rooms(code) values ('ZZZZ')`); w = true; } catch {}
ok(!w, 'anon non può scrivere direttamente');
let pv = false; try { await as('anon', `select private.norm('x')`); pv = true; } catch {}
ok(!pv, 'anon non può chiamare le funzioni private');

// --- Lobby
const host = await rpc('create_room', 'Dom', JSON.stringify({ giri: 1, dark: true }));
ok(/^[A-Z]{4}$/.test(host.code), 'create_room: codice ' + host.code);
const C = host.code;
const a = await rpc('join_room', C.toLowerCase(), 'Ale');
const b = await rpc('join_room', C, 'Bea');
ok(await fails_with('name_taken', 'join_room', C, 'ale'), 'nome doppio rifiutato');
ok(await fails_with('too_few_players', 'start_game', C, host.player_id, host.secret) === false, 'start con 3 giocatori ok');
ok(await fails_with('unauthorized', 'get_state', C, a.player_id, b.secret), 'segreto sbagliato rifiutato');
ok(await fails_with('game_started', 'join_room', C, 'Tardi'), 'ingresso a partita iniziata rifiutato');
const P = { host, a, b };
const st = async (p) => rpc('get_state', C, p.player_id, p.secret);
const call = (fn, p, ...x) => rpc(fn, C, p.player_id, p.secret, ...x);

// --- Confronto tra risposte (articoli, ordine, elisioni, refusi)
const close = async (a, b) => (await db.query(`select private.parts_close($1::text[], $2::text[]) as r`, [a, b])).rows[0].r;
ok(await close(['una chewing gum'], ['il chewing gum']), 'articolo diverso: troppo simile');
ok(await close(['chewing-gum'], ['il chewing gum']), 'senza articolo e col trattino: troppo simile');
ok(await close(['gum chewing'], ['il chewing gum']), 'parole in altro ordine: troppo simile');
ok(await close(["l'orso"], ['un orso']), 'elisione (l\'orso) = un orso');
ok(await close(['chewin gum'], ['chewing gum']), 'refuso: troppo simile');
ok(!(await close(['gomma da masticare'], ['il chewing gum'])), 'sinonimo diverso: accettato');
ok(!(await close(['Parigi'], ['Londra'])), 'risposte diverse: accettate');
ok(!(await close(['forma', 'altro'], ['forma', 'ronzio'])), 'due buchi: una sola parte uguale non basta');

// --- Round 0
let s = await st(host);
const narrIs = (s0) => Object.values(P).find(p => p.player_id === s0.round.narrator_id);
let narr = narrIs(s); const others = Object.values(P).filter(p => p !== narr);
ok(s.round.phase === 'picking' && !s.round.frase, 'picking: nessuna frase visibile');
ok(await fails_with('not_narrator', 'spin', C, others[0].player_id, others[0].secret), 'solo il narratore gira');
let sp = await call('spin', narr);
if (sp.face !== 'Jolly') {
  const so0 = await st(others[0]);
  ok(so0.round.phase === 'picking' && !so0.round.frase && !so0.round.category, 'a tamburo non fermo gli altri non vedono né fatto né categoria');
  ok((await call('spin', narr)).face === sp.face, 'spin ripetuto restituisce la stessa faccia');
  const nh = others.find(p => p.player_id !== host.player_id);
  ok(await fails_with('not_narrator', 'start_writing', C, nh.player_id, nh.secret), 'start_writing: solo narratore o direttore');
}
if (sp.face === 'Jolly') await call('pick_category', narr, 'Science'); await call('start_writing', narr);
s = await st(narr);
ok(s.round.phase === 'writing' && s.round.truth?.length >= 1, 'narratore vede la risposta vera durante la scrittura');
const so = await st(others[0]);
ok(so.round.frase && !('truth' in so.round), 'gli altri vedono la frase ma non la risposta');
ok(!JSON.stringify(so).includes(s.round.truth[0]), 'la risposta vera non compare nel JSON degli altri');
ok(await fails_with('too_close', 'submit_bluff', C, others[0].player_id, others[0].secret, s.round.truth), 'balla uguale alla vera rifiutata');
const holes = s.round.holes;
const mk = (t) => Array.from({ length: holes }, (_, i) => `${t} ${i}`);
await call('submit_bluff', others[0], mk('Zebra'));
await call('submit_bluff', others[0], mk('Zebra')); // sostituzione
ok((await st(host)).round.bluff_count === 1, 'una balla contata');
ok(await fails_with('duplicate', 'submit_bluff', C, others[1].player_id, others[1].secret, mk('la zebra')), 'balla uguale a quella di un altro (senza articolo) rifiutata');
{ const sl = await st(narr), sx = await st(others[1]);
  ok(sl.round.live?.length === 1 && sl.round.live[0].player_id === others[0].player_id, 'balle in diretta: il narratore vede la prima balla appena arriva');
  ok(!('live' in sx.round), 'balle in diretta: gli altri no');
  ok(await fails_with('not_narrator', 'edit_bluff', C, others[1].player_id, others[1].secret, others[0].player_id, mk('zebra')), 'correzione in diretta: solo il narratore');
  ok(await fails_with('edit_too_far', 'edit_bluff', C, narr.player_id, narr.secret, others[0].player_id, mk('Elefante rosa')), 'correzione in diretta: troppo diversa rifiutata');
  await call('edit_bluff', narr, others[0].player_id, mk('ZEBRA'));
  const l2 = (await st(narr)).round.live[0];
  ok(l2.parts[0] === 'ZEBRA 0' && l2.original[0] === 'Zebra 0' && !l2.changed, 'correzione in diretta salvata');
  await call('submit_bluff', others[0], mk('Zebra'));
  const l3 = (await st(narr)).round.live[0];
  ok(l3.parts[0] === 'Zebra 0' && l3.original === null && l3.changed, 'balla riscritta: correzione persa, segnata come cambiata');
  await call('edit_bluff', narr, others[0].player_id, mk('ZEBRA')); }
await call('submit_bluff', others[1], mk('cobra'));
s = await st(narr);
ok(s.round.options.some((o) => !o.is_true && o.parts[0] === 'ZEBRA 0' && o.original?.[0] === 'Zebra 0'), 'la correzione in diretta passa alla lettura');
ok(s.round.phase === 'reading', 'tutti hanno scritto: si passa a reading');
ok(s.round.options.length === 3, 'una card per giocatore: vera + 2 balle, nessuna unione');
ok(s.round.options.filter(o => o.is_true).length === 1, 'lettura: il narratore vede quale card è la vera');
{ const so = await st(others[0]);
  ok(!('options' in so.round) && so.round.option_count === 3, 'lettura: gli altri non ricevono le card, solo quante sono'); }
const zebraOpt = (await db.query(`select id from public.round_options where not is_true and $1 = any(author_ids)`, [others[0].player_id])).rows[0].id;
ok(await fails_with('not_narrator', 'edit_option', C, others[1].player_id, others[1].secret, zebraOpt, mk('zebra')), 'correzione: solo il narratore');
ok(await fails_with('edit_too_far', 'edit_option', C, narr.player_id, narr.secret, zebraOpt, mk('Elefante rosa')), 'correzione troppo diversa rifiutata');
{ const tId = (await db.query(`select id from public.round_options where is_true`)).rows[0].id;
  ok(await fails_with('edit_true', 'edit_option', C, narr.player_id, narr.secret, tId, s.round.truth), 'la vera non si corregge'); }
await call('edit_option', narr, Number(zebraOpt), mk('zébra'));
s = await st(narr);
{ const o = s.round.options.find(x => x.id === Number(zebraOpt));
  ok(o.parts[0] === 'zébra 0' && o.original?.[0] === 'Zebra 0', 'correzione salvata, originale conservato'); }
await call('edit_option', narr, Number(zebraOpt), mk('Zebra'));
ok((await st(narr)).round.options.find(x => x.id === Number(zebraOpt)).original === null, 'ripristinata: niente più originale');
await call('edit_option', narr, Number(zebraOpt), mk('zébra'));
// --- Dibattito
ok(await fails_with('debate_narrator', 'start_debate', C, narr.player_id, narr.secret), 'il narratore non lancia il dibattito');
await call('start_debate', others[0]);
s = await st(narr);
ok(s.round.debate_by === others[0].player_id && new Date(s.round.debate_until) > new Date(s.now), 'dibattito avviato: autore e scadenza visibili a tutti');
ok(s.players.find((x) => x.id === others[0].player_id).debate_used === true, 'dibattito segnato come usato');
ok(await fails_with('debate_running', 'start_debate', C, others[1].player_id, others[1].secret), 'un solo dibattito alla volta');
await db.query(`update public.rounds set debate_until = now() - interval '1 second'`);
ok(await fails_with('debate_used', 'start_debate', C, others[0].player_id, others[0].secret), 'un dibattito a testa per partita');
await call('advance', narr); // voting
s = await st(others[0]);
ok(!JSON.stringify(s.round.options).includes('is_true'), 'al voto le card non dicono quale è vera');
ok(s.round.options.some(o => o.parts[0] === 'zébra 0') && !JSON.stringify(s.round.options).includes('original'), 'al voto arriva il testo corretto, senza originale');
const trueText = (await db.query(`select id from public.round_options where is_true`)).rows[0].id;
const bluffOpt = (await db.query(`select id from public.round_options where not is_true and $1 = any(author_ids)`, [others[0].player_id])).rows[0].id;
ok(await fails_with('own_bluff', 'cast_vote', C, others[0].player_id, others[0].secret, bluffOpt), 'non si vota la propria balla');
ok(s.round.options.find(o => o.id === Number(bluffOpt)).mine === true, 'la card propria è marcata mine');
const altra = (await db.query(`select id from public.round_options where not is_true and not ($1 = any(author_ids))`, [others[0].player_id])).rows[0].id;
await call('cast_vote', others[0], Number(altra));
await call('cast_vote', others[0], Number(trueText)); // ci ripensa
s = await st(others[0]);
ok(s.round.phase === 'voting' && s.round.my_vote === Number(trueText) && s.round.vote_count === 1, 'voto cambiato: conta una volta sola e vale l\'ultimo');
ok(await fails_with('own_bluff', 'cast_vote', C, others[0].player_id, others[0].secret, bluffOpt), 'voto cambiato: mai sulla propria balla');
await call('cast_vote', others[1], Number(trueText));
s = await st(host);
ok(s.round.phase === 'reveal', 'tutti hanno votato: rivelazione');
const pts = s.round.points;
ok(pts[others[0].player_id] === 1 && pts[others[1].player_id] === 1, 'punti: 1 a chi vota la vera');
ok(!('spiegazione' in s.round), 'spiegazione non ancora visibile');
{ const so = await st(others[0]);
  ok(!('options' in so.round) && !('truth' in so.round) && !('points' in so.round), 'rivelazione: gli altri non vedono nulla finché il narratore non la manda');
  ok(so.players.every((x) => x.score === 0), 'rivelazione: i punti non sono ancora in classifica');
  await call('advance', narr, 'voting');
  ok((await st(narr)).round.phase === 'reveal' && !(await st(narr)).round.revealed, 'advance con fase vecchia: non succede nulla');
  await call('advance', narr, 'reveal');
  const so2 = await st(others[0]);
  ok(so2.round.revealed && so2.round.options.length === 3 && so2.players.find((x) => x.id === others[0].player_id).score === 1, 'rivelazione mandata: tutti vedono voti, autori e punti');
  await call('advance', narr, 'reveal'); // secondo tocco: ignorato
  ok((await st(narr)).round.phase === 'reveal', 'doppio tocco su "mostra a tutti": nessuna fase saltata'); }
await call('advance', narr);
s = await st(host);
ok(s.round.phase === 'explain' && typeof s.round.spiegazione === 'string', 'spiegazione visibile in explain');
await call('advance', narr); await call('advance', narr); // scores -> round 1
s = await st(host);
ok(s.round.idx === 1 && s.round.phase === 'picking' && s.round.narrator_id !== narr.player_id, 'round 1 con altro narratore');
if (s.round.narrator_id !== host.player_id) {
  ok(await fails_with('not_allowed', 'advance', C, host.player_id, host.secret), 'il direttore non comanda se il narratore è presente');
  ok(await fails_with('narrator_online', 'skip_narrator', C, host.player_id, host.secret), 'il direttore non salta un narratore presente');
}

ok(await fails_with('bad_phase', 'final_stats', C, host.player_id, host.secret), 'pagelle: non disponibili a partita in corso');

// --- Fine partita: gioca i round restanti con balle subito sbagliate e voti per la vera
for (let i = 1; i < 3; i++) {
  s = await st(host); narr = narrIs(s);
  const oth = Object.values(P).filter(p => p !== narr);
  sp = await call('spin', narr); if (sp.face === 'Jolly') await call('pick_category', narr, 'History'); await call('start_writing', narr);
  s = await st(narr);
  await call('close_writing', narr); // il narratore chiude subito: nessuna balla -> reveal
  s = await st(host);
  ok(s.round.phase === 'reveal', `round ${i}: nessuna balla, si va a reveal`);
  await call('advance', narr); await call('advance', narr); await call('advance', narr); await call('advance', narr);
}
s = await st(host);
{ // Pagelle (0022): nel round 0 i due hanno votato la vera; poi un voto spostato a mano su una balla
  const z = others[0], y = others[1];
  const f1 = await call('final_stats', host);
  ok(Object.keys(f1).length === 3 && f1[z.player_id].truths === 1 && f1[z.player_id].cast === 1 && f1[z.player_id].lies === 1 && f1[z.player_id].fooled === 0 && f1[z.player_id].best === null, 'pagelle: notizie vere, voti e balle contati');
  await db.query(`update public.votes set option_id = $1 where voter_id = $2`, [bluffOpt, y.player_id]);
  const f2 = await call('final_stats', a);
  ok(f2[y.player_id].truths === 0 && f2[z.player_id].fooled === 1 && f2[z.player_id].best.parts[0] === 'zébra 0' && f2[z.player_id].best.frase.includes('____'), 'pagelle: voti presi e balla più creduta');
  ok(await fails_with('unauthorized', 'final_stats', C, a.player_id, b.secret), 'pagelle: segreto sbagliato rifiutato'); }
ok(s.room.phase === 'finished', 'partita finita dopo giri x giocatori round');
ok(s.players.reduce((t, p) => t + p.score, 0) === 2, 'punteggi totali coerenti (2)');

// --- Presenza (0006)
const mkRoom = async (names) => { const h = await rpc('create_room', names[0]); const ps = [h];
  for (const n of names.slice(1)) ps.push(await rpc('join_room', h.code, n)); return ps; };
const hb = (ps, p) => rpc('heartbeat', ps[0].code, p.player_id, p.secret);
const stale = (p) => db.exec(`insert into public.player_presence(player_id,last_seen) values ('${p.player_id}', now() - interval '5 minutes')
  on conflict (player_id) do update set last_seen = excluded.last_seen`);
const gs = (ps, p) => rpc('get_state', ps[0].code, p.player_id, p.secret);
const act = (ps, fn, p, ...x) => rpc(fn, ps[0].code, p.player_id, p.secret, ...x);

ok(await fails_with('unauthorized', 'heartbeat', C, a.player_id, b.secret), 'heartbeat: segreto sbagliato rifiutato');

// Narratore (e host) spariti prima di girare il tamburo: round saltato e host passato
{ const ps = await mkRoom(['H', 'A', 'B', 'C']);
  for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  ok((await gs(ps, ps[1])).round.narrator_id === ps[0].player_id, 'presenza: all\'inizio narra l\'host');
  await stale(ps[0]); await hb(ps, ps[1]);
  const s = await gs(ps, ps[1]);
  ok(s.room.host_player_id === ps[1].player_id, 'presenza: host sparito, ruolo passato');
  ok(s.round.idx === 0, 'presenza: narratore assente NON saltato in automatico');
  ok(await fails_with('not_host', 'skip_narrator', ps[0].code, ps[2].player_id, ps[2].secret), 'salta narratore: solo il direttore');
  await act(ps, 'skip_narrator', ps[1]);
  ok((await gs(ps, ps[1])).round.narrator_id === ps[1].player_id, 'salta narratore: il direttore passa al successivo');
  ok(s.players.find(p => p.id === ps[0].player_id).connected === false, 'presenza: giocatore segnato disconnesso');
  await hb(ps, ps[0]);
  ok((await gs(ps, ps[2])).players.find(p => p.id === ps[0].player_id).connected === true, 'presenza: rientro con battito');

  // Scrittura (cronometro acceso): un presente sparisce, gli altri rispondono e si passa avanti
  await act(ps, 'update_settings', ps[1], JSON.stringify({ timer: true }));
  const sp = await act(ps, 'spin', ps[1]); if (sp.face === 'Jolly') await act(ps, 'pick_category', ps[1], 'Science'); await act(ps, 'start_writing', ps[1]);
  const holes = (await gs(ps, ps[1])).round.holes;
  await stale(ps[3]); await hb(ps, ps[2]);
  const mk = (t) => Array.from({ length: holes }, (_, i) => `${t} ${i}`);
  await act(ps, 'submit_bluff', ps[2], mk('Alfa'));
  ok((await gs(ps, ps[1])).round.phase === 'writing', 'presenza: finché manca un presente si aspetta');
  await act(ps, 'submit_bluff', ps[0], mk('Beta'));
  ok((await gs(ps, ps[1])).round.phase === 'reading', 'presenza: scrittura chiusa con i soli presenti');
}
// Un solo presente: gli altri in background non fanno saltare i round
{ const ps = await mkRoom(['H', 'A', 'B']);
  for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  await stale(ps[0]); await stale(ps[2]); await hb(ps, ps[1]);
  ok((await gs(ps, ps[1])).round.idx === 0, 'presenza: con un solo presente nulla avanza da solo');
}
// Lobby: chi è disconnesso viene tolto all'avvio
{ const ps = await mkRoom(['H', 'A', 'B', 'C']);
  for (const p of ps) await hb(ps, p);
  await stale(ps[3]); await hb(ps, ps[0]);
  await act(ps, 'start_game', ps[0]);
  const s = await gs(ps, ps[0]);
  ok(s.players.length === 3 && s.room.phase === 'playing', 'lobby: disconnesso tolto, partita con i 3 presenti');
  const qs = await mkRoom(['H', 'A', 'B']);
  for (const p of qs) await hb(qs, p);
  await stale(qs[2]); await hb(qs, qs[0]);
  ok(await fails_with('too_few_players', 'start_game', qs[0].code, qs[0].player_id, qs[0].secret), 'lobby: 2 presenti + 1 disconnesso: avvio rifiutato');
}
// Pulizia e tetto stanze
await db.exec(`insert into public.rooms(code, created_at) values ('OLDR', now() - interval '1 day')`);
await db.exec(`insert into public.players(room_code, name, seat_order, created_at) values ('OLDR', 'x', 0, now() - interval '1 day')`);
await rpc('create_room', 'Nuovo');
ok((await db.query(`select count(*) c from public.rooms where code = 'OLDR'`)).rows[0].c === 0, 'pulizia: stanza vecchia senza battiti eliminata');
const fill = `select chr(65+(i/17576)%26)||chr(65+(i/676)%26)||chr(65+(i/26)%26)||chr(65+i%26) from generate_series(1000,1400) i`;
await db.exec(`insert into public.rooms(code) ${fill}`);
ok(await fails_with('too_many_rooms', 'create_room', 'Troppe'), 'tetto: oltre 300 stanze create_room rifiutato');
await db.exec(`delete from public.rooms where code in (${fill})`);

// --- Cronometro (0007)
{ const ps = await mkRoom(['H', 'A', 'B']);
  ok(await fails_with('not_host', 'update_settings', ps[0].code, ps[1].player_id, ps[1].secret, JSON.stringify({ timer: false })), 'timer: solo l\'host lo cambia');
  await act(ps, 'update_settings', ps[0], JSON.stringify({ timer: false }));
  ok((await gs(ps, ps[1])).room.settings.timer === false, 'timer: spento in lobby');
  await act(ps, 'start_game', ps[0]);
  const sp = await act(ps, 'spin', ps[0]); if (sp.face === 'Jolly') await act(ps, 'pick_category', ps[0], 'Science'); await act(ps, 'start_writing', ps[0]);
  ok((await gs(ps, ps[1])).round.deadline_at === null, 'timer spento: nessuna scadenza');
  ok(await fails_with('too_early', 'close_writing', ps[0].code, ps[1].player_id, ps[1].secret), 'timer spento: un giocatore non chiude la scrittura');
  ok(await fails_with('game_started', 'update_settings', ps[0].code, ps[0].player_id, ps[0].secret, JSON.stringify({ giri: 2 })), 'in partita: i giri non si cambiano');
  await act(ps, 'update_settings', ps[0], JSON.stringify({ timer: true }));
  const d = (await gs(ps, ps[1])).round.deadline_at;
  ok(d !== null && Date.parse(d) > Date.now(), 'timer acceso a metà scrittura: riparte da 60 s');
  await act(ps, 'update_settings', ps[0], JSON.stringify({ timer: false }));
  ok((await gs(ps, ps[1])).round.deadline_at === null, 'timer spento a metà scrittura: scadenza tolta');
  const holes = (await gs(ps, ps[0])).round.holes;
  const mk = (t) => Array.from({ length: holes }, (_, i) => `${t} ${i}`);
  await act(ps, 'submit_bluff', ps[1], mk('Uno'));
  ok((await gs(ps, ps[0])).round.phase === 'writing', 'timer spento: si aspetta chi non ha scritto');
  await act(ps, 'submit_bluff', ps[2], mk('Due'));
  ok((await gs(ps, ps[0])).round.phase === 'reading', 'timer spento: chiude quando scrivono tutti');
  await act(ps, 'update_settings', ps[0], JSON.stringify({ timer: true }));
  for (let k = 0; k < 5; k++) await act(ps, 'advance', ps[0]);
  const s2 = await gs(ps, ps[0]); // scores
  await act(ps, 'advance', ps[0]);
  const s3 = await gs(ps, ps[1]);
  const sp2 = await act(ps, 'spin', ps[1]); if (sp2.face === 'Jolly') await act(ps, 'pick_category', ps[1], 'Science'); await act(ps, 'start_writing', ps[1]);
  ok(s2.round.phase === 'scores' && (await gs(ps, ps[2])).round.deadline_at !== null, 'timer riacceso: il round dopo ha la scadenza');
}

// --- Durata del cronometro scelta dal narratore (0025)
{ const ps = await mkRoom(['H', 'A', 'B']), n = ps[0];
  await act(ps, 'update_settings', n, JSON.stringify({ timer: true })); await act(ps, 'start_game', n);
  const sp = await act(ps, 'spin', n); if (sp.face === 'Jolly') await act(ps, 'pick_category', n, 'Science');
  ok(await fails_with('bad_secs', 'start_writing', n.code, n.player_id, n.secret, null, 45), 'durata: solo 60, 90 o 120');
  await act(ps, 'start_writing', n, null, 120);
  const left = (s) => (Date.parse(s.round.deadline_at) - Date.parse(s.now)) / 1000;
  const s1 = await gs(ps, ps[1]);
  ok(s1.round.write_secs === 120 && left(s1) > 115 && left(s1) <= 120, 'durata: 120 secondi scelti dal narratore');
  await act(ps, 'update_settings', n, JSON.stringify({ timer: false })); await act(ps, 'update_settings', n, JSON.stringify({ timer: true }));
  ok(left(await gs(ps, ps[1])) > 115, 'durata: riacceso a metà scrittura riparte dalla durata scelta');
}

// --- Filtro fatti
await db.exec(`update public.app_config set value='verified' where key='fact_filter'`);
ok((await db.query(`select count(*) c from public.facts where private.fact_ok(stato)`)).rows[0].c < 35, 'filtro "verified" attivo');

// --- Cronometro spento: chi è offline mentre pensa non viene saltato (0015)
{ const ps = await mkRoom(['H', 'A', 'B']);
  for (const p of ps) await hb(ps, p);
  await act(ps, 'update_settings', ps[0], JSON.stringify({ timer: false }));
  await act(ps, 'start_game', ps[0]);
  const sp = await act(ps, 'spin', ps[0]); if (sp.face === 'Jolly') await act(ps, 'pick_category', ps[0], 'Science'); await act(ps, 'start_writing', ps[0]);
  const h = (await gs(ps, ps[0])).round.holes;
  await stale(ps[2]); await hb(ps, ps[0]);
  ok((await gs(ps, ps[1])).players.find((x) => x.id === ps[2].player_id).connected === false, 'senza cronometro: B risulta offline');
  await act(ps, 'submit_bluff', ps[1], Array.from({ length: h }, (_, i) => `Zebra ${i}`));
  await hb(ps, ps[0]);
  ok((await gs(ps, ps[1])).round.phase === 'writing', 'senza cronometro: la scrittura aspetta anche chi è offline');
  await act(ps, 'submit_bluff', ps[2], Array.from({ length: h }, (_, i) => `Cobra ${i}`));
  ok((await gs(ps, ps[1])).round.phase === 'reading', 'senza cronometro: chiude quando hanno scritto tutti');
}

// --- Poteri del direttore (0016)
{ const ps = await mkRoom(['H', 'A', 'B', 'C']);
  for (const p of ps) await hb(ps, p);
  const code = ps[0].code;
  ok(await fails_with('not_host', 'kick_player', code, ps[1].player_id, ps[1].secret, ps[2].player_id), 'kick: solo il direttore');
  await act(ps, 'kick_player', ps[0], ps[3].player_id);
  ok((await gs(ps, ps[0])).players.length === 3, 'kick in lobby: giocatore cancellato');
  ok(await fails_with('unauthorized', 'get_state', code, ps[3].player_id, ps[3].secret), 'kick in lobby: il telefono tolto non entra più');
  const c2 = await rpc('join_room', code, 'C');
  ok(c2.player_id && c2.player_id !== ps[3].player_id, 'kick in lobby: rientra col codice');
  ps[3] = c2; await hb(ps, c2);
  await act(ps, 'start_game', ps[0]);
  await db.query(`update public.players set score = 5 where id = $1`, [ps[2].player_id]);
  await act(ps, 'kick_player', ps[0], ps[2].player_id);
  ok(await fails_with('unauthorized', 'get_state', code, ps[2].player_id, ps[2].secret), 'kick in partita: il vecchio segreto non vale più');
  ok((await gs(ps, ps[0])).players.find((x) => x.id === ps[2].player_id).kicked === true, 'kick in partita: il posto resta, segnato come tolto');
  ok(await fails_with('game_started', 'join_room', code, 'Nuovo'), 'in partita: un nome nuovo non entra');
  const b2 = await rpc('join_room', code, 'b');
  ok(b2.player_id === ps[2].player_id, 'in partita: rientra nel suo posto con lo stesso nome');
  const sb2 = await rpc('get_state', code, b2.player_id, b2.secret);
  ok(sb2.players.find((x) => x.id === b2.player_id).score === 5 && !sb2.players.find((x) => x.id === b2.player_id).kicked, 'rientro: punti conservati');
  ok(await fails_with('not_host', 'delete_room', code, ps[1].player_id, ps[1].secret), 'elimina stanza: solo il direttore');
  await act(ps, 'delete_room', ps[0]);
  ok(await fails_with('unauthorized', 'get_state', code, ps[1].player_id, ps[1].secret), 'stanza eliminata: nessuno entra più');
  ok(await fails_with('room_not_found', 'join_room', code, 'Z'), 'stanza eliminata: il codice non esiste più');
}

// --- Narratore fisso e ordine dei narratori (0018)
{ const ps = await mkRoom(['H', 'A', 'B', 'C']);
  for (const p of ps) await hb(ps, p);
  const order = async () => (await gs(ps, ps[0])).players.map((x) => x.name).join('');
  ok(await fails_with('not_host', 'move_player', ps[0].code, ps[1].player_id, ps[1].secret, ps[3].player_id, -1), 'ordine: solo il direttore');
  await act(ps, 'move_player', ps[0], ps[3].player_id, -1); await act(ps, 'move_player', ps[0], ps[3].player_id, -1);
  ok(await order() === 'HCAB', 'ordine: C spostato su di due posti');
  await act(ps, 'move_player', ps[0], ps[0].player_id, -1);
  ok(await order() === 'HCAB', 'ordine: il primo non sale oltre');
  ok(await fails_with('not_host', 'set_fixed_narrator', ps[0].code, ps[1].player_id, ps[1].secret, ps[1].player_id), 'narratore fisso: solo il direttore');
  await act(ps, 'set_fixed_narrator', ps[0], ps[1].player_id);
  ok((await gs(ps, ps[0])).room.fixed_narrator === ps[1].player_id, 'narratore fisso impostato');
  await act(ps, 'start_game', ps[0]);
  const s0 = await gs(ps, ps[0]);
  ok(s0.round.narrator_id === ps[1].player_id && s0.round.total === 3, 'narratore fisso: narra lui, 3 round (giocano in 3)');
  ok(await fails_with('game_started', 'set_fixed_narrator', ps[0].code, ps[0].player_id, ps[0].secret, null), 'narratore fisso: non si cambia a partita iniziata');
  await db.query(`select private.start_round($1, 1)`, [ps[0].code]);
  ok((await gs(ps, ps[0])).round.narrator_id === ps[1].player_id, 'narratore fisso: anche al round dopo');
}

// --- Buco scelto dal narratore (0014)
{ const ps = await mkRoom(['H', 'A', 'B']);
  for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const n = ps[0], o1 = ps[1], o2 = ps[2];
  const sp = await act(ps, 'spin', n); if (sp.face === 'Jolly') await act(ps, 'pick_category', n, 'Science');
  const fid = (await db.query(`select id from public.facts where frase like 'L''elio fu scoperto%' limit 1`)).rows[0].id;
  await db.query(`update public.round_pending set fact_id = $1`, [fid]);
  const sn = await gs(ps, n), so = await gs(ps, o1);
  const words = sn.round.tokens.map((t) => t.t);
  ok(sn.round.pending && words.join(' ') === "L'elio fu scoperto prima nel Sole che sulla Terra .", 'censura: il narratore riceve la frase intera a parole');
  ok(so.round.pending && !('tokens' in so.round) && !JSON.stringify(so).includes('Sole'), 'censura: gli altri non vedono la frase');
  ok(sn.round.tokens.filter((t) => t.h === 1).map((t) => t.t).join(' ') === 'nel Sole', 'censura: segnato il buco dell\'archivio');
  ok(await fails_with('bad_censor', 'start_writing', ps[0].code, n.player_id, n.secret, [9]), 'censura: la punteggiatura non si censura');
  ok(await fails_with('nothing_kept', 'start_writing', ps[0].code, n.player_id, n.secret, [0, 1, 2, 3, 4, 5, 6, 7, 8]), 'censura: almeno una parola resta');
  ok(await fails_with('too_many_holes', 'start_writing', ps[0].code, n.player_id, n.secret, [0, 2, 4, 6]), 'censura: massimo 3 buchi');
  ok(await fails_with('not_narrator', 'start_writing', ps[0].code, o1.player_id, o1.secret, [0]), 'censura: solo il narratore');
  await act(ps, 'start_writing', n, [0, 1, 2, 3, 4, 6, 7, 8]);
  const sw = await gs(ps, o1), snw = await gs(ps, n);
  ok(sw.round.frase === '____ Sole ____.' && sw.round.holes === 2 && sw.round.custom === true, 'censura: gli altri vedono solo le parole tenute');
  ok(JSON.stringify(snw.round.truth) === JSON.stringify(["L'elio fu scoperto prima nel", 'che sulla Terra']), 'censura: la verità sono le parti censurate');
  ok(!JSON.stringify(sw).includes('Terra'), 'censura: le parti censurate non arrivano agli altri');
  ok(sw.round.write_secs === 90, 'censura: più di 6 parole, 90 secondi');
  ok(await fails_with('too_close', 'submit_bluff', ps[0].code, o1.player_id, o1.secret, ["L'elio fu scoperto prima nel", 'che sulla terra']), 'censura: storia uguale alla vera rifiutata');
  await act(ps, 'submit_bluff', o1, ['Una bambina inglese, guardando', 'col telescopio del nonno, trovò un nuovo gas']);
  await act(ps, 'submit_bluff', o2, ['Il primo nome dell\'elio era luce', 'perché brillava']);
  const sr = await gs(ps, n);
  ok(sr.round.phase === 'reading' && sr.round.options.some((x) => x.is_true && x.parts[1] === 'che sulla Terra'), 'censura: la card vera usa le parti censurate');
}

// --- Tamburo per tutti e riposo delle categorie (migration 0019)
{ const ps = await mkRoom(['H', 'A', 'B']); for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const rd = (await db.query(`select * from public.rounds where room_code=$1`, [ps[0].code])).rows[0];
  const nar = ps.find((p) => p.player_id === rd.narrator_id);
  await db.query(`update public.rounds set idx = 10 where id = $1`, [rd.id]);
  let i = 6;
  for (const c of ['History', 'Pop culture', 'Geography', 'Animal kingdom'])
    await db.query(`insert into public.rounds(room_code, idx, narrator_id, category, phase) values ($1,$2,$3,$4,'scores')`, [ps[0].code, i++, rd.narrator_id, c]);
  const seen = new Set();
  for (let k = 0; k < 40; k++) {
    await db.query(`delete from public.round_pending where round_id=$1`, [rd.id]);
    await db.query(`update public.rounds set jolly=false, drum_face=null, drum_at=null where id=$1`, [rd.id]);
    seen.add((await act(ps, 'spin', nar)).face);
  }
  ok([...seen].every((f) => ['History', 'Science', 'Food & Drink', 'Jolly'].includes(f)) && seen.size === 4, 'riposo: nessuna delle ultime 3 categorie esce, le altre sì');
  const s = await gs(ps, ps.find((p) => p !== nar));
  ok(s.round.drum_face && s.round.drum_at, 'tamburo: gli altri ricevono la faccia estratta');
  ok(!JSON.stringify(s).includes('fact_id'), 'tamburo: nessun fatto trapela');
}

// --- Segnalazione del narratore e voto senza chiusura per inattività (migration 0020)
{ const ps = await mkRoom(['H', 'A', 'B', 'C']); for (const p of ps) await hb(ps, p);
  ok((await gs(ps, ps[1])).room.settings.timer === false, 'stanza nuova: cronometro spento di default');
  await act(ps, 'start_game', ps[0]);
  const nar = ps[0], [x, y, z] = ps.slice(1);
  const sp = await act(ps, 'spin', nar); if (sp.face === 'Jolly') await act(ps, 'pick_category', nar, 'Science'); await act(ps, 'start_writing', nar);
  const h = (await gs(ps, nar)).round.holes;
  const mk = (t) => Array.from({ length: h }, (_, i) => `${t} ${i}`);
  await act(ps, 'submit_bluff', x, mk('Alfa')); await act(ps, 'submit_bluff', y, mk('Beta'));
  ok(await fails_with('not_narrator', 'flag_bluff', ps[0].code, y.player_id, y.secret, x.player_id, true), 'segnalazione: solo il narratore');
  await act(ps, 'flag_bluff', nar, x.player_id, true);
  { const sx = await gs(ps, x), sy = await gs(ps, y), sn = await gs(ps, nar);
    ok(sx.round.my_flagged === true && sy.round.my_flagged === false, 'segnalazione: arriva solo a chi è segnalato');
    ok(sn.round.live.find((b) => b.player_id === x.player_id).flagged === true && sn.round.bluff_count === 1, 'segnalazione: il narratore la vede, la balla non conta come consegnata');
    ok(!JSON.stringify(sx).includes(JSON.stringify(sn.round.truth)), 'segnalazione: nessun indizio sulla vera'); }
  await act(ps, 'submit_bluff', z, mk('Gamma'));
  ok((await gs(ps, nar)).round.phase === 'writing', 'segnalazione: si aspetta che la balla segnalata venga riscritta');
  await act(ps, 'submit_bluff', x, mk('Delta'));
  { const sn = await gs(ps, nar);
    ok(sn.round.phase === 'reading' && sn.round.options.length === 4, 'balla riscritta: segnalazione tolta, si passa alla lettura'); }
  await act(ps, 'advance', nar);
  const opts = (await gs(ps, x)).round.options; const tr = (await db.query(`select id from public.round_options where is_true and round_id=(select id from public.rounds where room_code=$1)`, [ps[0].code])).rows[0].id;
  await stale(z); await hb(ps, nar);
  await act(ps, 'cast_vote', x, Number(tr)); await act(ps, 'cast_vote', y, Number(tr)); await hb(ps, nar);
  ok((await gs(ps, nar)).round.phase === 'voting', 'voto: chi è inattivo non fa chiudere le votazioni');
  await act(ps, 'cast_vote', z, Number(tr));
  ok((await gs(ps, nar)).round.phase === 'reveal' && opts.length === 4, 'voto: chiude quando hanno votato tutti');
}
// Segnalazione mai tolta: alla chiusura manuale la balla segnalata non diventa una card
{ const ps = await mkRoom(['H', 'A', 'B']); for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const sp = await act(ps, 'spin', ps[0]); if (sp.face === 'Jolly') await act(ps, 'pick_category', ps[0], 'Science'); await act(ps, 'start_writing', ps[0]);
  const h = (await gs(ps, ps[0])).round.holes;
  await act(ps, 'submit_bluff', ps[1], Array.from({ length: h }, (_, i) => `Alfa ${i}`));
  await act(ps, 'flag_bluff', ps[0], ps[1].player_id, true);
  await act(ps, 'submit_bluff', ps[2], Array.from({ length: h }, (_, i) => `Beta ${i}`));
  ok((await gs(ps, ps[0])).round.phase === 'writing', 'segnalazione: chi è segnalato non chiude la scrittura');
  await act(ps, 'flag_bluff', ps[0], ps[1].player_id, false);
  ok((await gs(ps, ps[0])).round.phase === 'reading', 'segnalazione tolta all\'ultima balla: si passa alla lettura');
}

// --- Segnalazione per singola censura (migration 0021)
{ const ps = await mkRoom(['H', 'A', 'B']); for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const n = ps[0], o1 = ps[1], o2 = ps[2];
  const sp = await act(ps, 'spin', n); if (sp.face === 'Jolly') await act(ps, 'pick_category', n, 'Science');
  const fid = (await db.query(`select id from public.facts where frase like 'L''elio fu scoperto%' limit 1`)).rows[0].id;
  await db.query(`update public.round_pending set fact_id = $1`, [fid]);
  await act(ps, 'start_writing', n, [0, 1, 2, 3, 4, 6, 7, 8]);
  await act(ps, 'submit_bluff', o1, ['Una bambina inglese trovò', 'nel tè del nonno']);
  ok(await fails_with('not_narrator', 'flag_bluff_parts', ps[0].code, o2.player_id, o2.secret, o1.player_id, [2]), 'censura segnalata: solo il narratore');
  await act(ps, 'flag_bluff_parts', n, o1.player_id, [2, 2, 7]);
  { const s1 = await gs(ps, o1), sn = await gs(ps, n);
    ok(s1.round.my_flagged === true && JSON.stringify(s1.round.my_flag_parts) === '[2]', 'censura segnalata: il giocatore sa quale cambiare (doppioni e indici fuori scala tolti)');
    ok(JSON.stringify(sn.round.live[0].flag_parts) === '[2]' && sn.round.bluff_count === 0, 'censura segnalata: il narratore la vede, la balla non conta'); }
  ok(await fails_with('still_close', 'submit_bluff', ps[0].code, o1.player_id, o1.secret, ['Un bambino scozzese vide', 'nel te del nonno']), 'censura segnalata: cambiare solo l\'altra non basta');
  await act(ps, 'submit_bluff', o1, ['Una bambina inglese trovò', 'nella pipa dello zio']);
  { const s1 = await gs(ps, o1);
    ok(s1.round.my_flagged === false && s1.round.my_flag_parts === null && (await gs(ps, n)).round.bluff_count === 1, 'censura segnalata cambiata: la censura non segnalata può restare uguale'); }
  await act(ps, 'flag_bluff_parts', n, o1.player_id, [1, 2]);
  await act(ps, 'flag_bluff_parts', n, o1.player_id, []);
  ok((await gs(ps, o1)).round.my_flagged === false, 'censura segnalata: lista vuota = segnalazione tolta');
  await act(ps, 'flag_bluff', n, o1.player_id, true);
  ok((await gs(ps, o1)).round.my_flag_parts === null && (await gs(ps, o1)).round.my_flagged, 'vecchia flag_bluff: tutte le censure (flag_parts null)');
  ok(await fails_with('still_close', 'submit_bluff', ps[0].code, o1.player_id, o1.secret, ['Un bambino scozzese vide', 'nella pipa dello zio']), 'tutte segnalate: vanno cambiate tutte');
}

// --- Frasi segnalate (0023): registro, cambio frase, fuori da tutte le partite finché non sono riviste
{ const ps = await mkRoom(['H', 'A', 'B']); for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const n = ps[0], o = ps[1], q1 = async (sql, x = []) => (await db.query(sql, x)).rows;
  ok(await fails_with('bad_phase', 'report_fact', ps[0].code, n.player_id, n.secret, 'altro'), 'segnalata: non prima del tamburo');
  const sp = await act(ps, 'spin', n); if (sp.face === 'Jolly') await act(ps, 'pick_category', n, 'Science');
  const pend = async () => (await q1(`select p.* from public.round_pending p join public.rounds r on r.id = p.round_id where r.room_code = $1`, [ps[0].code]))[0];
  const p0 = await pend();
  ok(await fails_with('not_narrator', 'report_fact', ps[0].code, o.player_id, o.secret, 'altro'), 'segnalata: solo il narratore');
  ok(await fails_with('bad_reason', 'report_fact', ps[0].code, n.player_id, n.secret, 'boh'), 'segnalata: motivo non valido rifiutato');
  await db.query(`insert into public.facts (id, categoria, frase, risposte, spiegazione, stato) values ('TST-1', $1, 'Prova ____.', '{uno}', '', 'Verificato')`, [p0.category]);
  const before = JSON.stringify((await gs(ps, n)).round.tokens);
  ok(await act(ps, 'report_fact', n, 'scritta_male') === true, 'segnalata: arriva un\'altra frase');
  const p1 = await pend(), rep = await q1(`select * from public.fact_reports`);
  ok(p1.fact_id !== p0.fact_id && p1.category === p0.category && JSON.stringify((await gs(ps, n)).round.tokens) !== before, 'segnalata: frase nuova, stessa categoria');
  ok(rep.length === 1 && rep[0].fact_id === p0.fact_id && rep[0].motivo === 'scritta_male' && rep[0].frase && rep[0].room_code === ps[0].code, 'segnalata: registro con id, testo, motivo e stanza');
  let more = true, k = 0; while (more && k++ < 200) more = await act(ps, 'report_fact', n, 'altro');
  const last = await pend();
  ok(more === false && last.fact_id, 'segnalata: categoria esaurita, il narratore tiene la frase che ha');
  const draw = async () => (await q1(`select private.draw_fact('ZZZZ', $1) d`, [p0.category]))[0].d;
  ok(await draw() === null, 'segnalata: fuori anche dalle altre stanze');
  await db.query(`update public.fact_reports set rivista = true where fact_id = $1`, [p0.fact_id]);
  ok(await draw() === p0.fact_id, 'segnalata: rivista, torna nel gioco');
  await act(ps, 'start_writing', n);
  ok((await gs(ps, n)).round.phase === 'writing', 'segnalata: il round prosegue');
  await db.exec(`delete from public.fact_reports`); }

// --- Salta il voto (0024): conta come votato, niente punti, fuori dalle pagelle
{ const ps = await mkRoom(['H', 'A', 'B']); for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const [n, dom, o] = ps, code = n.code;
  const sp = await act(ps, 'spin', n); if (sp.face === 'Jolly') await act(ps, 'pick_category', n, 'Science');
  await act(ps, 'start_writing', n);
  const h = (await gs(ps, n)).round.holes, mk = (t) => Array.from({ length: h }, (_, i) => `${t} ${i}`);
  await act(ps, 'submit_bluff', dom, mk('Zebra')); await act(ps, 'submit_bluff', o, mk('Cobra'));
  ok(await fails_with('bad_phase', 'skip_vote', code, dom.player_id, dom.secret), 'salta voto: solo durante il voto');
  await act(ps, 'advance', n);
  ok(await fails_with('is_narrator', 'skip_vote', code, n.player_id, n.secret), 'salta voto: il narratore no');
  ok(await fails_with('unauthorized', 'skip_vote', code, dom.player_id, o.secret), 'salta voto: segreto sbagliato rifiutato');
  await act(ps, 'skip_vote', dom);
  const sd = await gs(ps, dom), z = sd.round.options.find((x) => x.mine).id;
  ok(sd.round.phase === 'voting' && sd.round.voted.includes(dom.player_id) && sd.round.my_vote === null, 'salta voto: conta come votato, si aspettano gli altri');
  ok(await fails_with('already_voted', 'cast_vote', code, dom.player_id, dom.secret, sd.round.options.find((x) => !x.mine).id), 'salta voto: poi non si vota più');
  await act(ps, 'cast_vote', o, z);
  const sr = await gs(ps, n);
  ok(sr.round.phase === 'reveal' && sr.round.points[dom.player_id] === 1 && !sr.round.points[o.player_id], 'salta voto: il round si chiude e la sua balla prende punti');
  ok(sr.round.options.every((x) => !x.voters.includes(dom.player_id)), 'salta voto: non compare tra i voti di nessuna card');
  await act(ps, 'advance', n, 'reveal');
  await db.query(`update public.rooms set phase = 'finished' where code = $1`, [code]);
  const f = (await act(ps, 'final_stats', n))[dom.player_id];
  ok(f.cast === 0 && f.truths === 0 && f.fooled === 1, 'salta voto: fuori dal conto dei voti nelle pagelle'); }

// --- Punti doppi a sorpresa (0025)
for (const seen of [true, false]) {
  const ps = await mkRoom(['H', 'A', 'B']); for (const p of ps) await hb(ps, p);
  await act(ps, 'start_game', ps[0]);
  const [n, x, y] = ps, code = n.code, t = seen ? 'visto' : 'non visto';
  const sp = await act(ps, 'spin', n); if (sp.face === 'Jolly') await act(ps, 'pick_category', n, 'Science');
  await act(ps, 'start_writing', n);
  const rid = (await gs(ps, n)).round.id, h = (await gs(ps, n)).round.holes, mk = (w) => Array.from({ length: h }, (_, i) => `${w} ${i}`);
  await db.query(`insert into public.round_bonus (round_id, player_id) values ($1, $2) on conflict (round_id) do update set player_id = $2, seen = false`, [rid, x.player_id]);
  ok((await gs(ps, x)).round.my_bonus?.seen === false && !(await gs(ps, y)).round.my_bonus && !(await gs(ps, n)).round.my_bonus, `punti doppi (${t}): lo sa solo chi li riceve`);
  await act(ps, 'see_bonus', y); // chi non ce l'ha non lo attiva
  ok((await gs(ps, x)).round.my_bonus.seen === false, `punti doppi (${t}): un altro giocatore non li attiva`);
  if (seen) await act(ps, 'see_bonus', x);
  await act(ps, 'submit_bluff', x, mk('Zebra')); await act(ps, 'submit_bluff', y, mk('Cobra')); await act(ps, 'advance', n);
  const sv = await gs(ps, y);
  ok(!JSON.stringify(sv).includes('bonus_player'), `punti doppi (${t}): al voto gli altri non sanno nulla`);
  const vera = Number((await db.query(`select id from public.round_options where is_true and round_id = $1`, [rid])).rows[0].id);
  await act(ps, 'cast_vote', x, vera);
  await act(ps, 'cast_vote', y, (await gs(ps, x)).round.options.find((o) => o.mine).id);
  ok(!('bonus_player' in (await gs(ps, y)).round), `punti doppi (${t}): prima di "Mostra a tutti" li vede solo il narratore`);
  await act(ps, 'advance', n, 'reveal');
  const s = await gs(ps, y);
  ok(s.round.points[x.player_id] === (seen ? 3 : 2), `punti doppi (${t}): ${seen ? '2 per il voto preso + 1 per la vera' : 'senza avviso visto i punti restano normali'}`);
  ok(s.players.find((p) => p.id === x.player_id).score === (seen ? 3 : 2) && s.round.bonus_player === (seen ? x.player_id : null), `punti doppi (${t}): classifica e rivelazione coerenti`);
  if (seen) { // estrazione: circa un round su 3, mai il narratore
    let c = 0, narr = 0;
    for (let i = 0; i < 300; i++) {
      await db.exec(`delete from public.round_bonus where round_id = ${rid}; update public.rounds set phase = 'picking' where id = ${rid}; update public.rounds set phase = 'writing' where id = ${rid}`);
      const b = (await db.query(`select player_id from public.round_bonus where round_id = $1`, [rid])).rows[0];
      if (b) { c++; if (b.player_id === n.player_id) narr++; }
    }
    ok(c > 60 && c < 140 && narr === 0, `punti doppi: estratti ${c} volte su 300, mai al narratore`);
  }
}

// --- Archivio completo (supabase/seed/facts_all.sql): carico, riesecuzione e filtro per categoria
await db.exec(readFileSync('supabase/seed/facts_all.sql', 'utf8'));
await db.exec(readFileSync('supabase/seed/facts_all.sql', 'utf8'));
const cnt = async (w) => (await db.query(`select count(*)::int c from public.facts where ${w}`)).rows[0].c;
ok(await cnt('true') >= 830, 'archivio completo importato (upsert rieseguibile, >= 830 fatti)');
for (const cat of ['History', 'Pop culture', 'Geography', 'Animal kingdom', 'Science', 'Food & Drink', 'Dark/Politically incorrect']) {
  const q = `categoria='${cat}'`;
  ok(await cnt(q) >= 117, `${cat}: almeno 117 fatti con filtro "all"`);
  console.log(`     (nota: ${cat} con "verified" = ${await cnt(q + ` and stato='Verificato'`)} fatti)`);
}
await db.exec(`update public.app_config set value='all' where key='fact_filter'`);
ok(await cnt('private.fact_ok(stato)') > 500, 'filtro "all": tutti i fatti pescabili');

console.log(fails ? `\n${fails} test FALLITI` : '\nTutti i test passati');
process.exit(fails ? 1 : 0);
