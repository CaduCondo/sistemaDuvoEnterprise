-- Assinatura digital do contrato de locação (issue #180, pedido do Cadu em 10/dez/2026).
--
-- Duas tabelas novas, nada existente é alterado:
--
--   signature_settings   UMA linha só (id = 1): qual provedor está escolhido
--                        (clicksign / docusign / autentique / simulado), se está
--                        em modo teste (sandbox), a chave secreta do endereço do
--                        aviso automático (webhook) e as credenciais de TODOS os
--                        provedores num pacote CRIPTOGRAFADO (AES-256-GCM; a
--                        chave fica na Vercel, não no banco).
--
--   contract_signatures  cada envio de contrato para assinatura: locação,
--                        provedor, ids no provedor, situação, quem assina, quem
--                        enviou e o anexo assinado quando todos assinarem.
--
-- Segurança: RLS ligado e NENHUMA política. A chave pública (a da tela) não lê
-- nem grava nada aqui; só as rotas de servidor (/api/assinatura/*,
-- /api/rentals/[id]/assinatura), que conferem quem está pedindo.
--
-- Pode rodar duas vezes sem estragar (IF NOT EXISTS / ON CONFLICT).

CREATE TABLE IF NOT EXISTS public.signature_settings (
  id                    integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider              text CHECK (provider IN ('clicksign', 'docusign', 'autentique', 'simulado')),
  sandbox               boolean NOT NULL DEFAULT true,
  webhook_key           text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  credentials_encrypted text,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  updated_by            uuid REFERENCES public.system_users(id) ON DELETE SET NULL
);

ALTER TABLE public.signature_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signature_settings FROM anon, authenticated;

INSERT INTO public.signature_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.contract_signatures (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_id            uuid NOT NULL REFERENCES public.rentals(id) ON DELETE CASCADE,
  provider             text NOT NULL CHECK (provider IN ('clicksign', 'docusign', 'autentique', 'simulado')),
  sandbox              boolean NOT NULL,
  envelope_id          text,
  document_id          text,
  status               text NOT NULL CHECK (status IN ('enviado', 'parcial', 'assinado', 'recusado', 'cancelado', 'erro')),
  signers              jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_attachment_id text,
  signed_attachment_id text,
  provider_data        jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message        text,
  sent_by              uuid REFERENCES public.system_users(id) ON DELETE SET NULL,
  sent_by_name         text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contract_signatures_rental_idx ON public.contract_signatures (rental_id, created_at DESC);
CREATE INDEX IF NOT EXISTS contract_signatures_envelope_idx ON public.contract_signatures (provider, envelope_id);
CREATE INDEX IF NOT EXISTS contract_signatures_document_idx ON public.contract_signatures (provider, document_id);

ALTER TABLE public.contract_signatures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contract_signatures FROM anon, authenticated;
