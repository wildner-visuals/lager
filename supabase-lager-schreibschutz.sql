-- Lager: Schreiben nur noch mit Lager-Code (Julius' Ja vom 29.12.2026). Lesen bleibt offen.
-- Einmalig im Supabase-Projekt „Öffentlich“ im SQL Editor ausführen. Vorher unten HIER-DEN-CODE ersetzen
-- (mindestens 12 Zeichen, z. B. drei Wörter). Den Code nie in diese Datei oder ins Repo schreiben.
begin;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists privat;
revoke all on schema privat from anon, authenticated;
create table if not exists privat.lager_code (id int primary key default 1 check (id = 1), hash text not null);
insert into privat.lager_code (id, hash) values (1, extensions.crypt('HIER-DEN-CODE', extensions.gen_salt('bf', 10)))
  on conflict (id) do update set hash = excluded.hash;

-- Gibt true zurück, wenn gespeichert wurde, false, wenn inzwischen jemand anderes gespeichert hat.
create or replace function public.lager_schreiben(p_code text, p_data jsonb, p_seen timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from privat.lager_code c where c.hash = extensions.crypt(p_code, c.hash)) then
    raise exception 'lager_code_falsch' using errcode = '28000';
  end if;
  if jsonb_typeof(p_data->'products') is distinct from 'array' then raise exception 'lager_daten_ungueltig'; end if;
  update public.lager_bestand set data = p_data, updated_at = now()
   where id = 'main' and updated_at is not distinct from p_seen;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.lager_schreiben(text, jsonb, timestamptz) from public;
grant execute on function public.lager_schreiben(text, jsonb, timestamptz) to anon, authenticated;

-- Direktes Schreiben sperren, Lesen erlauben: alle alten Regeln der Tabelle weg, nur eine Leseregel bleibt.
alter table public.lager_bestand enable row level security;
do $$ declare r record; begin
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'lager_bestand' loop
    execute format('drop policy %I on public.lager_bestand', r.policyname);
  end loop;
end $$;
create policy "lager lesen" on public.lager_bestand for select using (true);
revoke insert, update, delete, truncate on public.lager_bestand from anon, authenticated;
commit;

-- Zurück zum alten Stand, falls etwas klemmt:
-- create policy "lager aendern" on public.lager_bestand for update using (true) with check (true);
-- grant update on public.lager_bestand to anon, authenticated;
