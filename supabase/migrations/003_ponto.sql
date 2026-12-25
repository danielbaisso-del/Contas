-- Aba Ponto: horários do trabalho, folgas e fotos dos papéis de ponto.
-- Execute este arquivo inteiro no SQL Editor do Supabase, depois do 001 e do 002.
-- Pode ser executado de novo sem apagar nada.

-- Jornada combinada de cada pessoa. A lista tem 7 posições, de domingo a sábado,
-- com os minutos de trabalho de cada dia. Zero quer dizer que é dia de folga.
create table if not exists public.work_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  weekday_minutes integer[] not null default '{0,480,480,480,480,480,0}'
    check (cardinality(weekday_minutes) = 7 and 0 <= all (weekday_minutes) and 1440 >= all (weekday_minutes)),
  break_minutes integer not null default 60 check (break_minutes between 0 and 480),
  tolerance_minutes integer not null default 10 check (tolerance_minutes between 0 and 60),
  updated_at timestamptz not null default now()
);

-- Uma linha por pessoa e por dia. Os horários são os do relógio de quem bateu o ponto.
-- Saída menor que a entrada quer dizer que o turno passou da meia-noite.
create table if not exists public.work_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  work_on date not null,
  kind text not null default 'work' check (kind in ('work', 'off', 'holiday', 'vacation', 'sick')),
  clock_in time,
  break_start time,
  break_end time,
  clock_out time,
  expected_minutes integer not null default 0 check (expected_minutes between 0 and 1440),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, work_on)
);

-- A imagem fica no armazenamento privado do Supabase. Aqui fica a ligação com o dia.
create table if not exists public.work_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  work_on date not null,
  path text not null unique,
  created_at timestamptz not null default now(),
  constraint work_photos_own_folder check (path like user_id::text || '/%')
);

create index if not exists work_photos_user_day_idx on public.work_photos (user_id, work_on desc);

-- Guarda em cada dia a jornada que valia quando ele foi criado.
-- Assim, mudar a jornada depois não altera o saldo dos meses antigos.
create or replace function public.fill_work_day_expected()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_week integer[];
begin
  select weekday_minutes into v_week from public.work_settings where user_id = new.user_id;
  v_week := coalesce(v_week, '{0,480,480,480,480,480,0}'::integer[]);
  new.expected_minutes := v_week[extract(dow from new.work_on)::integer + 1];
  return new;
end;
$$;

drop trigger if exists work_days_expected on public.work_days;
create trigger work_days_expected
  before insert on public.work_days
  for each row execute function public.fill_work_day_expected();

-- Salva a jornada e refaz os dias a partir de p_from.
create or replace function public.save_work_schedule(
  p_weekday_minutes integer[],
  p_break_minutes integer,
  p_tolerance_minutes integer,
  p_from date
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Faça login para continuar.';
  end if;

  insert into public.work_settings (user_id, weekday_minutes, break_minutes, tolerance_minutes)
  values (v_uid, p_weekday_minutes, p_break_minutes, p_tolerance_minutes)
  on conflict (user_id) do update
    set weekday_minutes = excluded.weekday_minutes,
        break_minutes = excluded.break_minutes,
        tolerance_minutes = excluded.tolerance_minutes,
        updated_at = now();

  update public.work_days
    set expected_minutes = p_weekday_minutes[extract(dow from work_on)::integer + 1]
    where user_id = v_uid and work_on >= p_from;
end;
$$;

alter table public.work_settings enable row level security;
alter table public.work_days enable row level security;
alter table public.work_photos enable row level security;

drop policy if exists work_settings_own on public.work_settings;
create policy work_settings_own on public.work_settings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists work_days_own on public.work_days;
create policy work_days_own on public.work_days
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists work_photos_own on public.work_photos;
create policy work_photos_own on public.work_photos
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.work_settings, public.work_days, public.work_photos from anon;
grant select, insert, update, delete on public.work_settings, public.work_days, public.work_photos to authenticated;
revoke all on function public.save_work_schedule(integer[], integer, integer, date) from public, anon;
grant execute on function public.save_work_schedule(integer[], integer, integer, date) to authenticated;

-- Pasta privada das fotos. Cada pessoa só enxerga a subpasta com o próprio ID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ponto', 'ponto', false, 5242880, '{image/jpeg}')
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ponto_select_own on storage.objects;
create policy ponto_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'ponto' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists ponto_insert_own on storage.objects;
create policy ponto_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ponto' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists ponto_delete_own on storage.objects;
create policy ponto_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'ponto' and (storage.foldername(name))[1] = auth.uid()::text);
