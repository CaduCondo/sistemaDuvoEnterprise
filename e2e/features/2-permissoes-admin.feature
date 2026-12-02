# language: pt
@permissoesAdmin
Funcionalidade: Permissões do Perfil Admin
  Como um usuário com perfil Admin
  Quero ter acesso completo a todas as funcionalidades
  Para gerenciar todo o sistema

  Contexto:
    Dado que fiz login como "admin"

  @sistemaCompleto
  Cenário: Admin deve ver todos os menus
    Quando acesso o dashboard
    Então devo ver os seguintes menus:
      | menu         |
      | Dashboard    |
      | Imóveis      |
      | Inquilinos   |
      | Locações     |
      | Pagamentos   |
      | Financeiro   |
      | Configurações|

  @sistemaCompleto
  Cenário: Admin pode acessar página de Imóveis
    Quando clico no menu "Imóveis"
    Então devo ser redirecionado para "/properties"
    E devo ver o botão "Novo Imóvel"
    E devo ver a lista de imóveis

  @sistemaCompleto
  Cenário: Admin pode acessar página de Inquilinos
    Quando clico no menu "Inquilinos"
    Então devo ser redirecionado para "/tenants"
    E devo ver o botão "Novo Inquilino"
    E devo ver a lista de inquilinos

  @sistemaCompleto
  Cenário: Admin pode acessar página de Locações
    Quando clico no menu "Locações"
    Então devo ser redirecionado para "/rentals"
    E devo ver o botão "Nova Locação"
    E devo ver a lista de locações

  @sistemaCompleto
  Cenário: Admin pode acessar página de Pagamentos
    Quando clico no menu "Pagamentos"
    Então devo ser redirecionado para "/payments"
    E devo ver filtros de mês e ano
    E devo ver a lista de pagamentos

  @sistemaCompleto
  Cenário: Admin pode acessar página Financeiro
    Quando clico no menu "Financeiro"
    Então devo ser redirecionado para "/financial"
    E devo ver as abas de "Locações" e "Cauções"

  @sistemaCompleto
  Cenário: Admin pode acessar Configurações
    Quando clico no menu "Configurações"
    Então devo ser redirecionado para "/settings"
    E devo ver as abas:
      | aba         |
      | Usuários    |
      | Permissões  |

  # ⚠️ Corrigido em 13/set/2026 (issue #99): o botão que abre o formulário
  # se chama "Adicionar Usuário" (UsersTab.tsx) -- "Novo Usuário" é só o
  # TÍTULO do formulário depois que ele abre, nunca foi o texto de um
  # botão clicável. O passo procurava um botão que não existia e estourava
  # os 20s.
  @sistemaCompleto
  Cenário: Admin pode criar usuário
    Quando acesso "/settings"
    E clico na aba "Usuários"
    E clico em "Adicionar Usuário"
    Então devo ver o formulário de criação de usuário

  @sistemaCompleto
  Cenário: Admin pode editar permissões
    Quando acesso "/settings"
    E clico na aba "Permissões"
    Então devo ver a lista de perfis e permissões
  # #121 (telas sem cenário): as abas E-mails e Logs só eram abertas por ninguém. Só leitura --
  # não mexe em nenhum dado, só prova que a tela abre com o conteúdo certo para o Admin.
  @sistemaCompleto
  Cenário: Admin abre a aba E-mails das Configurações
    Quando abro a aba "E-mails" das Configurações
    Então devo ver "Configurações de E-mail"
    E devo ver "Controle quais e-mails automáticos o sistema deve enviar"

  @sistemaCompleto
  Cenário: Admin abre a aba Logs das Configurações
    Quando abro a aba "Logs" das Configurações
    Então devo ver "Logs de Auditoria"
    E devo ver "Histórico completo de ações no sistema"

  # #143: no print do Cadu, um clique em Sair gravou 3 "Logout" no mesmo segundo. Três cliques
  # no mesmo instante reproduzem; tem que sobrar UM registro.
  @sistemaCompleto
  Cenário: Sair várias vezes seguidas grava um único logout (#143)
    Quando clico em Sair várias vezes seguidas, sem esperar a tela
    Então deve existir exatamente 1 log de logout novo desse usuário

  # #143: ações do sistema (testes e rotinas, sem usuário) enchiam a tela de Logs; agora ficam
  # escondidas até marcar a opção.
  @sistemaCompleto
  Cenário: A tela de Logs esconde as ações do sistema até marcar a opção (#143)
    Dado que existe um log de ação do sistema sem usuário
    Quando abro a aba "Logs" das Configurações
    Então não devo ver esse log de ação do sistema
    Quando marco a opção de mostrar ações do sistema
    Então devo ver esse log de ação do sistema

  # #121 (telas sem cenário): criar usuário de verdade pela tela. Perfil Corretor, senha temporária
  # gravada protegida (hash), troca obrigatória no 1º acesso. O teste apaga só o usuário que criou.
  @sistemaCompleto
  Cenário: Admin cria um usuário Corretor pela tela
    Quando abro a aba "Usuários" das Configurações
    E crio pela tela um usuário Corretor de teste
    Então o usuário criado deve aparecer na lista de usuários
    E o usuário criado deve estar gravado como Corretor com senha temporária protegida
