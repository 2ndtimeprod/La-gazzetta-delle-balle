# Sotto Censura (ex Balle credibili / La Gazzetta delle Balle): istruzioni di progetto

Gioco di bluff in stile Fibbage, creato da Dom (Domenico) con un amico. È una web app in tempo reale, in verticale, con un telefono per giocatore.
Rispondi a Dom sempre in italiano. Dom vuole onestà diretta: digli quando sbaglia. Niente domande o offerte a fine risposta, niente emoji pollice in su.

## Regole per risparmiare token (da seguire sempre)
- Modifica solo le righe necessarie; non riscrivere file interi senza motivo.
- Un file per schermata o componente; niente file oltre ~300 righe.
- Non aprire `data/facts.json` (è grande). Per sviluppare e testare usa `data/facts_sample.json`.
- Non rifare mockup o stili se Dom non lo chiede.
- A fine sessione aggiorna la sezione "Stato" (massimo 15 righe: stato attuale e problemi aperti) e aggiungi 2-4 righe in fondo a `docs/STORIA.md`.

## Il round
1. Il narratore non gioca la mano. Di norma si gira a turno nell'ordine della lobby; il direttore può scegliere un narratore fisso che narra ogni round e non è in classifica.
2. Il narratore gira il tamburo a rulli: la categoria la sceglie il server, gli altri vedono lo stesso tamburo girare e fermarsi, poi la categoria a tutta pagina.
3. Il narratore vede la frase intera senza censure e tocca le parole da censurare (parole di fila = una censura, massimo 3, almeno una parola tenuta), oppure applica la censura consigliata dall'archivio. Gli altri vedono solo le parole tenute.
4. Gli altri scrivono una balla per ogni censura: a cronometro acceso 60, 90 o 120 s, scelti dal narratore nella schermata della censura (proposta: 60, o 90 con più di 6 parole censurate); a cronometro spento (default) si aspetta che scrivano tutti. Il narratore vede le balle in diretta, può correggerle e segnalarle come "troppo simili" (con più censure sceglie quali): l'autore riceve un avviso privato (senza sapere se somiglia alla vera o a un'altra balla) e deve cambiare le censure segnalate; finché non la cambia non conta come consegnata e non diventa una card.
5. Il narratore legge ad alta voce tutte le risposte mescolate, vera compresa, come frasi intere che vede solo lui, e può correggere maiuscole e refusi; poi le manda a tutti e gli altri votano (non la propria). Il voto aspetta tutti, anche chi è offline; il narratore può chiuderlo prima. Finché non hanno votato tutti ognuno può cambiare il suo voto (chi l'ha saltato no).
6. Punti: 1 a chi vota la vera; 1 all'autore di una balla per ogni voto ricevuto. Punti doppi a sorpresa: in media un round su 3 un giocatore a caso riceve un avviso privato quando esce la frase e i voti alla sua balla valgono 2; gli altri (narratore compreso) lo scoprono alla rivelazione.
7. Rivelazione (prima la vede solo il narratore, poi "Mostra a tutti"), spiegazione del fatto (campo `spiegazione`), punteggi, narratore successivo.

Solo il narratore manda avanti il round; il direttore (host) lo sostituisce solo se il narratore è offline.
Nell'app non si dice mai "buco" ma "censura"; nel codice restano `holes`/`gap`.

Dibattito (opzione in lobby, default acceso): ogni giocatore non narratore ne lancia uno per partita, da quando arriva la frase fino all'ultimo voto; 60 s, timbro a tutti, solo uno alla volta.

Setup: 3-12 giocatori, 1-3 giri (un giro = tutti i giocatori che giocano fanno il narratore una volta), cronometro on/off (default spento, cambiabile anche a partita in corso), Dark on/off, Estremi on/off (criterio da definire, per ora ignorato).

## Categorie e tamburo
Nei dati ci sono 7 categorie. Nomi da mostrare: History = Storia, Pop culture = Pop culture, Geography = Geografia, Animal kingdom = Animali, Science = Scienza, Food & Drink = Cibo e bevande, Dark/Politically incorrect = Dark.
Facce del tamburo: le 6 categorie normali, più Dark se acceso, più Jolly (il narratore sceglie la categoria) nel 40% delle estrazioni. Riposo: una categoria (Jolly compreso) non esce per le 3 mani seguenti; se non resta nulla, il riposo si ignora.
Interazione: velocità del tamburo pari alla velocità del dito, atterraggio sulla faccia decisa dal server; le lancette rosse laterali scattano a ogni piolo. Pulsante alternativo al gesto; rispettare `prefers-reduced-motion`.

## Dati dei fatti
L'archivio vero è l'Excel `Balle_credibili_archivio_vNN.xlsx`, curato da Dom: i fatti che ha già lavorato lui non si toccano. Fatti nuovi: frasi brevi con solo l'essenziale (dettagli nella spiegazione), riferimenti noti in Italia, risposte in italiano comune.
Import nel database: `python3 tools/import_facts.py archivio.xlsx` (con `--dry-run`) converte, convalida e scrive `supabase/seed/facts_all.sql` (upsert per id, da incollare nel SQL Editor). Solo JSON: `python3 tools/xlsx_to_json.py archivio.xlsx data/facts.json` (`--sample 5` crea il campione). Su Windows `py` al posto di `python3`.
Formato di ogni fatto:
```json
{"id":"POP-099","categoria":"Pop culture","frase":"... per la sua ____ e il suo ____.","risposte":["forma","ronzio"],"spiegazione":"...","stato":"Verificato"}
```
- `____` (4 trattini bassi) è la censura consigliata; il numero di censure è uguale alla lunghezza di `risposte` (1 o 2).
- Si usano TUTTI i fatti (decisione di Dom, 12/11/2026). `app_config.fact_filter` (`all`|`verified`, default `all`) permette di tornare ai soli verificati senza reimportare. I fatti dubbi si segnalano via id e si correggono nell'Excel.
- Le 10 curiosità dell'"Ultim'ora" in home (`src/data/ultimora.ts`) sono escluse dal gioco (lista `ESCLUDI` negli strumenti).
- La risposta vera non deve mai arrivare ai client che non sono il narratore: `facts` non ha lettura pubblica, il client riceve i dati tramite RPC.

## Stack
- Supabase: Postgres, Realtime, RPC (funzioni SQL `security definer`). Progetto unico, quello delle partite vere.
- Frontend: Vite + React + TypeScript, `@supabase/supabase-js`, hosting su Vercel (produzione da `main`, un'anteprima per branch).
- Niente account: stanza con codice di 4 lettere, giocatore = nome + id e segreto salvati in `localStorage`.
- Lo stato di gioco vive sul server; i client si iscrivono ai cambiamenti via Realtime e chiamano RPC per agire.
- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (solo in `.env.local`/Vercel).
- Test: `npm run test:db` (pglite: sicurezza + partite simulate su tutte le migration). Build: `VITE_SUPABASE_URL=https://x.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=x npm run build`.

## Modello dati
- `rooms`: code, host_player_id, settings (giri, dark, estremi, timer, dibattito), phase, round_index, fixed_narrator, created_at.
- `players`: id, room_code, name, score, seat_order (ordine dei narratori), connected, debate_used, kicked. Il segreto sta in `player_secrets` (mai leggibile): il client salva `{playerId, secret}` per stanza e li passa a ogni RPC. Presenza in `player_presence` (battito ogni 15 s, offline dopo 90 s).
- `rounds`: id, room_code, narrator_id, category, fact_id, phase, deadline_at, write_secs, frase_custom/truth_custom (censura del narratore), drum_face/drum_at, debate_by/debate_until, revealed, contatori `bluff_count`/`vote_count` (fanno scattare Realtime).
- `bluffs` (con `fix_parts`, correzione del narratore, e `flagged`/`flag_parts`, segnalazione "troppo simile" e censure da cambiare), `votes`, `facts`.
- Tabelle segrete: `round_pending` (categoria e fatto estratti prima della scrittura), `round_options` (card mescolate, `original_parts`), `round_points`, `app_config`, `fact_reports` (frasi segnalate), `round_bonus` (punti doppi: valgono solo se `seen`, cioè avviso letto con `see_bonus`). `anon` legge solo `rooms`, `players`, `rounds`; il resto passa da `get_state` e dalle RPC (`supabase/migrations/`).
Fasi del round: `picking` → `writing` → `reading` → `voting` → `reveal` → `explain` → `scores`.

## Regole sulle risposte
- Normalizza: minuscole, senza accenti, spazi compressi, punteggiatura tolta.
- Confronto (`private.parts_close`): tolti articoli, preposizioni ed elisioni, due risposte sono "vicine" se uguali, con le stesse parole in altro ordine, o con Levenshtein ≤ len/5. Una balla vicina alla vera è rifiutata (`too_close`).
- Una balla vicina a quella di un altro giocatore è rifiutata (`duplicate`): chi arriva dopo la cambia. Le card non si uniscono mai, così il loro numero non tradisce i doppioni.
- Le correzioni del narratore devono restare vicine al testo del giocatore (`edit_too_far`) e non avvicinarsi alla vera o a un'altra balla.
- Al giocatore `too_close` e `duplicate` danno lo stesso testo ("Troppo simile a una risposta") in un avviso a tutto schermo: testi diversi farebbero capire qual è la vera.
- Chi non scrive in tempo non ha una card.

## Look
Nome dell'app: "Sotto Censura" (decisione di Dom, 21/11/2026; prima "La Gazzetta delle Balle"). Testata e testatina in Anton piatto ("Sotto" + "Censura" rosso); CENSURA sparisce a intervalli dietro un alone rosso con la linea sotto (`components/Title.tsx`, `theme/title.css`). Le censure nelle frasi sono una linea rossa con riflesso. Stile "pagina stampata" (scelta di Dom, 22/12/2026): filetti al posto delle card, angoli netti, niente sfumature né ombre (fa eccezione il tamburo), etichette da almeno 12px senza maiuscoletto; niente corsivi (scelta di Dom, 24/12/2026): note, etichette e segnaposto in IBM Plex Mono (`--f-note`), frasi del gioco in Source Serif 4; rosso su risposte, censure, categoria e punti; scelte attive e notizia vera su fascia invertita (`--slab`). Stile giornale/tabloid, professionale, senza emoji come icone, soggetti originali. Due edizioni come set di token CSS (`src/theme/tokens.css`), scelta per dispositivo, si cambia con l'icona in alto a destra su ogni schermata (Dom, 28/12/2026):
- Edizione della sera (scura): sfondo #0A0A0A, testo #F1E9D8, rosso #D9574B; font Anton, Source Serif 4, IBM Plex Mono.
- Il Quotidiano (chiara): sfondo #FAF7F0, testo #111111, rosso #9E2A36; font Playfair Display, Inter (pulsanti), Source Serif 4, IBM Plex Mono.
Mockup di riferimento in `mockups/` e nei canvas di Claude Design. Font inclusi con `@fontsource` (`src/theme/fonts.ts`), niente Google Fonts.
Anteprime con dati finti solo in `npm run dev` (`src/dev/Anteprima.tsx`): `/?anteprima=home|categoria|edizione|tutorial|lobby|tamburo|tamburo-dark|censura|censurato|scrive|scrive-doppi|doppi|segnalata|segnalata2|narratore|narratore2|lettura|ascolta|vota|votato|saltato|rivela|rivela-narratore|spiega|punti|fine|fine-pari|fine-12|fine-zero|fine-senza` (per `categoria`: `&cat=Science`). Stanza di prova con 4 giocatori su un solo telefono: `/?prova` (funziona anche in produzione e nelle anteprime Vercel).

## Struttura del repo
```
CLAUDE.md
data/        facts_sample.json (sviluppo), facts.json (completo, solo per l'import)
docs/        STORIA.md (cronologia delle sessioni), handoff_v5.md
tools/       xlsx_to_json.py, facts_to_sql.py, import_facts.py
supabase/    migrations/ (schema, policy, RPC), seed/
src/         app React: screens/ (round/ per le fasi), components/, lib/, theme/, data/, dev/
mockups/     sorgenti dei mockup
```

## Stato
Aggiornato al 28/12/2026 (archivio v14). Cronologia completa in `docs/STORIA.md`.
- Gioco completo e provato con gli amici: lobby, tamburo condiviso, censura scelta dal narratore, scrittura con balle in diretta, lettura e correzione, voto, rivelazione, spiegazione, classifica, dibattito, tutorial, stanza di prova. La modalità attuale resta finché non arriva un nuovo feedback.
- Database: migration 0001-0025 (l'ultima: `0025_change_vote_double_points.sql`, applicata da Dom il 28/12). La prossima è la 0026.
- Appunti di Dom (28/12): voto modificabile, punti doppi a sorpresa, durata del cronometro scelta dal narratore, classifica a tendina, categoria su fascia rossa (`RoundHeader.tsx`) e in grande accanto a "Notizia vera, censurata", avviso a tutto schermo per la balla rifiutata, "Balle consegnate" solo al narratore, icona dell'edizione ovunque. Controllato con screenshot, non ancora provato in una partita vera. Gli aiuti tipo 50:50 sono in attesa che Dom scelga.
- Modalità creatore (25/12): `/?creatore` la accende sul dispositivo (si spegne dalla home) e al voto compare "La so già: salto il voto". Il salto conta come votato (`votes.option_id` null), senza punti per chi salta; le sue balle ne prendono come sempre. Non ancora provata in una partita vera.
- Tasto temporaneo "Segnala e cambia frase" (24/12): prima di censurare il narratore scarta la frase con un motivo e ne riceve un'altra della stessa categoria. Registro in `fact_reports` (leggibile solo da Supabase); la frase resta fuori da tutte le partite finché `rivista` è false. Le correzioni vanno anche nell'Excel. Per toglierlo: via `ReportFact` da `Censor.tsx`.
- Segnalazione "troppo simile" del narratore, voto che aspetta tutti, cronometro spento di default, categoria nell'etichetta della notizia: provati da Dom (18/12). L'avviso della segnalazione è a tutto schermo finché non lo si tocca; con più censure il narratore segnala solo quelle da cambiare (non ancora provato su telefono).
- Restyling "pagina stampata" su tutte le schermate (22/12): controllato con screenshot nelle due edizioni, anche a 320px con 12 giocatori; non ancora provato su telefoni veri. Nessuna migration.
- Archivio v14 (24/12): 840 fatti, 120 per categoria (obiettivo di Dom); nel gioco 830, fuori i 10 dell'Ultim'ora. Importato nel database (832 fatti: restano SCI-003 e POP-003, decisione di Dom). 253 verificati, i 299 nuovi quasi tutti a memoria; si usano tutti (`fact_filter = all`). Con `verified` Animali (1), Geografia (4), Dark (17), Scienza (17) e Storia (26) restano quasi vuote.
- Stanza di prova (24/12): cambio giocatore senza "Caricamento" né animazioni d'ingresso, un solo canale Realtime per stanza, battiti di tutti i giocatori finti (prima partivano solo per quello attivo, gli altri finivano offline). Nessuna migration; non ancora provato su telefono.
- Via tutti i corsivi (24/12): IBM Plex Mono al loro posto nelle due edizioni, controllato con screenshot su tutte le schermate a 390 e 320px.
- Fine partita: "Le pagelle" al posto del podio (scelta di Dom, 24/12). Titolo e commento per ogni giocatore ricavati dai voti (`lib/pagelle.ts`, regole e testi), con la balla più creduta di chi vince. Senza la 0022 restano solo nomi e punti.
- Obiettivo finale: stampare Sotto Censura come gioco fisico; l'app è il banco di prova.

Problemi aperti:
- Nessun rate limit per IP (servirebbe una Edge Function); il tetto di 300 stanze e la pulizia sono solo un freno.
- Criterio "Estremi" da definire (l'opzione resta nei dati ma è stata tolta dalla lobby finché non fa qualcosa).
- Tamburo condiviso, dibattito e restyling non provati a fondo su telefoni veri.
