-- Aba Ponto: a folga que a pessoa trabalhou e vai receber.
-- Cada dia marcado soma R$ 120,00. A semana com uma folga só não soma mais sozinha.
-- Execute este arquivo inteiro no SQL Editor do Supabase, depois do 004_ponto_5x2.sql.
-- Pode ser executado de novo sem apagar nada.

alter table public.work_days
  add column if not exists paid_off boolean not null default false;

notify pgrst, 'reload schema';
