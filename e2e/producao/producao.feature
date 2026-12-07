# language: pt
@producao
Funcionalidade: Verificação de PRODUÇÃO depois de cada publicação
  Como responsável pelo sistema
  Quero saber, logo depois que uma versão nova vai ao ar, se o site de produção abriu de pé
  Para não descobrir pelo usuário que a publicação quebrou o sistema

  # REGRA (Cadu, 07/dez/2026 -- issue #157, ver também #96 e #15):
  # teste em produção NUNCA mexe em dado real. Esta fase 1 é SÓ LEITURA:
  # nenhum cenário daqui cria, altera ou apaga registro, e o job de produção
  # nem recebe a chave do banco -- mesmo que alguém escreva um passo errado,
  # ele não tem como escrever no banco.
  # A fase 2 (criar massa própria em produção e apagar no fim) está na #15.

  Cenário: O site de produção está no ar
    Quando consulto o endereço de saúde do site de produção
    Então o site de produção responde que está no ar

  Cenário: A página pública de produção abre sem erro
    Dado que abro a página inicial de produção
    Então vejo o botão "Gerenciador"
    E a página não mostrou erro de JavaScript

  Cenário: Produção não está apontando para o ambiente de teste
    Dado que abro a página inicial de produção
    Então não vejo a faixa "AMBIENTE DE TESTE"

  Cenário: O formulário de login de produção abre
    Dado que abro a página inicial de produção
    Quando abro o formulário de login
    Então vejo o campo de senha e o botão "Entrar"

  Cenário: Área restrita não abre sem login
    Quando tento abrir "/dashboard" sem estar logado
    Então sou mandado de volta para a página inicial

  Cenário: Dados protegidos não saem sem login
    Quando peço o histórico das taxas para a API de produção sem estar logado
    Então a API recusa com "acesso negado"
