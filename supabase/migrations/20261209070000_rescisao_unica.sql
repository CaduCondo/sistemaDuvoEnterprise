-- Issue #175 (09/dez/2026): rescisão em um recebimento só.
-- O Recebimento de Rescisão passa a ter também o aluguel e a vaga proporcionais
-- e a multa rescisória -- as três partes que ENTRAM na base das taxas Adm/Ger.
-- Ficam em colunas próprias para o Financeiro nunca precisar ler o texto das
-- linhas. Rescisões antigas (2 recebimentos) ficam com as colunas vazias.
-- Seguro para rodar mais de uma vez.
alter table public.payments add column if not exists termination_proportional_rent numeric(12,2);
alter table public.payments add column if not exists termination_proportional_garage numeric(12,2);
alter table public.payments add column if not exists termination_penalty numeric(12,2);

comment on column public.payments.termination_proportional_rent is 'Rescisão única (#175): aluguel proporcional (negativo = crédito do mês já pago). Entra nas taxas.';
comment on column public.payments.termination_proportional_garage is 'Rescisão única (#175): vaga de garagem proporcional. Entra nas taxas.';
comment on column public.payments.termination_penalty is 'Rescisão única (#175): multa rescisória. Entra nas taxas.';
