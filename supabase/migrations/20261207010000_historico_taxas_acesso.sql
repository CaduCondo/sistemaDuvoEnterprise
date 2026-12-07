-- Histórico das Taxas Adm/Ger (issue #156): quem pode ver e editar.
--
-- Pedido do Cadu (07/dez/2026): só a Débora e o próprio Cadu. Não é por
-- perfil (há outros administradores), é por pessoa -- mesmo desenho da
-- consulta de crédito (credit_check_authorized_users). Para liberar outra
-- pessoa no futuro basta inserir o id dela aqui.
--
-- RLS ligado e NENHUMA política: só a rota /api/fee-history (chave secreta)
-- lê esta tabela. Pode rodar duas vezes sem estragar.

CREATE TABLE IF NOT EXISTS public.fee_history_authorized_users (
  user_id    uuid PRIMARY KEY REFERENCES public.system_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.fee_history_authorized_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fee_history_authorized_users FROM anon, authenticated;

-- Pelo nome de usuário (não pelo id), para funcionar igual no DEV e em PROD.
INSERT INTO public.fee_history_authorized_users (user_id)
SELECT id FROM public.system_users
 WHERE lower(username) IN ('cadu.pires', 'debora.duvo')
ON CONFLICT (user_id) DO NOTHING;
