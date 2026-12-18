# Assinatura digital do contrato — como funciona por dentro (issue #180)

Passo a passo de uso: `docs/REGRAS_DE_NEGOCIO.md` (Locações → "Assinatura
digital do contrato" e Configurações → aba "Assinatura").

## Foco atual (15/dez/2026)

A tela mostra só a **Clicksign** (`PROVEDORES_NA_TELA` em `tipos.ts`). DocuSign
e Autentique seguem no código e nos testes; para exibi-los é só incluí-los
nessa lista. Envio por **e-mail** ou **WhatsApp** por pessoa (`canal`): no
WhatsApp vai `signature_request: whatsapp`, `phone_number` e autenticação
`provide_evidence/whatsapp`. Planos (consulta de 15/dez/2026): API desde o
Start; WhatsApp só no Plus/Automação; teste grátis de 14 dias com 5 documentos.

## Peças

| Onde | O quê |
|---|---|
| `src/lib/assinatura/tipos.ts` | Interface única `ProvedorAssinatura` (testar, enviar, consultar, baixar assinado, cancelar) e as situações em português |
| `src/lib/assinatura/clicksign.ts` | Clicksign API v3 (envelopes, JSON:API). Sandbox `sandbox.clicksign.com`, produção `app.clicksign.com`. Cabeçalho `Authorization: <token>` |
| `src/lib/assinatura/docusign.ts` | DocuSign eSignature v2.1, OAuth JWT Grant (RS256). Demo `account-d.docusign.com`, produção `account.docusign.com` |
| `src/lib/assinatura/autentique.ts` | Autentique GraphQL v2 (`api.autentique.com.br/v2/graphql`), upload multipart, `sandbox: true` na criação |
| `src/lib/assinatura/simulado.ts` | Provedor de mentira para testes; recusado em produção |
| `src/lib/assinatura/cripto.ts` | AES-256-GCM das credenciais |
| `src/lib/assinatura/webhook.ts` | Conferência do HMAC de cada provedor e leitura dos ids do aviso |
| `src/lib/assinatura/servidor.ts` | Regras do servidor (config, envio, atualização, PDF assinado nos anexos, aviso) |
| `src/pages/api/assinatura/*` | `configuracao` (GET/PUT, admin), `testar` (POST, admin), `webhook/[provedor]` (aviso) |
| `src/pages/api/rentals/[id]/assinatura.ts` | Situação, enviar, atualizar, cancelar de uma locação |
| `supabase/migrations/20261210120000_assinatura_digital.sql` | `signature_settings` (1 linha) e `contract_signatures` (cada envio), RLS ligado sem política |

## Clicksign: o passo do aviso

Criar e ativar o envelope (`PATCH status=running`) **não avisa ninguém**. Depois
é preciso `POST /envelopes/{id}/notifications` (passo 7 do tutorial deles). A
resposta traz `summary` com `notified` por signatário; guardamos em
`contract_signatures.provider_data.notificacao` e, se falhar, em `error_message`.
A ação `notificar` da rota `/api/rentals/[id]/assinatura` refaz só esse passo.
A API não devolve link de assinatura por pessoa. Não está documentado se o
sandbox entrega e-mail/WhatsApp.

### Contrato atualizado (18/dez/2026)
A Clicksign não tem URL permanente (`links.files.signed|original` vale 5 min), então
o sistema guarda só envelope/documento e gera o link na hora: `POST
/api/rentals/[id]/assinatura {acao:"link"}` -> `provedor.linkAtual()` (assinado se
existe, senão original). A tela abre numa nova aba (`abrirContrato`).

### Canais e testemunhas (16/dez/2026)
Clicksign: `communicate_events.signature_request` aceita UM valor. Usamos `email`
para o link e `document_signed: whatsapp` quando há celular (se a Clicksign
recusar, repete o signatário só com e-mail e avisa). Testemunhas (até 2) entram
no contrato (`DadosContrato.testemunhas`): `regravarContratoComTestemunhas`
(navegador) refaz o PDF e troca o anexo `contract` antes do envio.
A janela de envio é `EnviarAssinaturaDialog` (locação e tela do contrato).

### Texto do e-mail
`src/lib/assinatura/mensagem.ts` monta a mensagem (texto simples, assinatura do
locador com celular do cadastro). Vai em `message` do `POST .../notifications`
(só e-mail; WhatsApp/SMS ignoram) e em `default_message` do envelope.
`email_customization` (assunto, botão, alinhamento) e `url_customization`
exigem liberação da conta e NÃO são usados. Logo/cores: só no painel.

## Segurança

- **Credenciais**: digitadas na aba (decisão do Cadu, 10/dez/2026), gravadas em
  `signature_settings.credentials_encrypted` com AES-256-GCM. A chave vem de
  `SIGNATURE_ENCRYPTION_KEY` (Vercel); sem ela, é derivada de
  `AUTH_SESSION_SECRET`. Se a chave mudar, a aba avisa e é só digitar de novo.
  A rota de configuração só devolve "preenchido sim/não".
- **Aviso automático (webhook)**: sem login; protegido pela chave secreta da URL
  (`signature_settings.webhook_key`) e, se configurado, pelo HMAC do provedor
  (Clicksign `Content-Hmac: sha256=<hex>`, Autentique `X-Autentique-Signature`
  hex, DocuSign `X-DocuSign-Signature-N` base64). O corpo só identifica o
  envelope; a situação é sempre reconsultada no provedor.
- **PDF de origem**: só é lido do nosso bucket `uploads` (nunca de URL qualquer).
- **PDF assinado**: entra nos anexos uma vez só (reserva em
  `contract_signatures.signed_attachment_id` antes de baixar).

## Ir para produção (pendente)

1. Aplicar a migration no banco de PROD antes do código chegar na `main`.
2. (Opcional, recomendado) cadastrar `SIGNATURE_ENCRYPTION_KEY` na Vercel
   (Production e Preview, valores diferentes) **antes** de digitar os tokens.
3. Escolher o provedor, desligar o modo teste e trocar o token de sandbox pelo
   de produção (DocuSign exige o "Go-Live" do app antes).
