-- #172: Taxas Adm e Ger em valor fechado mensal (a partir de jan/2027).
-- Só acrescenta colunas; com fee_mode = 'percentage' (padrão) nada muda.
-- Meses de referência a partir de fixed_fee_start usam os valores fechados;
-- meses anteriores continuam com a porcentagem (o passado não muda).
ALTER TABLE public.configs
  ADD COLUMN IF NOT EXISTS fee_mode text NOT NULL DEFAULT 'percentage',
  ADD COLUMN IF NOT EXISTS admin_fee_fixed_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS management_fee_fixed_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fixed_fee_start date NOT NULL DEFAULT '2027-01-01';

DO $$ BEGIN
  ALTER TABLE public.configs
    ADD CONSTRAINT configs_fee_mode_check CHECK (fee_mode IN ('percentage', 'fixed'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
