-- Reset de DEV -- passo 6: devolve ao DEV a configuracao de assinatura que ele
-- tinha antes do reset (guardada no passo 1) e garante que NADA de assinatura
-- de PRODUCAO fica no DEV.
--   - com configuracao anterior no DEV: ela volta (provedor, modo teste, token
--     criptografado, chave do webhook);
--   - sem configuracao anterior: zera (sem provedor, sem credenciais), para o
--     DEV nunca mandar contrato de verdade para assinar.
-- Cada envio antigo (contract_signatures) de PROD tambem e apagado: ids de
-- envelope de PROD nao valem no ambiente de teste.
DO $$
BEGIN
  IF to_regclass('public.signature_settings') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM reset_dev_assinatura) THEN
      UPDATE public.signature_settings s
         SET provider = r.provider, sandbox = r.sandbox,
             webhook_key = r.webhook_key, credentials_encrypted = r.credentials_encrypted
        FROM reset_dev_assinatura r WHERE s.id = 1;
    ELSE
      UPDATE public.signature_settings
         SET provider = NULL, sandbox = true, credentials_encrypted = NULL
       WHERE id = 1;
    END IF;
  END IF;
  IF to_regclass('public.contract_signatures') IS NOT NULL THEN
    TRUNCATE public.contract_signatures;
  END IF;
END $$;
