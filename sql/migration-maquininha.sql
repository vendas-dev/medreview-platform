-- MAQUININHA: marca as vendas pagas na maquininha do evento (o painel de eventos separa Hotmart × maquininha).
-- Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema). NÃO altera nenhuma venda sozinho.
-- true = maquininha · false = Hotmart · null = "não marcado": o painel decide pelo formato do HP
--   (HP + 5 ou 6 caracteres = maquininha; HP + 10 dígitos = Hotmart).
alter table public.telao_events add column if not exists maquininha boolean;
comment on column public.telao_events.maquininha is 'true = pago na maquininha do evento · false = Hotmart · null = decidir pelo formato do transaction_id';

-- (OPCIONAL) Marcar o histórico em massa. Rode só depois do ALTER acima. Confira antes com o SELECT.
-- select count(*) filter (where transaction_id ~* '^HP[0-9A-Z]{5,6}$') as maquininha, count(*) filter (where transaction_id ~ '^HP[0-9]{10}$') as hotmart from public.telao_events where event_type in ('sale','refund') and maquininha is null;
-- update public.telao_events set maquininha = true  where maquininha is null and transaction_id ~* '^HP[0-9A-Z]{5,6}$';
-- update public.telao_events set maquininha = false where maquininha is null and transaction_id is not null and transaction_id !~* '^HP[0-9A-Z]{5,6}$';
