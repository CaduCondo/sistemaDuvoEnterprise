-- #143: trilha de auditoria mais legivel. (1) criacao/exclusao ganham resumo ("Imovel criado(a)"),
-- antes ficava "-"; (2) alteracao so de `pix_code` (a tela gera ao abrir o recebimento) deixa de
-- virar uma linha de "Edicao". Substitui a funcao da migration 20261126120000; os gatilhos nao mudam.

-- Depois de gravar: registra em audit_logs. Nunca derruba a gravacao principal.
CREATE OR REPLACE FUNCTION public.trg_autoria_depois()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  u uuid := public.usuario_da_requisicao();
  entidade text;
  ignorar text[] := ARRAY['updated_at','updated_by','created_at','created_by','pix_code'];  -- pix_code: a tela gera sozinha ao abrir o recebimento (#143)
  pesadas text[] := ARRAY['attachments','photos','images','breakdown','partial_payments','values_before_agreement'];
  antigo jsonb := '{}'::jsonb;
  novo jsonb := '{}'::jsonb;
  chave text;
  mudadas text[] := ARRAY[]::text[];
  linha_antiga jsonb;
  linha_nova jsonb;
  acao text;
  id_registro uuid;
  u_log uuid;
  rotulo text;
BEGIN
  entidade := CASE TG_TABLE_NAME
    WHEN 'properties' THEN 'property'
    WHEN 'tenants'    THEN 'tenant'
    WHEN 'rentals'    THEN 'rental'
    WHEN 'payments'   THEN 'payment'
    ELSE TG_TABLE_NAME END;
  rotulo := CASE TG_TABLE_NAME
    WHEN 'properties' THEN 'Imóvel'
    WHEN 'tenants'    THEN 'Inquilino'
    WHEN 'rentals'    THEN 'Locação'
    WHEN 'payments'   THEN 'Recebimento'
    ELSE TG_TABLE_NAME END;

  BEGIN
    -- audit_logs.user_id e chave para system_users: id que nao existe ali entra como NULL (o registro nao se perde).
    u_log := CASE WHEN u IS NOT NULL AND EXISTS (SELECT 1 FROM public.system_users WHERE id = u) THEN u ELSE NULL END;
    IF TG_OP = 'INSERT' THEN
      acao := 'create'; id_registro := NEW.id;
    ELSIF TG_OP = 'DELETE' THEN
      acao := 'delete'; id_registro := OLD.id;
      -- Exclusao: guarda o registro (sem campos pesados). Inquilino: so o id (dados pessoais).
      IF TG_TABLE_NAME <> 'tenants' THEN
        antigo := to_jsonb(OLD) - pesadas - ignorar;
      END IF;
    ELSE
      acao := 'update'; id_registro := NEW.id;
      linha_antiga := to_jsonb(OLD); linha_nova := to_jsonb(NEW);
      FOR chave IN SELECT jsonb_object_keys(linha_nova) LOOP
        IF chave = ANY(ignorar) THEN CONTINUE; END IF;
        IF linha_antiga->chave IS DISTINCT FROM linha_nova->chave THEN
          mudadas := mudadas || chave;
          -- Inquilino: so o NOME das colunas (dados pessoais ficam fora do log, que e legivel pela tela).
          IF TG_TABLE_NAME <> 'tenants' AND NOT (chave = ANY(pesadas)) THEN
            antigo := antigo || jsonb_build_object(chave, linha_antiga->chave);
            novo   := novo   || jsonb_build_object(chave, linha_nova->chave);
          END IF;
        END IF;
      END LOOP;
      -- Mudou so campo de controle (ex.: updated_at)? Nao polui o log.
      IF array_length(mudadas, 1) IS NULL THEN RETURN NEW; END IF;
    END IF;

    INSERT INTO public.audit_logs (user_id, action_type, entity_type, entity_id, old_values, new_values, changes_summary, metadata)
    VALUES (
      u_log, acao, entidade, id_registro,
      NULLIF(antigo, '{}'::jsonb), NULLIF(novo, '{}'::jsonb),
      CASE
        WHEN acao = 'create' THEN rotulo || ' criado(a)'
        WHEN acao = 'delete' THEN rotulo || ' excluído(a)'
        WHEN array_length(mudadas, 1) IS NULL THEN NULL
        ELSE 'Campos alterados: ' || array_to_string(mudadas, ', ')
      END,
      jsonb_build_object('origem', 'banco', 'tabela', TG_TABLE_NAME, 'sem_usuario_identificado', u_log IS NULL, 'usuario_informado', u, 'campos', to_jsonb(mudadas))
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'trilha de autoria falhou em %: %', TG_TABLE_NAME, SQLERRM;
  END;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

