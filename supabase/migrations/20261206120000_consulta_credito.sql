-- Consulta de crédito do inquilino (issue #154, pedido do Cadu em 06/dez/2026).
--
-- Duas tabelas novas, nada existente é alterado:
--
--   credit_check_authorized_users  quem pode consultar. O Cadu definiu que só
--                                  Carlos D'Uvo, Debora D'Uvo e o próprio Cadu
--                                  (Carlos Eduardo) podem -- não é por perfil
--                                  (o Carlos é "corretor" no sistema), é por
--                                  pessoa. Para liberar outra pessoa no futuro
--                                  basta inserir o id dela aqui.
--
--   credit_checks                  cada consulta feita: quem, quando, qual
--                                  documento, a confirmação de que o
--                                  inquilino autorizou (LGPD) e o resultado.
--                                  A consulta é PAGA; guardar o resultado
--                                  evita pagar de novo só para rever.
--
-- Segurança: RLS ligado e NENHUMA política. Ou seja, a chave pública (a da
-- tela) não lê nem grava nada aqui. Só a rota de servidor
-- /api/tenants/[id]/credit-check, que usa a chave secreta e confere quem
-- está pedindo, acessa essas tabelas.
--
-- Pode rodar duas vezes sem estragar (IF NOT EXISTS / ON CONFLICT).

CREATE TABLE IF NOT EXISTS public.credit_check_authorized_users (
  user_id    uuid PRIMARY KEY REFERENCES public.system_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.credit_check_authorized_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_check_authorized_users FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.credit_checks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  document_type     text NOT NULL CHECK (document_type IN ('cpf', 'cnpj')),
  document          text NOT NULL,
  provider          text NOT NULL,
  -- Só existe consulta com autorização do inquilino (LGPD): o banco recusa false.
  consent_confirmed boolean NOT NULL CHECK (consent_confirmed),
  requested_by      uuid REFERENCES public.system_users(id) ON DELETE SET NULL,
  requested_by_name text,
  score             integer,
  has_restrictions  boolean,
  summary           jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_response      jsonb,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS credit_checks_tenant_created_idx
  ON public.credit_checks (tenant_id, created_at DESC);

ALTER TABLE public.credit_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_checks FROM anon, authenticated;

-- As 3 pessoas que o Cadu liberou (pelo nome de usuário, não pelo id, para
-- funcionar igual no DEV e em PROD).
INSERT INTO public.credit_check_authorized_users (user_id)
SELECT id FROM public.system_users
 WHERE lower(username) IN ('cadu.pires', 'carlos.duvo', 'debora.duvo')
ON CONFLICT (user_id) DO NOTHING;
