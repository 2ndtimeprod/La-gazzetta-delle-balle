-- Round senza fretta e segnalazioni del narratore.
-- 1. flag_bluff: durante la scrittura il narratore segnala a un giocatore che la sua balla è troppo simile
--    (alla vera o a un'altra: il giocatore non sa a quale). La balla segnalata non conta come consegnata e non
--    diventa una card finché l'autore non la riscrive; il narratore può togliere la segnalazione.
-- 2. Il voto aspetta tutti i giocatori non tolti, anche chi ha il telefono bloccato: niente chiusura per inattività
--    (sweep non chiude più il voto). Il narratore può sempre chiuderlo a mano.
-- 3. Le stanze nuove partono con il cronometro spento (tempo illimitato); il direttore può accenderlo.

alter table public.bluffs add column if not exists flagged boolean not null default false;

create function public.flag_bluff(p_code text, p_player uuid, p_secret uuid, p_target uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_n int; v_need int;
begin
  if v_r.phase <> 'writing' then raise exception 'bad_phase'; end if;
  if v_r.narrator_id <> v_me.id then raise exception 'not_narrator'; end if;
  update public.bluffs set flagged = coalesce(p_on, true) where round_id = v_r.id and player_id = p_target;
  if not found then raise exception 'bad_option'; end if;
  select count(*) into v_n from public.bluffs where round_id = v_r.id and not flagged;
  update public.rounds set bluff_count = v_n, live_rev = live_rev + 1 where id = v_r.id;
  -- segnalazione tolta all'ultima balla mancante: la scrittura si chiude come con un invio
  select count(*) into v_need from public.players
   where room_code = v_r.room_code and id <> v_r.narrator_id and not kicked and (connected or v_r.deadline_at is null);
  if v_n >= v_need then perform private.finish_writing(v_r.id); end if;
end $$;
revoke all on function public.flag_bluff(text, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.flag_bluff(text, uuid, uuid, uuid, boolean) to anon, authenticated;

create or replace function public.submit_bluff(p_code text, p_player uuid, p_secret uuid, p_parts text[]) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_f public.facts; v_parts text[] := '{}'; v_x text; v_t text;
        v_norm text; v_need int; v_n int;
begin
  if v_r.phase <> 'writing' or now() > v_r.deadline_at + interval '3 seconds' then raise exception 'bad_phase'; end if;
  if v_r.narrator_id = v_me.id then raise exception 'is_narrator'; end if;
  select * into v_f from public.facts where id = v_r.fact_id;
  if v_r.frase_custom is not null then v_f.frase := v_r.frase_custom; v_f.risposte := v_r.truth_custom; end if;
  if p_parts is null or cardinality(p_parts) <> cardinality(v_f.risposte) then raise exception 'bad_parts'; end if;
  foreach v_x in array p_parts loop
    v_t := btrim(regexp_replace(coalesce(v_x, ''), '\s+', ' ', 'g'));
    if char_length(v_t) not between 1 and (case when v_r.frase_custom is null then 80 else 200 end) or private.norm(v_t) = '' then raise exception 'bad_text'; end if;
    v_parts := array_append(v_parts, v_t);
  end loop;
  v_norm := private.norm_parts(v_parts);
  if private.parts_close(v_parts, v_f.risposte) then raise exception 'too_close'; end if;
  -- niente due balle uguali (o quasi) nello stesso round: chi arriva dopo deve cambiarla
  if exists (select 1 from public.bluffs b where b.round_id = v_r.id and b.player_id <> v_me.id
                and private.parts_close(b.parts, v_parts)) then raise exception 'duplicate'; end if;
  -- balla segnalata dal narratore: va cambiata davvero, non basta un ritocco
  if exists (select 1 from public.bluffs b where b.round_id = v_r.id and b.player_id = v_me.id and b.flagged
                and private.parts_close(b.parts, v_parts)) then raise exception 'still_close'; end if;
  insert into public.bluffs (round_id, player_id, parts, normalized) values (v_r.id, v_me.id, v_parts, v_norm)
    on conflict (round_id, player_id) do update set parts = excluded.parts, normalized = excluded.normalized, fix_parts = null, changed = true, flagged = false;
  select count(*) into v_n from public.bluffs where round_id = v_r.id and not flagged;
  update public.rounds set bluff_count = v_n, live_rev = live_rev + 1 where id = v_r.id;
  select count(*) into v_need from public.players
   where room_code = v_r.room_code and id <> v_r.narrator_id and not kicked and (connected or v_r.deadline_at is null);
  if v_n >= v_need then perform private.finish_writing(v_r.id); end if;
end $$;

create or replace function private.finish_writing(p_round bigint) returns void language plpgsql as $$
declare v_fact public.facts; v_nb int; v_cf text; v_ct text[];
begin
  select f.* into v_fact from public.facts f join public.rounds r on r.fact_id = f.id where r.id = p_round;
  select r.frase_custom, r.truth_custom into v_cf, v_ct from public.rounds r where r.id = p_round;
  if v_cf is not null then v_fact.risposte := v_ct; end if;
  insert into public.round_options (round_id, parts, normalized, is_true)
    values (p_round, v_fact.risposte, private.norm_parts(v_fact.risposte), true);
  -- una card per balla (i doppioni sono rifiutati all'invio), con la correzione del narratore se c'è
  insert into public.round_options (round_id, parts, normalized, is_true, author_ids, original_parts)
    select p_round, coalesce(fix_parts, parts), private.norm_parts(coalesce(fix_parts, parts)), false, array[player_id],
           case when fix_parts is not null then parts end
      from public.bluffs where round_id = p_round and not flagged;
  update public.round_options o set position = s.rn
    from (select id, row_number() over (order by random()) rn
            from public.round_options where round_id = p_round) s
   where o.id = s.id;
  select count(*) into v_nb from public.bluffs where round_id = p_round and not flagged;
  if v_nb = 0 then
    perform private.reveal(p_round);
  else
    update public.rounds set phase = 'reading' where id = p_round;
  end if;
end $$;

create or replace function private.sweep(p_code text) returns void language plpgsql as $$
declare v_room public.rooms; v_r public.rounds; v_need int; v_next uuid;
begin
  v_r := private.lock_round(p_code);               -- stesso ordine di lock delle altre RPC: round, poi stanza
  select * into v_room from public.rooms where code = p_code for update;
  if not found then return; end if;

  update public.players p set connected = false
   where p.room_code = p_code and p.connected
     and coalesce((select pp.last_seen from public.player_presence pp where pp.player_id = p.id), p.created_at)
         < now() - interval '90 seconds';

  if not exists (select 1 from public.players where id = v_room.host_player_id and connected) then
    select id into v_next from public.players where room_code = p_code and connected order by seat_order, created_at limit 1;
    if v_next is not null then update public.rooms set host_player_id = v_next where code = p_code; end if;
  end if;

  if v_room.phase <> 'playing' or v_r.id is null then return; end if;
  if (select count(*) from public.players where room_code = p_code and connected) < 2 then return; end if;

  select count(*) into v_need from public.players where room_code = p_code and connected and id <> v_r.narrator_id;
  if v_need > 0 then
    -- senza cronometro chi è offline (telefono bloccato mentre pensa) non viene saltato: si aspetta o chiude il narratore
    -- il voto non si chiude mai per assenza: aspetta tutti (o il narratore che lo chiude)
    if v_r.phase = 'writing' and v_r.deadline_at is not null and (select count(*) from public.bluffs where round_id = v_r.id) >= v_need then
      perform private.finish_writing(v_r.id);
    end if;
  end if;
end $$;

create or replace function public.cast_vote(p_code text, p_player uuid, p_secret uuid, p_option bigint) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_o public.round_options; v_n int; v_need int;
begin
  if v_r.phase <> 'voting' then raise exception 'bad_phase'; end if;
  if v_r.narrator_id = v_me.id then raise exception 'is_narrator'; end if;
  select * into v_o from public.round_options where id = p_option and round_id = v_r.id;
  if not found then raise exception 'bad_option'; end if;
  if v_me.id = any (v_o.author_ids) then raise exception 'own_bluff'; end if;
  begin
    insert into public.votes (round_id, voter_id, option_id) values (v_r.id, v_me.id, p_option);
  exception when unique_violation then raise exception 'already_voted';
  end;
  select count(*) into v_n from public.votes where round_id = v_r.id;
  update public.rounds set vote_count = v_n where id = v_r.id;
  select count(*) into v_need from public.players
   where room_code = v_r.room_code and id <> v_r.narrator_id and not kicked;
  if v_n >= v_need then perform private.reveal(v_r.id); end if;
end $$;

create or replace function public.create_room(p_name text, p_settings jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_code text; v_p public.players; v_s uuid; v_set jsonb; v_name text := btrim(coalesce(p_name,''));
begin
  if char_length(v_name) not between 1 and 20 then raise exception 'bad_name'; end if;
  perform private.cleanup_rooms();
  if (select count(*) from public.rooms) >= 300 then raise exception 'too_many_rooms'; end if;
  v_set := jsonb_build_object(
    'giri', least(3, greatest(1, coalesce((p_settings->>'giri')::int, 1))),
    'dark', coalesce((p_settings->>'dark')::boolean, false),
    'estremi', coalesce((p_settings->>'estremi')::boolean, false),
    'timer', coalesce((p_settings->>'timer')::boolean, false));
  loop
    v_code := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random()*24)::int, 1), '')
                 from generate_series(1,4));
    begin
      insert into public.rooms (code, settings) values (v_code, v_set);
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  insert into public.players (room_code, name, seat_order) values (v_code, v_name, 0) returning * into v_p;
  insert into public.player_secrets (player_id) values (v_p.id) returning secret into v_s;
  update public.rooms set host_player_id = v_p.id where code = v_code;
  return jsonb_build_object('code', v_code, 'player_id', v_p.id, 'secret', v_s);
end $$;

create or replace function public.get_state(p_code text, p_player uuid, p_secret uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_me public.players := private.auth(p_code, p_player, p_secret);
  v_room public.rooms; v_r public.rounds; v_f public.facts; v_p public.round_pending; v_rank int; v_round jsonb; v_n int;
begin
  select * into v_room from public.rooms where code = v_me.room_code;
  select * into v_r from public.rounds where room_code = v_room.code order by idx desc limit 1;
  v_n := private.rotation_size(v_room.code);

  if v_r.id is not null then
    v_rank := array_position(array['picking','writing','reading','voting','reveal','explain','scores'], v_r.phase);
    v_round := jsonb_build_object(
      'id', v_r.id, 'idx', v_r.idx, 'total', (v_room.settings->>'giri')::int * v_n,
      'narrator_id', v_r.narrator_id, 'phase', v_r.phase, 'category', v_r.category,
      'jolly', v_r.jolly, 'drum_face', v_r.drum_face, 'drum_at', v_r.drum_at, 'deadline_at', v_r.deadline_at,
      'bluff_count', v_r.bluff_count, 'vote_count', v_r.vote_count,
      'debate_by', v_r.debate_by, 'debate_until', v_r.debate_until,
      'custom', v_r.frase_custom is not null, 'revealed', v_r.revealed, 'live_rev', v_r.live_rev, 'write_secs', v_r.write_secs,
      'pending', exists (select 1 from public.round_pending p where p.round_id = v_r.id));

    -- Frase pronta ma non ancora pubblicata: solo il narratore la vede intera, divisa in parole da censurare.
    if v_r.phase = 'picking' and v_me.id = v_r.narrator_id then
      select * into v_p from public.round_pending where round_id = v_r.id;
      if v_p.round_id is not null then
        select * into v_f from public.facts where id = v_p.fact_id;
        v_round := v_round || jsonb_build_object('pending_category', v_p.category, 'tokens', private.fact_tokens(v_f));
        v_f := null;
      end if;
    end if;

    if v_r.fact_id is not null then
      select * into v_f from public.facts where id = v_r.fact_id;
      if v_r.frase_custom is not null then v_f.frase := v_r.frase_custom; v_f.risposte := v_r.truth_custom; end if;
      v_round := v_round || jsonb_build_object('frase', v_f.frase, 'holes', cardinality(v_f.risposte));
      if v_me.id = v_r.narrator_id or v_rank >= 6 or (v_rank = 5 and v_r.revealed) then
        v_round := v_round || jsonb_build_object('truth', to_jsonb(v_f.risposte));
      end if;
      if v_rank >= 6 then
        v_round := v_round || jsonb_build_object('spiegazione', v_f.spiegazione);
      end if;
    end if;

    if v_r.phase = 'writing' then
      v_round := v_round || jsonb_build_object(
        'my_bluff', (select to_jsonb(b.parts) from public.bluffs b where b.round_id = v_r.id and b.player_id = v_me.id),
        'my_flagged', coalesce((select b.flagged from public.bluffs b where b.round_id = v_r.id and b.player_id = v_me.id), false),
        'submitted', coalesce((select jsonb_agg(b.player_id) from public.bluffs b where b.round_id = v_r.id), '[]'));
      if v_me.id = v_r.narrator_id then
        v_round := v_round || jsonb_build_object('live', coalesce((
          select jsonb_agg(jsonb_build_object('player_id', b.player_id, 'parts', coalesce(b.fix_parts, b.parts),
                   'original', case when b.fix_parts is not null then to_jsonb(b.parts) end, 'changed', b.changed, 'flagged', b.flagged) order by b.created_at)
            from public.bluffs b where b.round_id = v_r.id), '[]'));
      end if;
    end if;

    -- Lettura: le card complete le vede solo il narratore (con la vera, gli autori e l'originale se corretta);
    -- gli altri sanno solo quante sono. Al voto arrivano a tutti, già corrette.
    if v_r.phase = 'reading' then
      v_round := v_round || jsonb_build_object('option_count',
        (select count(*) from public.round_options o where o.round_id = v_r.id));
      if v_me.id = v_r.narrator_id then
        v_round := v_round || jsonb_build_object('options', coalesce((
          select jsonb_agg(jsonb_build_object('id', o.id, 'parts', o.parts, 'is_true', o.is_true,
                   'authors', to_jsonb(o.author_ids), 'original', to_jsonb(o.original_parts)) order by o.position)
            from public.round_options o where o.round_id = v_r.id), '[]'));
      end if;
    end if;

    if v_r.phase = 'voting' then
      v_round := v_round || jsonb_build_object('options', coalesce((
        select jsonb_agg(jsonb_build_object('id', o.id, 'parts', o.parts, 'mine', v_me.id = any (o.author_ids))
                         order by o.position)
          from public.round_options o where o.round_id = v_r.id), '[]'));
    end if;

    if v_r.phase = 'voting' then
      v_round := v_round || jsonb_build_object(
        'voted', coalesce((select jsonb_agg(v.voter_id) from public.votes v where v.round_id = v_r.id), '[]'),
        'my_vote', (select v.option_id from public.votes v where v.round_id = v_r.id and v.voter_id = v_me.id));
    end if;

    if v_rank >= 6 or (v_rank = 5 and (v_r.revealed or v_me.id = v_r.narrator_id)) then
      v_round := v_round || jsonb_build_object(
        'options', coalesce((
          select jsonb_agg(jsonb_build_object('id', o.id, 'parts', o.parts, 'is_true', o.is_true,
                   'authors', to_jsonb(o.author_ids),
                   'voters', coalesce((select jsonb_agg(v.voter_id) from public.votes v where v.option_id = o.id), '[]'))
                   order by o.position)
            from public.round_options o where o.round_id = v_r.id), '[]'),
        'points', coalesce((select jsonb_object_agg(rp.player_id, rp.points)
                              from public.round_points rp where rp.round_id = v_r.id), '{}'));
    end if;
  end if;

  return jsonb_build_object(
    'now', now(), 'me', v_me.id, 'room', to_jsonb(v_room), 'round', v_round,
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'score', p.score,
                'seat', p.seat_order, 'connected', p.connected, 'debate_used', p.debate_used, 'kicked', p.kicked) order by p.seat_order, p.created_at)
                from public.players p where p.room_code = v_room.code), '[]'));
end $$;
