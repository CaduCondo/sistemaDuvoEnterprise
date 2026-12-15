# language: pt
@rescisao
@rescisao49
Funcionalidade: Rescisão de contrato em um recebimento só
  Como responsável pela imobiliária
  Quero que a rescisão gere um único Recebimento de Rescisão, com a multa vinda de uma cláusula do contrato
  Para ter um total só no acerto, sem que caução, despesas e desconto contaminem as taxas de administração e gerenciamento

  # ============================================================================
  # ONDE ESTÃO AS REGRAS
  #
  #   docs/REGRAS_DE_NEGOCIO.md, seção "🔚 Rescisão de Contrato" — o resumo
  #   do que está em vigor. As decisões originais estão em
  #   docs/tickets/rescisao-caucao.md e as mudanças recentes em
  #   docs/tickets/padronizacao-rodada-2.md e padronizacao-rodada-3.md.
  #
  # O QUE ESTA FEATURE PROTEGE
  #
  #   1. Desde 09/dez/2026 (#175) toda rescisão gera UM Recebimento de
  #      Rescisão (payment_kind 'termination') com caução, despesas, aluguel e
  #      vaga proporcionais, multa e desconto. Só aluguel/vaga proporcional e
  #      multa entram nas taxas (colunas termination_proportional_rent/_garage
  #      e termination_penalty). Antes (#49) eram dois recebimentos.
  #
  #   2. `payment_kind` é a ÚNICA fonte de verdade sobre o tipo do recebimento.
  #      Já houve TRÊS defeitos por decidir isso lendo o texto de Observações.
  #
  #   3. A multa é SEMPRE uma das duas cláusulas do contrato. O campo de multa
  #      livre foi removido em 28/ago/2026 (rodada 2, item D1): desconto,
  #      arredondamento ou perdão da multa se fazem no campo "Valor de Desconto"
  #      do Recebimento de Rescisão, onde ficam registrados como desconto.
  #
  #   4. A devolução incide sobre o caução efetivamente PAGO, nunca sobre o
  #      contratado (rodada 3, item 5).
  #
  # COMO OS CENÁRIOS SÃO ESCRITOS
  #
  #   O setup (Dado) vai direto no banco — montar locação, caução e histórico
  #   pela tela levaria minutos por cenário e testaria cadastro, que não é o
  #   assunto aqui.
  #
  #   A AÇÃO da rescisão é SEMPRE feita pela TELA de verdade. Os defeitos
  #   graves desta funcionalidade só aparecem no caminho real até o banco
  #   (constraints, o trigger validate_payment_status que cravava 'paid').
  #
  #   As verificações de CÁLCULO leem o BANCO. As de EXIBIÇÃO (etiqueta, cor,
  #   coluna, aba, linha na tela) leem a TELA.
  # ============================================================================

  Contexto:
    Dado que estou logado como "admin"
    E existe uma locação de teste com:
      | aluguel         | 1200,00    |
      | garagem         | 300,00     |
      | dia_vencimento  | 10         |
      | data_início     | 01/06/2026 |
      | data_fim        | 31/05/2028 |
      | caução          | 6000,00    |
      | parcelas_caução | 3          |

    # Contrato de 24 meses (01/06/2026 a 31/05/2028). Esse número é o divisor
    # da multa proporcional, então está fixado de propósito.

  # --------------------------------------------------------------------------
  # UM recebimento só — o coração da #175 (regra do Cadu de 09/dez/2026)
  #
  # Até 09/dez/2026 (#49) eram DOIS recebimentos (aluguel + Rescisão). Agora é
  # um Recebimento de Rescisão só, com: Caução Corrigido p/ Devolução,
  # Despesas Adicionais, Aluguel - Valor Proporcional, Vaga Garagem - Valor
  # Proporcional, Multa Rescisória e Valor de Desconto. Só aluguel/vaga
  # proporcional e multa entram nas taxas (colunas próprias no banco).
  #
  # Contagem dos dias (dias de calendário do último vencimento até a saída,
  # contando só um extremo; valor do dia = aluguel / 30; vencimento dia 10):
  #   saída 03/09 (ANTES):  10/08 a 03/09 = 24 dias -> 960,00 + 240,00
  #   saída 10/09 (NO DIA): 0 dias
  #   saída 25/09 (DEPOIS): 10/09 a 25/09 = 15 dias -> 600,00 + 150,00
  # Multa proporcional ao tempo restante: (3 x 1.200,00 / 24) x 20 = 3.000,00
  # --------------------------------------------------------------------------

  @smoke
  Cenário: A rescisão gera um recebimento só, e a devolução do caução fica fora de Locações
    Dado que o inquilino pagou todas as parcelas de caução
    E que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então deve existir um único Recebimento de Rescisão, vencendo na data da rescisão, sem número de parcela
    E a parte de aluguel da rescisão deve aparecer na aba "Locações"
    E deve existir um Recebimento de Rescisão na aba "Cauções"
    E a devolução do caução NÃO deve aparecer na aba "Locações"

  # ⚠️ NOVO (07/set/2026) — issue #91. Fim natural do contrato: o inquilino
  # ficou até a data fim, então NÃO há multa nenhuma a cobrar. O fechamento
  # das contas (devolver caução, cobrar reforma) usa o MESMO botão "Rescisão
  # de Contrato", só que sem marcar nenhuma caixinha de multa -- e é ESTA
  # rescisão que encerra a locação e libera o imóvel, no momento certo.
  @sistemaCompleto
  Cenário: Encerrar uma locação vencida sem multa encerra a locação e libera o imóvel
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" sem marcar nenhuma cláusula de multa
    Então o Recebimento de Rescisão não deve ter linha de "Multa Rescisória"
    E o status da locação no banco deve ser "ended"
    E o imóvel da locação deve ficar com status "available"

  @sistemaCompleto
  Cenário: Saída ANTES do vencimento com o mês PENDENTE apaga o recebimento do mês e cobra o proporcional na Rescisão
    Dado que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o recebimento de aluguel do mês não deve existir mais
    E deve existir um único Recebimento de Rescisão, vencendo na data da rescisão, sem número de parcela
    E o Recebimento de Rescisão deve detalhar "Aluguel - Valor Proporcional" com 960,00
    E o Recebimento de Rescisão deve detalhar "Vaga Garagem - Valor Proporcional" com 240,00
    E o Recebimento de Rescisão deve detalhar "Multa Rescisória" com 3000,00
    E a parte do Recebimento de Rescisão que entra nas taxas deve ser 4200,00

  @sistemaCompleto
  Cenário: Saída NO dia do vencimento mantém o recebimento do mês e a Rescisão não tem proporcional
    Dado que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "10/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o recebimento do mês deve continuar "pendente", intocado
    E o Recebimento de Rescisão não deve ter linha de "Aluguel - Valor Proporcional"
    E o Recebimento de Rescisão não deve ter linha de "Vaga Garagem - Valor Proporcional"
    E a parte do Recebimento de Rescisão que entra nas taxas deve ser 3000,00

  @sistemaCompleto
  Cenário: Saída ANTES do vencimento com o mês PAGO mantém o mês e lança o crédito na Rescisão
    # O mês cheio já foi pago: não se apaga dinheiro recebido. A Rescisão
    # devolve a diferença: 960,00 − 1.200,00 = −240,00 e 240,00 − 300,00 = −60,00.
    Dado que o recebimento de aluguel de "09/2026" está "pago" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o recebimento do mês deve continuar "pago", intocado
    E o Recebimento de Rescisão deve detalhar "Aluguel - Valor Proporcional" com -240,00
    E o Recebimento de Rescisão deve detalhar "Vaga Garagem - Valor Proporcional" com -60,00
    E a parte do Recebimento de Rescisão que entra nas taxas deve ser 2700,00

  @sistemaCompleto
  Cenário: Saída ANTES do vencimento com o mês PARCIAL mantém o mês e lança o crédito na Rescisão
    Dado que o recebimento de aluguel de "09/2026" está "parcial" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o recebimento do mês deve continuar "parcial", intocado
    E o Recebimento de Rescisão deve detalhar "Aluguel - Valor Proporcional" com -240,00

  @sistemaCompleto
  Cenário: Saída DEPOIS do vencimento com o mês PAGO mantém o mês e cobra os dias seguintes na Rescisão
    Dado que o recebimento de aluguel de "09/2026" está "pago" com valor de "1500,00"
    Quando eu registrar a rescisão em "25/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o recebimento do mês deve continuar "pago", intocado
    E não deve existir outro recebimento cobrando o aluguel cheio do mês
    E o Recebimento de Rescisão deve detalhar "Aluguel - Valor Proporcional" com 600,00
    E o Recebimento de Rescisão deve detalhar "Vaga Garagem - Valor Proporcional" com 150,00

  @sistemaCompleto
  Cenário: A multa é a da cláusula de 12 meses quando é ela a escolhida
    # Não existe multa digitada; o valor sai da cláusula marcada.
    #   mês do contrato na saída (03/09/2026, início 01/06/2026) = 4º
    #   meses até completar 12 = 8 -> (3 x 1.200,00 / 12) x 8 = 2.400,00
    #   + proporcional 960,00 + 240,00 = 3.600,00 na base das taxas
    Dado que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Cláusula 12 Meses"
    Então o Recebimento de Rescisão deve detalhar "Multa Rescisória" com 2400,00
    E a parte do Recebimento de Rescisão que entra nas taxas deve ser 3600,00

  @sistemaCompleto
  Cenário: Saída no 12º mês do contrato ainda paga a multa da cláusula de 12 meses
    # Issue #182 (LEMOS APTO 04): saída no mesmo dia do mês em que o contrato
    # começou, faltando 1 mês para os 12, aparecia "Isento (após 12 meses)" e
    # a caixinha vinha desligada. Só é isento quem completou 12 meses.
    #
    #   início 01/06/2026, saída 01/05/2027 -> faltam 1 mês para 01/06/2027
    #   (3 x 1.200,00 / 12) x 1                                  = 300,00
    Quando eu registrar a rescisão em "01/05/2027" com a cláusula "Multa Cláusula 12 Meses"
    Então o Recebimento de Rescisão deve detalhar "Multa Rescisória" com 300,00

  @sistemaCompleto
  Cenário: O diálogo de rescisão não tem campo de multa livre
    # Quem quiser abater a multa usa o "Valor de Desconto" do Recebimento de
    # Rescisão, onde o abatimento fica registrado (rodada 2, D1).
    Quando eu abrir o diálogo de rescisão da locação
    Então devo ver as duas cláusulas de multa
    E não deve existir campo para digitar o valor da multa

  # --------------------------------------------------------------------------
  # As taxas de administração e gerenciamento
  # --------------------------------------------------------------------------

  @smoke
  Cenário: Caução, despesas e desconto não entram na base das taxas
    # Só aluguel/vaga proporcional e multa: 960,00 + 240,00 + 3.000,00.
    Dado que o inquilino pagou todas as parcelas de caução
    E que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então a parte do Recebimento de Rescisão que entra nas taxas deve ser 4200,00
    E caução, despesas e desconto não devem entrar nessa parte

  # --------------------------------------------------------------------------
  # As parcelas que sobram
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: As parcelas posteriores à rescisão são apagadas
    # Saída DEPOIS do vencimento: a parcela do mês fica e é a última; as dos
    # meses seguintes deixam de existir.
    Dado que o inquilino pagou todas as parcelas de caução
    E existem recebimentos de aluguel pendentes nos meses:
      | mês | ano  |
      | 09  | 2026 |
      | 10  | 2026 |
      | 11  | 2026 |
    Quando eu registrar a rescisão em "25/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então não deve sobrar nenhuma parcela de aluguel com vencimento depois de "25/09/2026"
    E a última parcela de aluguel deve ser a do mês da rescisão
    E o Recebimento de Rescisão deve estar no mês da rescisão

  # --------------------------------------------------------------------------
  # A etiqueta "Rescisão" — dois defeitos já vieram daqui
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: A etiqueta "Rescisão" pertence ao Recebimento de Rescisão, nunca à parcela do mês
    # A etiqueta já apareceu no recebimento ERRADO duas vezes, por decidir
    # lendo o texto de Observações. Quem decide é payment_kind.
    Dado que o inquilino pagou todas as parcelas de caução
    E que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "25/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então na página de Recebimentos o Recebimento de Rescisão deve ter a etiqueta "Rescisão"
    E a parcela do mês NÃO deve ter a etiqueta "Rescisão"

  # --------------------------------------------------------------------------
  # Caução: devolve-se o que entrou, não o que foi combinado
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: A devolução é calculada sobre o caução PAGO, não sobre o contratado
    # Rodada 3, item 5 — o mais grave da rodada, porque é dinheiro. Caso real
    # (Studio-6): caução de 6.000,00 em 3 parcelas, duas pagas.
    #   2.111,11 (paga) + 2.111,11 (paga) = 4.222,22 efetivamente pago
    #   1.777,78 continua pendente
    # A correção da poupança tem que incidir sobre 4.222,22. Sobre os 6.000,00
    # contratados, a imobiliária devolveria dinheiro que nunca recebeu.
    Dado que as parcelas de caução estão assim:
      | parcela | valor   | situação |
      | 1       | 2111,11 | paga     |
      | 2       | 2111,11 | paga     |
      | 3       | 1777,78 | pendente |
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o Valor Corrigido p/ Devolução deve ser calculado sobre 4222,22
    E não deve ser calculado sobre os 6000,00 contratados

  @sistemaCompleto
  Cenário: Caução nunca pago — nada a devolver
    # Os fallbacks para o valor contratado foram retirados em 28/ago/2026:
    # caíam justamente no caso em que nada foi pago. Desde 05/out/2026 o
    # Recebimento de Rescisão nasce mesmo assim, com a devolução zerada.
    Dado que o inquilino não pagou nenhuma parcela de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então não deve haver nada a devolver de caução

  # --------------------------------------------------------------------------
  # O Recebimento de Rescisão nasce PENDENTE
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: O Recebimento de Rescisão nasce pendente
    # Quem decide se um recebimento foi quitado é a aplicação, não o banco.
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então o Recebimento de Rescisão deve estar com status "pending"

  @sistemaCompleto
  Cenário: Um Recebimento de Rescisão de valor zero também nasce pendente
    # Defeito de 27/ago/2026: o trigger validate_payment_status olhava
    # "esperado − pago", via zero dos dois lados e cravava 'paid' por cima do
    # 'pending' — e não havia como desmarcar pela tela. O desvio para
    # payment_kind='termination' está no passo 3 do PROD-rescisao-49.sql.
    # A gravação aqui é direta no banco DE PROPÓSITO: o defeito é do banco, e
    # é o INSERT que precisa passar pelo trigger.
    Quando eu gravar um Recebimento de Rescisão de valor 0,00 direto no banco
    Então esse recebimento deve estar com status "pending"

  # --------------------------------------------------------------------------
  # VALOR TOTAL DA RESCISÃO — retirado das telas em 09/dez/2026 (#168)
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: A tela do Recebimento de Rescisão não mostra mais o VALOR TOTAL DA RESCISÃO
    # O bloco somava este recebimento com os outros do mesmo vencimento e
    # escrevia "A receber/A pagar ao inquilino". Confundia os usuários (Cadu,
    # 09/dez/2026), então saiu de todas as telas e de todas as contas.
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu abrir o Recebimento de Rescisão
    Então não devo ver o bloco "VALOR TOTAL DA RESCISÃO"

  # --------------------------------------------------------------------------
  # Caução gravado na rescisão (#167)
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: A tela mostra o caução gravado na rescisão, e não o recalculado pela poupança
    # LEMOS APTO 05 (09/dez/2026): o corretor devolveu R$ 3.059,46, valor gravado
    # na rescisão, mas a tela recalculava a poupança com os índices de hoje e
    # mostrava R$ 3.227,36. Na rescisão vale sempre o que foi gravado.
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E o caução gravado no Recebimento de Rescisão for "1234,56"
    E eu abrir o Recebimento de Rescisão
    Então a linha "Caução Corrigido p/ Devolução" deve mostrar "- R$ 1.234,56"

  # --------------------------------------------------------------------------
  # As três composições da "Formação de Valores"
  # (rodada 2, item E; rodada 3, item 3; docs/tickets/padronizacao-telas-recebimento.md)
  #
  # ⚠️ Os tickets escrevem "Vaga Garagem"; o rótulo que o sistema grava e
  # exibe é "Garagem" (é assim em rentalUpdateService, paymentService e
  # terminationService). O que estes cenários protegem é a COMPOSIÇÃO das
  # linhas, não a redação do rótulo.
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: Formação de Valores de um recebimento de aluguel comum
    # Aluguel normal, que não veio de rescisão: sem proporcional e sem multa.
    Dado que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu abrir o recebimento de aluguel de "09/2026"
    Então a "Formação de Valores" deve mostrar, nesta ordem:
      | linha             |
      | Aluguel           |
      | Garagem           |
      | Valor de Desconto |

  # #175: a tela do Recebimento de Rescisão mostra os seis campos na ordem do
  # Cadu (09/dez/2026).
  @smoke
  Cenário: Rescisão DEPOIS do vencimento com o mês PENDENTE mantém o mês e mostra os 6 campos na Rescisão
    # Saída 25/09, depois do vencimento (dia 10): a parcela do mês fica
    # como está (aluguel cheio, pendente) e a Rescisão cobra:
    #   10/09 a 25/09 = 15 dias -> 600,00 + 150,00; multa 3.000,00
    Dado que o inquilino pagou todas as parcelas de caução
    E que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "25/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu abrir o Recebimento de Rescisão
    Então o recebimento do mês deve continuar "pendente", intocado
    E deve existir um único Recebimento de Rescisão, vencendo na data da rescisão, sem número de parcela
    E a última parcela de aluguel deve ser o recebimento do mês, como "N/N"
    E a parte do Recebimento de Rescisão que entra nas taxas deve ser 3750,00
    E a "Formação de Valores - Rescisão" deve mostrar, nesta ordem:
      | linha                             |
      | Caução Corrigido p/ Devolução     |
      | Despesas Adicionais               |
      | Aluguel - Valor Proporcional      |
      | Vaga Garagem - Valor Proporcional |
      | Multa Rescisória                  |
      | Valor de Desconto                 |

  # --------------------------------------------------------------------------
  # Trocar a data de uma rescisão já feita (bug de produção LEMOS APTO 22,
  # 14/nov/2026): a anterior é DESFEITA e tudo é refeito com a data nova.
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: Trocar a data da rescisão para ANTES do vencimento desfaz a anterior e deixa só uma rescisão
    Dado que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "25/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu registrar de novo a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então só deve existir a rescisão da data "03/09/2026"
    E o recebimento de aluguel do mês não deve existir mais
    E o Recebimento de Rescisão deve detalhar "Aluguel - Valor Proporcional" com 960,00

  @sistemaCompleto
  Cenário: Trocar a data da rescisão para DEPOIS do vencimento devolve a parcela do mês e deixa só uma rescisão
    # A primeira rescisão (03/09, antes) apagou a parcela de 09/2026; a segunda
    # (25/09, depois) precisa trazê-la de volta, cheia e pendente.
    Dado que o recebimento de aluguel de "09/2026" está "pendente" com valor de "1500,00"
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu registrar de novo a rescisão em "25/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então só deve existir a rescisão da data "25/09/2026"
    E deve existir a parcela de aluguel de "09/2026", cheia e pendente, vencendo no dia normal
    E o Recebimento de Rescisão deve detalhar "Aluguel - Valor Proporcional" com 600,00

  # --------------------------------------------------------------------------
  # As 4 colunas da aba Cauções
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: As 4 colunas aparecem mesmo em locação ativa
    # Decisão 3 do ticket: as colunas existem para TODAS as locações, vazias
    # enquanto não houver rescisão. Ficam no FIM da tabela (rodada 2, G1).
    Quando eu abrir a aba "Cauções" sem ter rescindido a locação
    Então devo ver as colunas:
      | coluna                       |
      | Valor Corrigido p/ Devolução |
      | Despesas Adicionais          |
      | Valor Desconto               |
      | Valor Total                  |
    E as quatro devem estar vazias

  @sistemaCompleto
  Esquema do Cenário: A coluna Valor Total soma as três anteriores
    # Sinais: devolução é negativa (dinheiro sai da imobiliária), despesas
    # adicionais são positivas (cobrança do inquilino), desconto é negativo
    # (concedido ao inquilino). Total negativo = a imobiliária paga o
    # inquilino. Total positivo = o inquilino paga.
    # Os três casos abaixo foram conferidos com o Cadu em 21/ago/2026.
    Dado um Recebimento de Rescisão com:
      | valor_corrigido     | <corrigido> |
      | despesas_adicionais | <despesas>  |
      | valor_desconto      | <desconto>  |
    Quando eu abrir a aba "Cauções"
    Então a coluna "Valor Total" deve mostrar <total>
    E o valor deve estar em vermelho: <vermelho>

    Exemplos:
      | corrigido | despesas | desconto | total    | vermelho |
      | -3000,00  | 1000,00  | 0,00     | -2000,00 | sim      |
      | -2000,00  | 2200,00  | -200,00  | 0,00     | não      |
      | -1000,00  | 2000,00  | -500,00  | 500,00   | não      |

  # --------------------------------------------------------------------------
  # Aviso de caução pendente antes de confirmar a rescisão
  #
  # Pedido do Cadu (01/set/2026): o corretor insistia em seguir com a
  # rescisão mesmo com caução pendente/parcial. Agora o sistema pergunta
  # antes de deixar -- e, se a resposta for "Sim", as parcelas que nunca
  # foram pagas são canceladas (nunca serão cobradas nem devolvidas).
  # ⚠️ A devolução do caução JÁ SÓ CONSIDERAVA parcelas com status "paid"
  # desde 28/ago/2026 (ver "A devolução é calculada sobre o caução PAGO,
  # não sobre o contratado", acima) -- isso não mudou, só ganhou a pergunta.
  # --------------------------------------------------------------------------

  @sistemaCompleto
  Cenário: Rescisão com caução pendente pergunta antes de continuar
    Dado que o inquilino não pagou nenhuma parcela de caução
    Quando eu abrir o diálogo de rescisão da locação
    E eu preencher e confirmar a data de saída "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    Então devo ver a pergunta "A locação tem cobranças de caução com status pendente ou parcial, quer mesmo continuar com a rescisão?"

  @sistemaCompleto
  Cenário: Responder "Não" ao aviso cancela e volta para o sistema, sem nenhum efeito
    Dado que o inquilino não pagou nenhuma parcela de caução
    Quando eu abrir o diálogo de rescisão da locação
    E eu preencher e confirmar a data de saída "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu responder "Não" ao aviso de caução pendente
    Então a locação não deve ter sido rescindida
    E as parcelas de caução pendentes devem continuar pendentes

  @sistemaCompleto
  Cenário: Responder "Sim" ao aviso continua a rescisão e cancela as parcelas de caução nunca pagas
    Dado que as parcelas de caução estão assim:
      | parcela | valor   | situação |
      | 1       | 2000,00 | paga     |
      | 2       | 2000,00 | pendente |
      | 3       | 2000,00 | pendente |
    Quando eu abrir o diálogo de rescisão da locação
    E eu preencher e confirmar a data de saída "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu responder "Sim" ao aviso de caução pendente
    Então a locação deve estar rescindida
    E as parcelas de caução pendentes/parciais devem estar canceladas
    E a parcela de caução paga deve continuar paga

  @sistemaCompleto
  Cenário: O campo de desconto não exige digitar o sinal negativo
    # Decisão 1 do ticket: o usuário digita só o número, o sinal "−" fica
    # preso no campo e o sistema grava negativo.
    Dado que estou preenchendo o Recebimento de Rescisão
    # 200,00 escrito por extenso: o campo é de dinheiro e preenche da direita
    # para a esquerda, então o teste digita 2-0-0-0-0, como o usuário faria.
    Quando eu digitar "200,00" no campo "Valor de Desconto"
    Então o sistema deve registrar o valor como -200,00
    E eu não devo precisar digitar o sinal de menos

  # Issue #86: o recibo do Recebimento de Rescisão lista cada parte do valor (layout próprio da
  # rescisão). Antes o recibo decidia que era rescisão LENDO O TEXTO do detalhamento; o texto do
  # Recebimento de Rescisão ("Caução Corrigido p/ Devolução") não batia e o recibo caía no
  # modelo de aluguel comum.
  @sistemaCompleto
  Cenário: Recibo do Recebimento de Rescisão lista cada parte do valor (#86)
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E abro o recibo do Recebimento de Rescisão depois de pago
    Então o recibo deve listar cada parte do valor da rescisão gravada no banco

  # Issue #170 (09/dez/2026, produção JD. COLOMBO APTO 08): a devolução ao inquilino é gravada
  # com o valor pago SEM sinal (é o que saiu de fato), e a lista de Recebimentos Pagos lia só
  # esse número -- mostrava a devolução verde e positiva, como dinheiro recebido.
  @sistemaCompleto
  Cenário: Devolução paga ao inquilino aparece negativa e em vermelho em Recebimentos Pagos (#170)
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E o Recebimento de Rescisão for pago como devolução ao inquilino
    Então na aba "Recebimentos Pagos" o valor da rescisão aparece negativo e em vermelho

  # Campos de valor negativos (10/dez/2026, Cadu): o Valor a Pagar da rescisão é
  # preenchido sozinho com o total; quando é devolução, o "-" sumia e o campo
  # ficava preto. Agora vem com o sinal e em vermelho (o valor pago continua
  # sendo gravado sem sinal -- ver #170).
  @sistemaCompleto
  Cenário: Valor a Pagar da rescisão com devolução aparece com "-" e em vermelho
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E eu abrir o Recebimento de Rescisão
    Então o campo "Valor a Pagar" mostra a devolução com o sinal "-" e em vermelho

  # Issue #190 (12/dez/2026, Cadu no DEV): o histórico de pagamentos mostrava a
  # devolução positiva, e o botão "Recibo" do histórico abria um RECIBO DE
  # ALUGUEL ("depósito de aluguel"), com "IMÓVEL NÃO INFORMADO" e "Data não
  # informada". O recibo da rescisão tem título e texto próprios: valor
  # negativo = pagamento feito por nós e recebido pelo inquilino.
  @sistemaCompleto
  Cenário: Devolução da rescisão aparece negativa no histórico e o recibo é de rescisão paga ao inquilino (#190)
    Dado que o inquilino pagou todas as parcelas de caução
    Quando eu registrar a rescisão em "03/09/2026" com a cláusula "Multa Proporcional ao Tempo Restante"
    E o Recebimento de Rescisão for pago como devolução ao inquilino, com o pagamento no histórico
    E eu abrir o Recebimento de Rescisão pago
    Então o histórico de pagamentos mostra a devolução com o sinal "-" e em vermelho
    Quando eu abrir o recibo desse pagamento no histórico
    Então o recibo se chama "RECIBO DE RESCISÃO" e diz que nós pagamos e o inquilino recebeu
    E o recibo mostra o endereço com o complemento do imóvel e a data de início da locação
