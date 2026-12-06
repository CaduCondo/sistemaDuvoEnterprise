-- Consulta de crédito ANTES de salvar o inquilino (issue #154, pedido do
-- Cadu em 06/dez/2026: "no novo inquilino é essencial").
--
-- No formulário de Novo Inquilino ainda não existe o registro em `tenants`,
-- então a consulta fica guardada só com o documento (tenant_id vazio).
-- Quando o inquilino com esse mesmo CPF/CNPJ é aberto depois de salvo, a
-- rota /api/tenants/[id]/credit-check "adota" essas consultas (preenche o
-- tenant_id) e o botão "Resultado da Consulta de Crédito" já aparece.
--
-- Só afrouxa uma regra e cria um índice; pode rodar duas vezes.

ALTER TABLE public.credit_checks ALTER COLUMN tenant_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS credit_checks_document_idx
  ON public.credit_checks (document_type, document, created_at DESC);
