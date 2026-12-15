# language: pt
@locacoes
Funcionalidade: Assinatura digital do contrato de locação (issue #180)
  Como administrador da imobiliária
  Quero mandar o contrato da locação para uma plataforma de assinatura digital
  Para que locador e inquilinos assinem sem papel e o contrato assinado volte para os anexos

  # Foco na Clicksign (15/dez/2026, o Cadu criou a conta). DocuSign e Autentique
  # continuam prontos no código, só não aparecem na tela. O envio pode ser por
  # e-mail ou WhatsApp (WhatsApp exige plano Plus ou acima na Clicksign). Os testes NUNCA mudam essa escolha
  # (ela é do Cadu, mesmo no DEV): usam o provedor SIMULADO direto no envio
  # que o próprio teste cria, e o aviso automático (webhook) do simulado.

  @sistemaCompleto
  Cenário: A aba Assinatura mostra a Clicksign sem revelar nenhum token
    Dado que fiz login como "admin"
    E estou na página "/settings"
    Quando abro a aba "Assinatura" das Configurações
    Então devo ver o cartão da "Clicksign"
    E a configuração de assinatura vinda do servidor não traz nenhum token

  @sistemaCompleto
  Cenário: Só administrador vê e muda a configuração de assinatura
    Dado que estou autenticado como "financial" pelo servidor
    Quando eu pedir a configuração de assinatura
    Então a assinatura deve responder 403

  @sistemaCompleto
  Cenário: Aviso automático sem a chave secreta é recusado
    Quando o provedor "simulado" avisar sem a chave secreta
    Então a assinatura deve responder 401

  @sistemaCompleto
  Cenário: Locação sem contrato nos anexos não pode ser enviada
    Dado que estou autenticado como admin pelo servidor
    E existe uma locação de teste sem contrato nos anexos
    Quando eu pedir a situação da assinatura da locação de teste
    Então a assinatura deve responder 200
    E a resposta deve dizer que a locação não tem contrato

  @sistemaCompleto
  Cenário: Quando todos assinam, a situação vira "Assinado" e o PDF assinado entra nos anexos uma vez só
    Dado que estou autenticado como admin pelo servidor
    E existe uma locação de teste com um envio simulado para assinatura
    Quando o provedor simulado avisar que todos assinaram
    Então a assinatura deve responder 200
    E o envio deve estar com a situação "assinado"
    E a locação deve ter 1 anexo "Contrato assinado"
    Quando o provedor simulado avisar que todos assinaram
    Então a locação deve ter 1 anexo "Contrato assinado"
    E a situação da assinatura na tela da API deve trazer o link do contrato assinado
