-- Registro delle frasi da rivedere (strumento temporaneo di Dom).
-- Prima di censurare, il narratore può segnalare la frase con un motivo: ne riceve un'altra della stessa categoria
-- e quella segnalata non esce più in nessuna partita finché `rivista` resta false.
-- Niente chiave esterna su facts: la segnalazione resta anche se il fatto viene eliminato.
create table public.fact_reports (
  id bigint generated always as identity primary key,
  fact_id text not null,
  motivo text not null check (motivo in ('poco_interessante', 'scritta_male', 'poco_strana', 'altro')),
  frase text not null,
  risposte text[] not null,
  room_code text,
  created_at timestamptz not null default now(),
  rivista boolean not null default false
);
create index fact_reports_open on public.fact_reports (fact_id) where not rivista;
alter table public.fact_reports enable row level security;
revoke all on public.fact_reports from anon, authenticated;

create or replace function private.draw_fact(p_code text, p_cat text) returns text language sql volatile as $$
  select f.id from public.facts f
   where f.categoria = p_cat and private.fact_ok(f.stato)
     and f.id not in (select r.fact_id from public.rounds r
                       where r.room_code = p_code and r.fact_id is not null)
     and not exists (select 1 from public.fact_reports x where x.fact_id = f.id and not x.rivista)
   order by random() limit 1
$$;

-- true: frase cambiata; false: segnalazione salvata, ma la categoria non ha altre frasi e resta questa.
create function public.report_fact(p_code text, p_player uuid, p_secret uuid, p_motivo text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_me public.players := private.auth(p_code, p_player, p_secret);
        v_r public.rounds := private.lock_round(v_me.room_code); v_p public.round_pending; v_new text;
begin
  if v_r.narrator_id <> v_me.id then raise exception 'not_narrator'; end if;
  select * into v_p from public.round_pending where round_id = v_r.id;
  if v_r.phase <> 'picking' or v_p.round_id is null then raise exception 'bad_phase'; end if;
  if p_motivo is null or p_motivo not in ('poco_interessante', 'scritta_male', 'poco_strana', 'altro') then
    raise exception 'bad_reason';
  end if;
  insert into public.fact_reports (fact_id, motivo, frase, risposte, room_code)
    select f.id, p_motivo, f.frase, f.risposte, v_r.room_code from public.facts f where f.id = v_p.fact_id;
  v_new := private.draw_fact(v_r.room_code, v_p.category);
  if v_new is null then return false; end if;
  update public.round_pending set fact_id = v_new where round_id = v_r.id;
  return true;
end $$;
revoke all on function public.report_fact(text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.report_fact(text, uuid, uuid, text) to anon, authenticated;
