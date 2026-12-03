-- #143: a trilha de auditoria passa a ter UM registro por acao e texto legivel.
--  (1) a tela deixa de gravar log proprio de imovel/inquilino/locacao/recebimento (o gatilho ja grava,
--      com o usuario): so o gatilho escreve esses logs;
--  (2) o resumo do gatilho traz o contexto (Local, Complemento, Inquilino, mes do recebimento) e nomes de
--      campo em portugues, no lugar de "Campos alterados: rent_due_day";
--  (3) `total_installments` (contador que o sistema recalcula sozinho quando entram/saem parcelas) deixa de
--      gerar uma linha de "edicao" por recebimento.
-- Substitui a funcao da migration 20261129120000; os gatilhos nao mudam.

-- Contexto legivel do registro (Local - Complemento - Inquilino ...). Nunca derruba nada: sem dado, devolve NULL.
CREATE OR REPLACE FUNCTION public.trilha_contexto(tabela text, reg jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  loc text;
  compl text;
  inq text;
  pid uuid;
  tid uuid;
BEGIN
  BEGIN
    IF tabela = 'properties' THEN
      SELECT name INTO loc FROM public.locations WHERE id = NULLIF(reg->>'location_id', '')::uuid;
      RETURN 'Local: ' || COALESCE(loc, '-') || ' - Complemento: ' || COALESCE(reg->>'complement', '-');
    ELSIF tabela = 'tenants' THEN
      RETURN 'Inquilino: ' || COALESCE(reg->>'name', '-');
    ELSIF tabela = 'rentals' OR tabela = 'payments' THEN
      IF tabela = 'rentals' THEN
        pid := NULLIF(reg->>'property_id', '')::uuid;
        tid := NULLIF(reg->>'tenant_id', '')::uuid;
      ELSE
        SELECT property_id, tenant_id INTO pid, tid FROM public.rentals WHERE id = NULLIF(reg->>'rental_id', '')::uuid;
      END IF;
      SELECT p.complement, l.name INTO compl, loc
        FROM public.properties p LEFT JOIN public.locations l ON l.id = p.location_id WHERE p.id = pid;
      SELECT name INTO inq FROM public.tenants WHERE id = tid;
      IF compl IS NULL AND loc IS NULL AND inq IS NULL THEN RETURN NULL; END IF;
      RETURN 'Local: ' || COALESCE(loc, '-') || ' - Complemento: ' || COALESCE(compl, '-') || ' - Inquilino: ' || COALESCE(inq, '-')
        || CASE WHEN tabela = 'payments' THEN ' - Recebimento de ' || COALESCE(reg->>'reference_month', '?') || '/' || COALESCE(reg->>'reference_year', '?') ELSE '' END;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_autoria_depois()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  u uuid := public.usuario_da_requisicao();
  entidade text;
  -- Campos de controle e contadores que o sistema mexe sozinho: nao sao acao de ninguem.
  ignorar text[] := ARRAY['updated_at','updated_by','created_at','created_by','pix_code','total_installments'];
  pesadas text[] := ARRAY['attachments','photos','images','breakdown','partial_payments','values_before_agreement'];
  nomes jsonb := '{
    "rent_due_day":"Dia de vencimento","due_date":"Vencimento","expected_amount":"Valor esperado","breakdown":"Formação de valores",
    "rent_value":"Valor do aluguel","status":"Situação","paid_amount":"Valor pago","payment_date":"Data do pagamento",
    "start_date":"Início do contrato","end_date":"Fim do contrato","has_garage":"Garagem","garage_value":"Valor da garagem",
    "installment":"Número da parcela","late_fee":"Multa","interest":"Juros","partial_payments":"Pagamentos parciais",
    "payment_method":"Forma de pagamento","attachments":"Anexos","complement":"Complemento","location_id":"Local","value":"Valor",
    "name":"Nome","phone":"Telefone","email":"E-mail","tenant_id":"Inquilino","property_id":"Imóvel","security_deposit":"Caução"
  }'::jsonb;
  antigo jsonb := '{}'::jsonb;
  novo jsonb := '{}'::jsonb;
  chave text;
  mudadas text[] := ARRAY[]::text[];
  legiveis text[] := ARRAY[]::text[];
  linha_antiga jsonb;
  linha_nova jsonb;
  acao text;
  id_registro uuid;
  u_log uuid;
  rotulo text;
  contexto text;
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
    u_log := CASE WHEN u IS NOT NULL AND EXISTS (SELECT 1 FROM public.system_users WHERE id = u) THEN u ELSE NULL END;
    IF TG_OP = 'INSERT' THEN
      acao := 'create'; id_registro := NEW.id;
      contexto := public.trilha_contexto(TG_TABLE_NAME, to_jsonb(NEW));
    ELSIF TG_OP = 'DELETE' THEN
      acao := 'delete'; id_registro := OLD.id;
      contexto := public.trilha_contexto(TG_TABLE_NAME, to_jsonb(OLD));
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
          legiveis := legiveis || COALESCE(nomes->>chave, chave);
          -- Inquilino: so o NOME das colunas (dados pessoais ficam fora do log, que e legivel pela tela).
          IF TG_TABLE_NAME <> 'tenants' AND NOT (chave = ANY(pesadas)) THEN
            antigo := antigo || jsonb_build_object(chave, linha_antiga->chave);
            novo   := novo   || jsonb_build_object(chave, linha_nova->chave);
          END IF;
        END IF;
      END LOOP;
      -- Mudou so campo de controle (ex.: updated_at)? Nao polui o log.
      IF array_length(mudadas, 1) IS NULL THEN RETURN NEW; END IF;
      contexto := public.trilha_contexto(TG_TABLE_NAME, linha_nova);
    END IF;

    INSERT INTO public.audit_logs (user_id, action_type, entity_type, entity_id, old_values, new_values, changes_summary, metadata)
    VALUES (
      u_log, acao, entidade, id_registro,
      NULLIF(antigo, '{}'::jsonb), NULLIF(novo, '{}'::jsonb),
      CASE
        WHEN acao = 'create' THEN rotulo || ' criado(a)' || COALESCE(' - ' || contexto, '')
        WHEN acao = 'delete' THEN rotulo || ' excluído(a)' || COALESCE(' - ' || contexto, '')
        ELSE rotulo || ' alterado(a)' || COALESCE(' - ' || contexto, '') || ' - Campos alterados: ' || array_to_string(legiveis, ', ')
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
