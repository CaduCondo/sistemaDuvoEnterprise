# language: pt
@inquilinos
Funcionalidade: Consulta de crédito do inquilino (issue #154)
  Como Carlos, Debora ou Cadu
  Quero consultar dívidas, protestos e score de um candidato a inquilino (CPF ou CNPJ)
  Para decidir se alugo para ele

  # Regras combinadas com o Cadu em 06/dez/2026:
  # - só as pessoas liberadas consultam (não é por perfil);
  # - aparece no cadastro do inquilino E no Novo Inquilino (antes de salvar);
  # - o botão fica desabilitado até marcar "Inquilino autoriza consulta de crédito";
  # - pede confirmação antes de consultar (é pago);
  # - o resultado não aparece solto na tela: o botão vira "Resultado da Consulta de Crédito";
  # - o mesmo documento não é consultado (cobrado) duas vezes em 24 horas.
  # Nos testes o fornecedor é SEMPRE o simulado (CREDIT_CHECK_PROVIDER=simulado):
  # documento terminado em dígito ímpar = com restrições; par = nada consta.
  # Cada cenário sorteia um CPF/CNPJ novo, para a regra das 24h não misturar
  # um cenário com outro (nem com a rodada anterior).

  @sistemaCompleto
  Cenário: Consultar o crédito pela tela, com autorização e confirmação
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E existe um inquilino de teste com um CPF com restrições
    E que fiz login como "admin"
    E estou na página "/tenants"
    Quando abro o cadastro do inquilino de teste
    Então o botão "Consultar Crédito" deve estar desabilitado
    Quando marco "Inquilino autoriza consulta de crédito"
    E clico em "Consultar Crédito" e confirmo a consulta
    Então devo ver o resultado da consulta com a situação "Com restrições"
    E ao fechar o resultado o cadastro mostra o botão "Resultado da Consulta de Crédito" no lugar de "Consultar Crédito"

  @sistemaCompleto
  Cenário: Consultar o crédito no Novo Inquilino, antes de salvar
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E que fiz login como "admin"
    E estou na página "/tenants"
    Quando abro o formulário de Novo Inquilino
    E digito um CPF sem restrições no Novo Inquilino
    Então o botão "Consultar Crédito" deve estar desabilitado
    Quando marco "Inquilino autoriza consulta de crédito"
    E clico em "Consultar Crédito" e confirmo a consulta
    Então devo ver o resultado da consulta com a situação "Nada consta"
    E ao fechar o resultado o cadastro mostra o botão "Resultado da Consulta de Crédito" no lugar de "Consultar Crédito"

  @sistemaCompleto
  Cenário: Consulta feita no Novo Inquilino aparece no cadastro depois de salvo
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E que estou autenticado como admin pelo servidor
    Quando eu pedir a consulta de crédito de um CPF com restrições ainda sem inquilino
    Então a consulta de crédito deve responder 201
    Dado existe um inquilino de teste com esse mesmo CPF
    Quando eu pedir o histórico de consultas de crédito do inquilino de teste
    Então a consulta de crédito deve responder 200
    E o histórico deve trazer 1 consulta "Com restrições"

  @sistemaCompleto
  Cenário: Consulta de CPF sem restrição pelo servidor
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E existe um inquilino de teste com um CPF sem restrições
    E que estou autenticado como admin pelo servidor
    Quando eu pedir a consulta de crédito do inquilino de teste com autorização
    Então a consulta de crédito deve responder 201
    E a consulta salva deve dizer "Nada consta" com score 850
    E a consulta deve ficar registrada no banco com a autorização do inquilino

  @sistemaCompleto
  Cenário: Consulta de CNPJ de empresa pelo servidor
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E existe um inquilino de teste com um CNPJ com restrições
    E que estou autenticado como admin pelo servidor
    Quando eu pedir a consulta de crédito do inquilino de teste com autorização
    Então a consulta de crédito deve responder 201
    E a consulta salva deve dizer "Com restrições" com score 310

  @sistemaCompleto
  Cenário: Sem a autorização do inquilino o servidor não consulta
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E existe um inquilino de teste com um CPF com restrições
    E que estou autenticado como admin pelo servidor
    Quando eu pedir a consulta de crédito do inquilino de teste sem autorização
    Então a consulta de crédito deve responder 400
    E nenhuma consulta de crédito deve ter sido salva para o inquilino de teste

  @sistemaCompleto
  Cenário: CPF inválido não chega ao fornecedor
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E existe um inquilino de teste com CPF "529.982.247-26"
    E que estou autenticado como admin pelo servidor
    Quando eu pedir a consulta de crédito do inquilino de teste com autorização
    Então a consulta de crédito deve responder 400
    E nenhuma consulta de crédito deve ter sido salva para o inquilino de teste

  @sistemaCompleto
  Cenário: Mesmo documento no mesmo dia não é cobrado de novo
    Dado que o usuário de teste "admin" está liberado para consultar crédito
    E existe um inquilino de teste com um CPF sem restrições
    E que estou autenticado como admin pelo servidor
    Quando eu pedir a consulta de crédito do inquilino de teste com autorização
    E eu pedir a consulta de crédito do inquilino de teste com autorização
    Então a consulta de crédito deve responder 409
    E deve existir só 1 consulta de crédito salva para o inquilino de teste

  @sistemaCompleto
  Cenário: Usuário não liberado não consulta nem vê o histórico
    Dado existe um inquilino de teste com um CPF com restrições
    E que estou autenticado como "broker" pelo servidor
    Quando eu pedir a consulta de crédito do inquilino de teste com autorização
    Então a consulta de crédito deve responder 403
    Quando eu pedir o histórico de consultas de crédito do inquilino de teste
    Então a consulta de crédito deve responder 403
    Quando eu pedir a consulta de crédito de um CPF com restrições ainda sem inquilino
    Então a consulta de crédito deve responder 403
