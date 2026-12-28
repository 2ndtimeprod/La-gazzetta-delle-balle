-- Appunti di Dom del 28/12/2026.
-- 1. cast_vote: il voto si può cambiare finché non hanno votato tutti (l'ultimo voto chiude, come prima).
--    Chi ha saltato il voto (0024) non può ripensarci.
-- 2. Punti doppi a sorpresa: in media un round su 3, quando esce la frase, un giocatore a caso riceve un avviso
--    privato: i voti presi dalla sua balla in quel round valgono 2 invece di 1. Il punto per la vera resta 1.
--    Nessun altro lo sa fino alla rivelazione. Vale solo se l'avviso è stato visto (see_bonus): così un telefono
--    con la versione vecchia dell'app non raddoppia punti senza dirlo.
-- 3. start_writing: il narratore può scegliere la durata del cronometro (p_secs: 60, 90 o 120). Senza scelta resta
--    60 s, 90 con più di 6 parole censurate. Il cronometro riacceso a metà scrittura riparte dalla stessa durata.

create table public.round_bonus (
  round_id bigint primary key references public.rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  seen boolean not null default false
);
alter table public.round_bonus enable row level security;
revoke all on public.round_bonus from public, anon, authenticated;

-- Estrazione all'apertura della scrittura, da qualunque funzione parta.
create function private.draw_bonus() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if random() < 1.0 / 3 then
    insert into public.round_bonus (round_id, player_id)
      select new.id, p.id from public.players p
       where p.room_code = new.room_code and p.id <> new.narrator_id and p.connected and not p.kicked
       order by random() limit 1
      on conflict (round_id) do nothing;
  end if;
  return null;
end $$;
revoke all on function private.draw_bonus() from public, anon, authenticated;
create trigger rounds_draw_bonus after update of phase on public.rounds
  for each row when (old.phase = 'picking' and new.phase = 'writing') execute function private.draw_bonus();

create function public.see_bonus(p_code text, p_player uuid, p_secret uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code);
begin
  if v_r.phase not in ('writing', 'reading', 'voting') then return; end if; -- a voti chiusi non cambia più nulla
  update public.round_bonus set seen = true where round_id = v_r.id and player_id = v_me.id;
end $$;
revoke all on function public.see_bonus(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.see_bonus(text, uuid, uuid) to anon, authenticated;

-- Come nella 0017, più i punti doppi.
create or replace function private.reveal(p_round bigint) returns void language plpgsql as $$
begin
  insert into public.round_points (round_id, player_id, points)
    select p_round, pid, sum(pts) from (
      select v.voter_id as pid, 1 as pts
        from public.votes v join public.round_options o on o.id = v.option_id
       where v.round_id = p_round and o.is_true
      union all
      select a, case when exists (select 1 from public.round_bonus b
                              where b.round_id = p_round and b.player_id = a and b.seen) then 2 else 1 end
        from public.votes v join public.round_options o on o.id = v.option_id
        cross join lateral unnest(o.author_ids) as a
       where v.round_id = p_round and not o.is_true
    ) q group by pid;
  update public.rounds set phase = 'reveal', revealed = false where id = p_round;
end $$;

-- Come nella 0020, ma un secondo voto sostituisce il primo.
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
  insert into public.votes (round_id, voter_id, option_id) values (v_r.id, v_me.id, p_option)
    on conflict (round_id, voter_id) do update set option_id = excluded.option_id where votes.option_id is not null;
  if not found then raise exception 'already_voted'; end if; -- voto saltato: non si cambia
  select count(*) into v_n from public.votes where round_id = v_r.id;
  update public.rounds set vote_count = v_n where id = v_r.id;
  select count(*) into v_need from public.players
   where room_code = v_r.room_code and id <> v_r.narrator_id and not kicked;
  if v_n >= v_need then perform private.reveal(v_r.id); end if;
end $$;

-- Come nella 0021, più my_bonus e bonus_player.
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

    -- Punti doppi: finché si gioca la mano lo sa solo chi li ha ricevuti (nemmeno il narratore).
    if v_r.phase in ('writing', 'reading', 'voting') then
      v_round := v_round || jsonb_build_object('my_bonus',
        (select jsonb_build_object('seen', b.seen) from public.round_bonus b where b.round_id = v_r.id and b.player_id = v_me.id));
    end if;

    if v_r.phase = 'writing' then
      v_round := v_round || jsonb_build_object(
        'my_bluff', (select to_jsonb(b.parts) from public.bluffs b where b.round_id = v_r.id and b.player_id = v_me.id),
        'my_flagged', coalesce((select b.flagged from public.bluffs b where b.round_id = v_r.id and b.player_id = v_me.id), false),
        'my_flag_parts', (select to_jsonb(b.flag_parts) from public.bluffs b where b.round_id = v_r.id and b.player_id = v_me.id and b.flagged),
        'submitted', coalesce((select jsonb_agg(b.player_id) from public.bluffs b where b.round_id = v_r.id), '[]'));
      if v_me.id = v_r.narrator_id then
        v_round := v_round || jsonb_build_object('live', coalesce((
          select jsonb_agg(jsonb_build_object('player_id', b.player_id, 'parts', coalesce(b.fix_parts, b.parts),
                   'original', case when b.fix_parts is not null then to_jsonb(b.parts) end, 'changed', b.changed, 'flagged', b.flagged, 'flag_parts', to_jsonb(b.flag_parts)) order by b.created_at)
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
        'bonus_player', (select b.player_id from public.round_bonus b where b.round_id = v_r.id and b.seen),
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

-- Come nella 0017, più p_secs. La firma vecchia sparisce, ma chi chiama senza p_secs (app già online) funziona lo stesso.
drop function public.start_writing(text, uuid, uuid, int[]);
create function public.start_writing(p_code text, p_player uuid, p_secret uuid, p_censor int[] default null, p_secs int default null) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_host uuid; v_p public.round_pending; v_timer boolean;
        v_f public.facts; v_c jsonb; v_secs int := 60;
begin
  if v_r.phase <> 'picking' then return; end if; -- già aperta da un altro client
  select host_player_id, coalesce((settings->>'timer')::boolean, true) into v_host, v_timer
    from public.rooms where code = v_r.room_code;
  if not private.can_lead(v_r, v_me.id) then raise exception 'not_narrator'; end if;
  if p_censor is not null and cardinality(p_censor) > 0 and v_me.id <> v_r.narrator_id then raise exception 'not_narrator'; end if;
  select * into v_p from public.round_pending where round_id = v_r.id;
  if v_p.round_id is null then raise exception 'bad_phase'; end if;
  if p_censor is not null and cardinality(p_censor) > 0 then
    select * into v_f from public.facts where id = v_p.fact_id;
    v_c := private.censor(v_f, p_censor);
    if (v_c->>'words')::int > 6 then v_secs := 90; end if;
  end if;
  if p_secs is not null then
    if p_secs not in (60, 90, 120) then raise exception 'bad_secs'; end if;
    v_secs := p_secs;
  end if;
  update public.rounds
     set category = v_p.category, fact_id = v_p.fact_id, phase = 'writing', write_secs = v_secs,
         frase_custom = v_c->>'frase',
         truth_custom = case when v_c is null then null else array(select jsonb_array_elements_text(v_c->'parts')) end,
         deadline_at = case when v_timer then now() + make_interval(secs => v_secs) end
   where id = v_r.id;
  delete from public.round_pending where round_id = v_r.id;
end $$;
revoke all on function public.start_writing(text, uuid, uuid, int[], int) from public, anon, authenticated;
grant execute on function public.start_writing(text, uuid, uuid, int[], int) to anon, authenticated;

-- Come nella 0012, ma riparte da write_secs invece che sempre da 60.
create or replace function public.update_settings(p_code text, p_player uuid, p_secret uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_room public.rooms; v_timer boolean;
begin
  select * into v_room from public.rooms where code = v_me.room_code for update;
  if v_room.host_player_id <> v_me.id then raise exception 'not_host'; end if;
  if v_room.phase = 'finished' then raise exception 'game_started'; end if;
  if v_room.phase <> 'lobby' and p_settings ?| array['giri', 'dark', 'estremi', 'dibattito'] then raise exception 'game_started'; end if;
  v_timer := coalesce((p_settings->>'timer')::boolean, (v_room.settings->>'timer')::boolean, true);
  update public.rooms set settings = jsonb_build_object(
    'giri', least(3, greatest(1, coalesce((p_settings->>'giri')::int, (settings->>'giri')::int))),
    'dark', coalesce((p_settings->>'dark')::boolean, (settings->>'dark')::boolean),
    'estremi', coalesce((p_settings->>'estremi')::boolean, (settings->>'estremi')::boolean),
    'timer', v_timer,
    'dibattito', coalesce((p_settings->>'dibattito')::boolean, (v_room.settings->>'dibattito')::boolean, true))
   where code = v_me.room_code;
  if v_room.phase = 'playing' and v_r.phase = 'writing' then
    if not v_timer then
      update public.rounds set deadline_at = null where id = v_r.id;
    elsif v_r.deadline_at is null then
      update public.rounds set deadline_at = now() + make_interval(secs => v_r.write_secs) where id = v_r.id;
    end if;
  end if;
end $$;
