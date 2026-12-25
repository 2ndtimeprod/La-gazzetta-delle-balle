-- Salta il voto (modalità creatore): chi conosce già le risposte passa il voto senza bloccare il round.
-- È un voto senza card (option_id null): conta tra chi ha votato, ma non dà punti a nessuno e non entra
-- nelle pagelle (reveal, get_state e final_stats uniscono i voti alle card).
-- Il pulsante compare solo sui dispositivi con la modalità creatore (src/lib/creatore.ts).

alter table public.votes alter column option_id drop not null;

create function public.skip_vote(p_code text, p_player uuid, p_secret uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_n int; v_need int;
begin
  if v_r.phase is distinct from 'voting' then raise exception 'bad_phase'; end if;
  if v_r.narrator_id = v_me.id then raise exception 'is_narrator'; end if;
  begin
    insert into public.votes (round_id, voter_id, option_id) values (v_r.id, v_me.id, null);
  exception when unique_violation then raise exception 'already_voted';
  end;
  -- stessa chiusura di cast_vote
  select count(*) into v_n from public.votes where round_id = v_r.id;
  update public.rounds set vote_count = v_n where id = v_r.id;
  select count(*) into v_need from public.players
   where room_code = v_r.room_code and id <> v_r.narrator_id and not kicked;
  if v_n >= v_need then perform private.reveal(v_r.id); end if;
end $$;
revoke all on function public.skip_vote(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.skip_vote(text, uuid, uuid) to anon, authenticated;
