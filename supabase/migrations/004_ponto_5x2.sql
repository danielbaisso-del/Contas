-- Aba Ponto na escala 5x2: jornada de 8h24 em qualquer dia, marcação simples
-- ("Trabalhei" ou "Folga") e correção do valor a receber no mês.
-- Execute este arquivo inteiro no SQL Editor do Supabase, depois do 003_ponto.sql.
-- Pode ser executado de novo: a conversão dos dados antigos só acontece na primeira vez.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_days' and column_name = 'worked'
  ) then
    -- Verdadeiro quando a pessoa marcou "Trabalhei", com ou sem horários.
    alter table public.work_days add column worked boolean not null default false;

    -- Antes, sábado e domingo eram folga fixa e o dia tinha 8 horas.
    update public.work_settings
      set weekday_minutes = '{504,504,504,504,504,504,504}', break_minutes = 60, updated_at = now();
    update public.work_days set expected_minutes = 504;
  end if;
end;
$$;

alter table public.work_settings
  alter column weekday_minutes set default '{504,504,504,504,504,504,504}';

create or replace function public.fill_work_day_expected()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_week integer[];
begin
  select weekday_minutes into v_week from public.work_settings where user_id = new.user_id;
  new.expected_minutes := coalesce(v_week[extract(dow from new.work_on)::integer + 1], 504);
  return new;
end;
$$;

-- Correção feita à mão no valor a receber do mês. Guarda só a diferença em relação
-- ao valor calculado: assim, as próximas semanas continuam somando.
create table if not exists public.work_month_adjustments (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents between -100000000 and 100000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

alter table public.work_month_adjustments enable row level security;

drop policy if exists work_month_adjustments_own on public.work_month_adjustments;
create policy work_month_adjustments_own on public.work_month_adjustments
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.work_month_adjustments from anon;
grant select, insert, update, delete on public.work_month_adjustments to authenticated;

-- Faz a API do Supabase enxergar a coluna e a tabela novas na hora.
notify pgrst, 'reload schema';
