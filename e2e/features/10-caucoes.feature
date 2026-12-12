# language: pt
@caucoes
Funcionalidade: Gestão de Cauções
  Como administrador do sistema
  Quero gerenciar cauções de locações
  Para controlar os depósitos de segurança

  Contexto:
    Dado que estou logado como "admin"
    E existe uma localização "ACÁCIAS"
    E existe um imóvel "Casa 1" disponível
    E existe um inquilino "João Silva"

  @sistemaCompleto
  Cenário: Criar locação com caução à vista
    Quando crio uma locação com:
      | imóvel           | Casa 1      |
      | inquilino        | João Silva  |
      | data_início      | 01/01/2026  |
      | data_fim         | 31/12/2026  |
      | aluguel          | 1000        |
      | caução           | 1200        |
      | parcelas_caução  | 1           |
    Então o sistema cria 1 parcela de caução
    E a parcela 1 tem valor 1200.00
    E a parcela 1 tem vencimento "01/01/2026"
    E a parcela 1 tem status "pending"

  @sistemaCompleto
  Cenário: Criar locação com caução parcelado em 2x
    Quando crio uma locação com:
      | imóvel           | Casa 1      |
      | inquilino        | João Silva  |
      | data_início      | 01/01/2026  |
      | data_fim         | 31/12/2026  |
      | aluguel          | 1000        |
      | caução           | 1200        |
      | parcelas_caução  | 2           |
      | data_venc_2      | 01/02/2026  |
    Então o sistema cria 2 parcelas de caução
    E a parcela 1 tem valor 600.00
    E a parcela 1 tem vencimento "01/01/2026"
    E a parcela 2 tem valor 600.00
    E a parcela 2 tem vencimento "01/02/2026"

  @sistemaCompleto
  Cenário: Criar locação com caução parcelado em 3x
    Quando crio uma locação com:
      | imóvel           | Casa 1      |
      | inquilino        | João Silva  |
      | data_início      | 01/01/2026  |
      | data_fim         | 31/12/2026  |
      | aluguel          | 1000        |
      | caução           | 1200        |
      | parcelas_caução  | 3           |
      | data_venc_2      | 01/02/2026  |
      | data_venc_3      | 01/03/2026  |
    Então o sistema cria 3 parcelas de caução
    E a parcela 1 tem valor 400.00
    E a parcela 1 tem vencimento "01/01/2026"
    E a parcela 2 tem valor 400.00
    E a parcela 2 tem vencimento "01/02/2026"
    E a parcela 3 tem valor 400.00
    E a parcela 3 tem vencimento "01/03/2026"

  @sistemaCompleto
  Cenário: Ajuste de centavos na última parcela
    Quando crio uma locação com:
      | imóvel           | Casa 1      |
      | inquilino        | João Silva  |
      | data_início      | 01/01/2026  |
      | data_fim         | 31/12/2026  |
      | aluguel          | 1000        |
      | caução           | 1000        |
      | parcelas_caução  | 3           |
      | data_venc_2      | 01/02/2026  |
      | data_venc_3      | 01/03/2026  |
    Então o sistema cria 3 parcelas de caução
    E a parcela 1 tem valor 333.33
    E a parcela 2 tem valor 333.33
    E a parcela 3 tem valor 333.34

  @smoke
  Cenário: Marcar parcela de caução como recebida via PIX
    Dado que existe uma locação com caução em 3x
    Quando marco a parcela 1 como recebida:
      | pix_code        | 00020126580014br.gov.bcb.pix |
      | data_pagamento  | 01/01/2026                    |
    Então a parcela 1 tem status "paid"
    E a parcela 1 tem pix_code preenchido
    E a linha da parcela 1 fica verde na tabela

  # ==========================================================================
  # issue #33 -- mesma causa raiz do travamento já corrigida em Locação
  # (commits b6011d5e e f0a1490d): fechar o diálogo de pagamento no mesmo
  # instante em que o aviso de sucesso termina de fechar confundia o Radix e
  # travava a página (precisa F5). O cenário acima ("Marcar parcela... via
  # PIX") registra o pagamento direto no banco, então não pega esse tipo de
  # bug -- este cenário passa pelo diálogo de verdade, igual ao já existente
  # para Inquilinos (ver 6-inquilinos-crud.feature), reaproveitando os mesmos
  # passos genéricos de fechar o aviso e conferir que a tela não travou.
  # ==========================================================================

  @smoke
  Cenário: A tela continua respondendo depois de registrar um recebimento de caução
    Dado que existe uma locação com caução em 3x
    Quando abro o recebimento pendente da parcela 1 de caução
    E preencho a data do recebimento com hoje
    E clico em "Registrar Recebimento"
    E fecho a mensagem de sucesso no botão OK
    Então a tela deve continuar respondendo

  @sistemaCompleto
  Cenário: Editar comissão de corretor parceiro inline
    Dado que existe uma locação com caução em 3x
    E a locação tem corretor parceiro
    Quando acesso o relatório financeiro de cauções
    E clico para editar comissão parceiro
    E altero o valor para 360.00
    E salvo a alteração
    Então todas as parcelas mostram comissão parceiro 360.00
    E os KPIs são recalculados

  @sistemaCompleto
  Cenário: Editar comissão de corretor interno inline
    Dado que existe uma locação com caução em 3x
    Quando acesso o relatório financeiro de cauções
    E clico para editar comissão interno
    E altero o valor para 240.00
    E salvo a alteração
    Então todas as parcelas mostram comissão interno 240.00
    E os KPIs são recalculados

  @sistemaCompleto
  Cenário: Editar valor da parcela inline
    Dado que existe uma locação com caução em 3x
    Quando acesso o relatório financeiro de cauções
    E clico para editar valor da parcela 1
    E altero o valor para 450.00
    E salvo a alteração
    Então a parcela 1 tem valor 450.00
    E o total de cauções é recalculado

  @sistemaCompleto
  Cenário: Registrar valor devolvido em locação encerrada
    Dado que existe uma locação encerrada
    E a locação tinha caução de 1200.00
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Encerradas"
    E clico para editar valor devolvido
    E altero o valor para 900.00
    E salvo a alteração
    Então o valor devolvido é 900.00
    E o valor aparece em vermelho

  # Campos de valor negativos (10/dez/2026, Cadu): não dava para digitar o "-"
  # no Valor Devolvido -- a máscara jogava o sinal fora.
  @sistemaCompleto
  Cenário: Registrar valor devolvido negativo em locação encerrada
    Dado que existe uma locação encerrada
    E a locação tinha caução de 1200.00
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Encerradas"
    E clico para editar valor devolvido
    E altero o valor para o negativo 150.00
    E salvo a alteração
    Então o valor devolvido é -150.00
    E a coluna Valor Devolvido mostra "-R$ 150,00"

  @sistemaCompleto
  Cenário: Filtrar cauções por status de locação
    Dado que existem locações ativas e encerradas com caução
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Ativas"
    Então vejo apenas parcelas de locações ativas
    E não vejo a coluna "Valor Devolvido"
    E não vejo a coluna "PIX pagamento"

  @sistemaCompleto
  Cenário: Visualizar valor devolvido apenas em locações encerradas
    Dado que existem locações ativas e encerradas com caução
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Encerradas"
    Então vejo apenas parcelas de locações encerradas
    E vejo a coluna "Valor Devolvido"

  # Issue #185 (Cadu, 10/dez/2026): a devolução da caução fecha a tabela, no
  # canto direito -- quanto foi devolvido, quando e por qual PIX.
  @sistemaCompleto
  Cenário: Colunas da devolução ficam no fim da tabela de cauções
    Dado que existe uma locação encerrada
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Encerradas"
    Então as últimas colunas da tabela de cauções são "Valor Devolvido", "Data pagamento" e "PIX pagamento"

  @sistemaCompleto
  Cenário: Registrar data e PIX do pagamento da devolução da caução
    Dado que existe uma locação encerrada
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Encerradas"
    E informo a data de pagamento da devolução "2026-12-05"
    E informo o PIX de pagamento da devolução "E1234PIXDEVOLUCAO"
    Então a locação guarda a devolução paga em "2026-12-05" pelo PIX "E1234PIXDEVOLUCAO"
    E depois de recarregar a aba Cauções a linha da locação mostra "05/12/2026" e "E1234PIXDEVOLUCAO"

  # Issue #174 (Cadu, 09/dez/2026): a LEMOS APTO 05, encerrada e com a
  # devolução da rescisão ainda em aberto, só aparecia em "Ativas" e não no
  # filtro de encerradas (que se chamava "Canceladas").
  @sistemaCompleto
  Cenário: Locação encerrada com rescisão em aberto aparece em Encerradas e marcada em Ativas
    Dado que existe uma locação encerrada com o Recebimento de Rescisão em aberto
    Quando acesso o relatório financeiro de cauções
    E seleciono filtro "Encerradas"
    Então vejo a locação encerrada do cenário na aba Cauções
    Quando seleciono filtro "Ativas"
    Então vejo a locação encerrada do cenário na aba Cauções marcada "Encerrada · rescisão em aberto"

  @sistemaCompleto
  Cenário: KPIs do relatório de cauções
    Dado que existem 3 locações com caução
    E 2 parcelas foram recebidas (total R$ 800)
    E 1 parcela está pendente (R$ 400)
    E comissão total é R$ 200
    Quando acesso o relatório financeiro de cauções
    Então vejo KPI "Cauções Esperados" = 1200.00
    E vejo KPI "Cauções Recebidos" = 800.00
    E vejo KPI "Comissões Pagas" = 200.00
    E vejo KPI "Receita Líquida" = 600.00

  # ⚠️ Corrigido em 13/set/2026 (issue #99, cluster "tabela do Gherkin não
  # bate com tela"): faltava "a locação tem corretor parceiro" antes de
  # "a locação tem comissão parceiro" -- sem isso, has_partner_broker
  # continua false no banco, e a coluna "Valor Parceiro" da tela
  # (DepositInstallmentsTable.tsx) nunca mostra o span editável nesse
  # caso (fica só um "-" fixo). O passo seguinte procurava um elemento
  # que não existia e ficava girando até estourar os 20s.
  @sistemaCompleto
  Cenário: Comissões aparecem uma única vez por locação
    Dado que existe uma locação com caução em 3x
    E a locação tem corretor parceiro
    E a locação tem comissão parceiro 360.00
    E a locação tem comissão interno 240.00
    Quando acesso o relatório financeiro de cauções
    Então vejo as comissões mescladas (rowspan) nas 3 parcelas
    E o valor total de comissões é 600.00

  @sistemaCompleto
  Cenário: Coloração de linhas por status de recebimento
    Dado que existe uma locação com caução em 3x
    E a parcela 1 foi recebida (tem pix_code)
    E as parcelas 2 e 3 estão pendentes
    Quando acesso o relatório financeiro de cauções
    Então a linha da parcela 1 tem fundo verde
    E as linhas das parcelas 2 e 3 têm fundo vermelho

  @sistemaCompleto
  Cenário: Ordenação por coluna
    Dado que existem 5 locações com caução
    Quando acesso o relatório financeiro de cauções
    E clico para ordenar por "Local"
    Então as locações são ordenadas alfabeticamente
    Quando clico novamente
    Então a ordem é invertida

  # ⚠️ SEM TAG DE RODADA (18/set/2026, issue #99 + #97): este cenário descreve
  # uma funcionalidade que NÃO EXISTE na tela. Conferido no código: a função
  # de exportar o relatório de Cauções existe (`exportToExcel`, em
  # DepositInstallmentsTable.tsx, inclusive já "corrigida" em 10/set pela
  # issue #97 para respeitar o filtro e trazer a linha de totais), mas ela não
  # está ligada a botão nenhum -- ficou órfã. O único "Exportar Excel" do
  # sistema é o #financial-export-button, que pertence a OUTRA aba do
  # Financeiro. Ou seja: o relatório de Cauções não tem como ser exportado
  # pela tela hoje.
  #
  # Pela convenção da suíte (ver e2e/SMOKE.md), cenário de funcionalidade que
  # ainda não existe fica SEM tag de rodada até ser implementada -- não é
  # defeito de teste, então não cabe @quebrado. Devolver a tag
  # @sistemaCompleto no momento em que o botão for ligado.
  Cenário: Exportar relatório para Excel
    Dado que existem locações com caução
    Quando acesso o relatório financeiro de cauções
    E clico em "Exportar Excel"
    Então um arquivo XLSX é baixado
    E o arquivo contém todas as parcelas visíveis
    E o arquivo contém a linha de totais