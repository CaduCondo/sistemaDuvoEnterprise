-- Histórico anual de pagamento das Taxas Adm e Ger (issue #156, pedido do
-- Cadu em 06/dez/2026).
--
-- Guarda, mês a mês, quanto de cada taxa foi DE FATO pago/retirado. O valor
-- que o sistema calcula hoje NÃO fica aqui: ele é recalculado na hora a partir
-- dos recebimentos (src/lib/historicoTaxas.ts), porque muda com pagamentos
-- atrasados e correções.
--
-- Nada existente é alterado. Segurança: RLS ligado e NENHUMA política -- a
-- chave pública (a da tela) não lê nem grava nada aqui. Só a rota de servidor
-- /api/fee-history, que confere a sessão e o perfil (admin/corretor), acessa.
--
-- Pode rodar duas vezes sem estragar (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS public.fee_payment_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_type    text NOT NULL CHECK (fee_type IN ('admin', 'management')),
  year        integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  month       integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  amount      numeric(12,2) NOT NULL CHECK (amount >= 0),
  updated_by  uuid REFERENCES public.system_users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fee_type, year, month)
);

ALTER TABLE public.fee_payment_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fee_payment_history FROM anon, authenticated;
