-- Pagelle di fine partita: per ogni giocatore quante volte ha votato (cast), quante notizie vere ha riconosciuto (truths),
-- quante balle ha scritto (lies), quanti voti hanno preso (fooled) e la sua balla più creduta (best).
-- Sola lettura, solo a partita finita; contano i round con i voti già mostrati a tutti.

create function public.final_stats(p_code text, p_player uuid, p_secret uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
begin
  if (select phase from public.rooms where code = v_me.room_code) <> 'finished' then raise exception 'bad_phase'; end if;
  return coalesce((
    with rr as (
      select r.id, r.idx, coalesce(r.frase_custom, f.frase) as frase
        from public.rounds r left join public.facts f on f.id = r.fact_id
       where r.room_code = v_me.room_code and r.revealed
    ), vv as (
      select v.voter_id, o.is_true from public.votes v join public.round_options o on o.id = v.option_id where v.round_id in (select id from rr)
    ), ll as (
      select a.author, rr.idx, rr.frase, o.parts, (select count(*) from public.votes v where v.option_id = o.id) as votes
        from public.round_options o join rr on rr.id = o.round_id cross join lateral unnest(o.author_ids) as a(author)
       where not o.is_true
    )
    select jsonb_object_agg(p.id, jsonb_build_object(
      'cast', (select count(*) from vv where voter_id = p.id),
      'truths', (select count(*) from vv where voter_id = p.id and is_true),
      'lies', (select count(*) from ll where author = p.id),
      'fooled', (select coalesce(sum(votes), 0) from ll where author = p.id),
      'best', (select jsonb_build_object('frase', frase, 'parts', to_jsonb(parts), 'votes', votes)
                 from ll where author = p.id and votes > 0 order by votes desc, idx limit 1)))
      from public.players p where p.room_code = v_me.room_code), '{}');
end $$;
revoke all on function public.final_stats(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.final_stats(text, uuid, uuid) to anon, authenticated;
