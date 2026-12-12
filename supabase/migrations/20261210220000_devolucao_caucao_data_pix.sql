-- Issue #185 (10/dez/2026): data e PIX do pagamento da DEVOLUÇÃO da caução.
-- Ficam na locação (um valor por locação), ao lado de returned_deposit_amount.
-- Colunas novas e vazias: não alteram nenhum dado existente. Pode rodar 2x.
ALTER TABLE public.rentals
  ADD COLUMN IF NOT EXISTS returned_deposit_payment_date date,
  ADD COLUMN IF NOT EXISTS returned_deposit_pix_code text;

COMMENT ON COLUMN public.rentals.returned_deposit_payment_date IS 'Data em que a caução foi devolvida ao inquilino (#185)';
COMMENT ON COLUMN public.rentals.returned_deposit_pix_code IS 'Código/comprovante do PIX da devolução da caução (#185)';
