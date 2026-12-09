# language: pt
@locacoes
Funcionalidade: Regras de Negócio de Locações
  Como um usuário autorizado
  Quero gerenciar locações
  Para garantir que as regras de negócio sejam aplicadas corretamente

  Contexto:
    Dado que fiz login como "admin"
    E estou na página "/rentals"

  # Bug reportado pelo Cadu em 11/set/2026: o combo de Status vinha com
  # "Ativo" selecionado, mas a tabela mostrava locações Ativas E Encerradas
  # juntas, e escolher "Encerrado" não achava nenhuma. Causa raiz: a
  # rescisão só atualiza a coluna `status` da locação, nunca `is_active`,
  # e a tela filtrava por `is_active` só (ver rentalService.ts).
  @sistemaCompleto
  Cenário: Filtro de Status da lista respeita o status real da locação
    Dado que existe uma locação ativa do cenário
    E que existe uma locação encerrada do cenário
    Quando acesso a página "/rentals"
    Então o filtro de Status está com "Ativas" selecionado
    E vejo a locação ativa do cenário na lista
    E NÃO vejo a locação encerrada do cenário na lista
    Quando seleciono o filtro de Status "Encerradas"
    Então vejo a locação encerrada do cenário na lista
    E NÃO vejo a locação ativa do cenário na lista

  # ✅ Reescrito em 14/set/2026 (issue #99): o passo "seleciono um imóvel que
  # está 'Ocupado'" era um STUB (só um `waitForTimeout`, nunca selecionava
  # nada de verdade) -- e nem tinha como ser diferente: lendo
  # RentalFormDialog.tsx, o dropdown de imóvel numa locação NOVA já usa
  # `availableProperties` (não `properties`), ou seja, um imóvel "Ocupado"
  # nunca aparece como opção pra começo de conversa. Não existe "selecionar
  # um imóvel ocupado e ver erro" -- a regra real, mais forte, é "imóvel
  # ocupado nunca aparece pra selecionar". Reescrito pra validar isso de
  # verdade: cria um imóvel ocupado e confere que ele não está entre as
  # opções do dropdown.
  @sistemaCompleto
  Cenário: Criar locação - Imóvel ocupado não aparece para seleção
    Dado que existe um imóvel ocupado do cenário
    Quando clico no botão "Nova Locação"
    Então o imóvel ocupado do cenário NÃO deve aparecer para seleção

  # ✅ Criado em 14/set/2026: o Cadu confirmou a regra ("os campos
  # obrigatórios da tela de criar uma locação são: imóvel, inquilino, data
  # início e fim de contrato e dia de vencimento") e isso revelou um bug
  # real -- a tela deixava salvar sem Data Fim (o rótulo tinha "*", mas a
  # checagem do código nunca incluía esse campo). O efeito não era só falta
  # de aviso: rentalService.create() só gera os recebimentos de aluguel se
  # Data Início, Data Fim E Dia de Vencimento estiverem todos preenchidos --
  # uma locação sem Data Fim ficava com ZERO recebimentos gerados, em
  # silêncio, sem erro nenhum pro usuário perceber. Corrigido em
  # RentalFormDialog.tsx (handleSubmit). Aproveitado também pra consertar
  # "não devo poder continuar", que checava um botão "Salvar" que nunca
  # existiu nesta tela (o botão real é "Criar Locação"/"Atualizar Locação")
  # -- o passo sempre "passava" mesmo sem checar nada de verdade.
  @sistemaCompleto
  Cenário: Criar locação - Data Fim obrigatória
    Quando clico no botão "Nova Locação"
    E preencho todos os campos obrigatórios, exceto a data fim
    E tento salvar
    Então devo ver uma mensagem de erro
    E não devo poder continuar

  # ✅ Decisão do Cadu (14/set/2026, issue #99, decisão #2): "na locação o
  # caução deve ser opcional porque essa informação pode ser colocada
  # depois da locação já ter sido criada". Confirma a investigação de
  # 14/set/2026 (RentalFormDialog.tsx/handleSubmit): os únicos campos com
  # validação obrigatória de verdade são Imóvel, Inquilino, Data início e
  # Dia de vencimento -- nem o valor nem a data de pagamento da caução
  # entram nessa checagem, mesmo os dois tendo "*" no rótulo da tela (que
  # é só visual, não é aplicado). Reescrito para validar a regra real (em
  # vez de só apagar a cobertura): criar uma locação sem preencher NADA de
  # caução precisa funcionar normalmente.
  # ⚠️ Regra mudou em 18/nov/2026 (pedido do Cadu): a caução entra no contrato,
  # então sem valor de caução a locação NÃO é criada -- o sistema mostra o aviso
  # e cancela. (Antes, em 14/set/2026, a caução era opcional.)
  @sistemaCompleto
  Cenário: Criar locação sem preencher a caução - a locação NÃO é criada
    Quando clico no botão "Nova Locação"
    E preencho todos os campos obrigatórios
    E NÃO preencho o valor da caução
    E salvo a locação
    Então devo ver o aviso "Locação NÃO criada" listando "valor da caução"
    E nenhuma locação deve existir para esse inquilino

  # ✅ ATUALIZADO: Reflete nova estrutura de parcelas de caução
  @sistemaCompleto
  Cenário: Criar locação - Parcelamento de caução (3 parcelas)
    Quando clico no botão "Nova Locação"
    E preencho todos os campos obrigatórios
    E preencho o valor da caução com "6000.00"
    E marco a opção "Parcelar caução"
    E seleciono "3 parcelas"
    E preencho:
      | campo                           | valor      |
      | 1ª parcela - Valor              | 2000.00    |
      | 1ª parcela - Data Pagamento     | 01/08/2026 |
      | 2ª parcela - Valor              | 2000.00    |
      | 2ª parcela - Data Vencimento    | 01/09/2026 |
      | 3ª parcela - Valor              | 2000.00    |
      | 3ª parcela - Data Vencimento    | 01/10/2026 |
    E salvo a locação
    Então na aba "Cauções" da página Financeiro devo ver:
      | Parcela | Valor   | Data Vencimento | Data Pagamento | Status   |
      | 1/3     | 2000.00 | 01/08/2026      | 01/08/2026     | Pendente |
      | 2/3     | 2000.00 | 01/09/2026      | (vazio)        | Pendente |
      | 3/3     | 2000.00 | 01/10/2026      | (vazio)        | Pendente |

  # ⚠️ Corrigido em 16/set/2026 (regra confirmada pelo Cadu):
  #
  # 1) Faltavam "preencho o valor da caução" e o valor/vencimento da 2ª
  #    parcela. Sem eles, RentalFormDialog.tsx nem deixa salvar -- recusa com
  #    "Preencha o valor da 2ª parcela" (o botão Salvar nunca desabilita, só
  #    mostra o alerta e mantém o formulário aberto) -- e sem valor de
  #    caução preenchido (depositAmount = 0), o sistema nem tenta criar
  #    nenhuma parcela mesmo que o salvamento fosse adiante. Resultado real
  #    observado: 0 parcelas de caução para conferir.
  #
  # 2) O cenário (e o código por trás dele) supunha que preencher a "Data
  #    Pagamento *" da 1ª parcela já marcava ela como PAGA (payment_date
  #    preenchido). O Cadu confirmou que está errado: nenhuma parcela nasce
  #    paga -- a Data Pagamento normalmente é igual à Data Início do
  #    contrato, mas é só o VENCIMENTO; a parcela fica pendente, como
  #    qualquer outro recebimento, até alguém registrar o pagamento de
  #    verdade na tela de Recebimento de Caução. Renomeado e corrigido para
  #    refletir a regra real.
  @sistemaCompleto
  Cenário: Criar locação - Data Pagamento da 1ª parcela vira o vencimento, mas ela nasce pendente
    Quando clico no botão "Nova Locação"
    E preencho todos os campos obrigatórios
    E preencho o valor da caução com "3000.00"
    E marco a opção "Parcelar caução"
    E seleciono "2 parcelas"
    E preencho a "Data Pagamento" da 1ª parcela com "15/08/2026"
    E preencho:
      | campo                        | valor      |
      | 2ª parcela - Valor           | 1500.00    |
      | 2ª parcela - Data Vencimento | 15/09/2026 |
    E salvo a locação
    Então no banco de dados a parcela 1 deve ter:
      | campo        | valor      |
      | due_date     | 15/08/2026 |
      | payment_date | NULL       |
      | status       | pending    |
    E a parcela 2 deve ter:
      | campo        | valor      |
      | due_date     | (preenchido)|
      | payment_date | NULL       |

  # ⚠️ NOVO (31/ago/2026) — regressão do bug real em produção na locação
  # LEMOS APTO 06: "Renovar Contrato" avançava a data fim certinho, mas não
  # criava nenhum recebimento de aluguel até lá. Ver issue #59 no GitHub.
  @sistemaCompleto
  Cenário: Renovar contrato cria os recebimentos até a nova data fim
    Dado uma locação ativa cujo contrato está para vencer, com aluguel de "1500.00" e vencimento dia "15"
    Quando clico em "Renovar Contrato" dessa locação
    E confirmo a renovação
    Então a data fim da locação deve avançar 1 ano
    E deve existir um recebimento de aluguel pendente para cada mês até a nova data fim
    E o último recebimento deve ser proporcional aos dias até a nova data fim

  # ⚠️ NOVO (03/out/2026) — bug real em produção, JD. COLOMBO APTO 10 (#108):
  # renovado um contrato com a parcela regular do último mês ATRASADA,
  # setembro ficou sem cobrança e outubro ficou com duas. A parcela regular
  # tem que ficar onde está; só o proporcional e o Fim de Contrato da data
  # antiga saem e vão para a data fim nova.
  @sistemaCompleto
  Cenário: Renovar contrato mantém a parcela regular atrasada e move só o fim de contrato
    Dado uma locação vencida há poucos dias com a parcela regular do último mês atrasada e o fim de contrato programado
    Quando clico em "Renovar Contrato" dessa locação
    E confirmo a renovação
    Então a data fim da locação deve avançar 1 ano
    E a parcela regular do último mês deve continuar no mesmo vencimento, com o valor cheio
    E não deve sobrar proporcional nem Fim de Contrato na data fim antiga
    E deve existir um recebimento de aluguel pendente para cada mês até a nova data fim
    E o último recebimento deve ser proporcional aos dias até a nova data fim

  # ⚠️ NOVO (07/set/2026) — bug real relatado pelo Cadu, issue #91: quando a
  # data fim passava, o sistema encerrava a locação sozinho E a tela escondia
  # todos os botões de ação. Como o inquilino costuma responder com alguns
  # dias de atraso, a equipe ficava travada justamente na hora de agir.
  # Agora a locação continua "Ativa" (com aviso "Vencido") até alguém
  # decidir: Renovar ou Rescindir.
  @sistemaCompleto
  Cenário: Locação com a data fim vencida continua ativa e com os botões de ação
    Dado uma locação ativa cuja data fim já passou
    Quando abro a tela de Locações e procuro por essa locação
    Então o status dela deve aparecer como "Vencido"
    E os botões "Renovar Contrato", "Rescisão de Contrato" e "Excluir" devem estar disponíveis
    E o status dela no banco deve continuar "active"
    E o imóvel dela deve continuar "occupied"

  # ⚠️ NOVO (07/out/2026) -- bug relatado pelo Cadu: os botões de ação
  # sumiam da tela assim que a locação ficava "Encerrado" (rescindida de
  # verdade, não só vencida -- ver cenário acima), travando quem precisasse
  # editar a rescisão ou criar um Acordo de parcelamento (#119) pra cobrar o
  # débito dela. Os botões agora aparecem pra qualquer locação, qualquer que
  # seja o status.
  @sistemaCompleto
  Cenário: Locação Encerrada continua com os botões de ação disponíveis
    Dado uma locação já encerrada de verdade (rescindida)
    Quando procuro por essa locação encerrada na tela de Locações
    Então o status dela deve aparecer como "Encerrada"
    E todos os botões de ação da locação encerrada devem estar disponíveis

  # ✅ NOVO: Testa carregamento de parcelas ao visualizar locação
  #
  # ⚠️ Corrigido em 17/set/2026 (issue #99, esclarecido pelo Cadu): este
  # cenário esperava um campo "Código PIX" na tela e um formato de rótulo
  # ("1ª parcela - Valor") que nunca existiram em RentalFormDialog.tsx --
  # conferido com o Cadu: o campo PIX foi removido de propósito da tela há
  # algum tempo (continua existindo só como COLUNA no relatório de
  # Financeiro > Cauções, não no formulário da locação). O bloco real
  # "Informações do Caução" tem inputs simples (valor + data) por parcela,
  # sem rótulo "1ª parcela - X" e sem PIX nenhum -- ver
  # RentalFormDialog.tsx, ids rental-deposit-amount/rental-deposit-date/
  # depositInstallment2/depositInstallment2PaymentDate/depositInstallment3/
  # depositInstallment3PaymentDate. Reescrito para conferir os VALORES dos
  # campos de verdade (não texto solto na tela).
  @sistemaCompleto
  Cenário: Visualizar locação - Carregar dados de caução da tabela
    Dado que existe uma locação com caução parcelado em 3x:
      | Parcela | Valor   | Data Vencimento |
      | 1/3     | 2000.00 | 01/08/2026      |
      | 2/3     | 2000.00 | 01/09/2026      |
      | 3/3     | 2000.00 | 01/10/2026      |
    Quando abro a locação em modo "Visualizar"
    Então no formulário da locação devo ver os campos de caução:
      | campo                      | valor         |
      | rental-deposit-amount      | R$ 2.000,00   |
      | rental-deposit-date        | 2026-08-01    |
      | depositInstallment2        | R$ 2.000,00   |
      | depositInstallment2PaymentDate | 2026-09-01 |
      | depositInstallment3        | R$ 2.000,00   |
      | depositInstallment3PaymentDate | 2026-10-01 |

  # ⚠️ Corrigido em 07/out/2026 (issue #121, backlog "religar @quebrado"):
  # 1) o cenário abria "Nova Locação" e preenchia só os campos do caução --
  #    nunca escolhia Imóvel, Inquilino nem as datas, que são obrigatórios
  #    (RentalFormDialog.tsx exige Imóvel, Inquilino, Data Início e Dia de
  #    Vencimento) -- o formulário não tinha como ser gravado.
  # 2) o cenário também assumia que a "Data Pagamento" da parcela única já
  #    marcava ela como PAGA. Mesma regra real confirmada em "Criar locação
  #    - Data Pagamento da 1ª parcela vira o vencimento, mas ela nasce
  #    pendente": é só o VENCIMENTO -- a parcela nasce Pendente até alguém
  #    registrar o pagamento na tela de Recebimento de Caução.
  # 3) "na aba {string} devo ver:" não navega para /financial -- a aba
  #    Cauções só existe lá (financial.tsx), não na tela de Locações onde o
  #    cenário ainda estava depois de salvar. Troquei para o step que já
  #    navega e confere ("na aba {string} da página Financeiro devo ver:"),
  #    o mesmo usado em "Criar locação - Parcelamento de caução (3 parcelas)".
  @sistemaCompleto
  Cenário: Criar locação - Caução integral
    Quando clico no botão "Nova Locação"
    E preencho todos os campos obrigatórios
    E preencho o valor da caução com "5000.00"
    E NÃO marco a opção "Parcelar caução"
    E preencho a "Data Pagamento" com "01/08/2026"
    E salvo a locação
    Então a locação deve ser criada com sucesso
    E na aba "Cauções" da página Financeiro devo ver:
      | Parcela | Valor   | Data Vencimento | Data Pagamento | Status   |
      | 1/1     | 5000.00 | 01/08/2026      | (vazio)         | Pendente |

  @smoke
  Cenário: Criar locação - Garagem opcional
    Quando clico no botão "Nova Locação"
    E marco a opção "Possui garagem"
    Então devo ver o campo "Valor da garagem"
    E devo poder preencher o valor

  @sistemaCompleto
  # ⚠️ Reescrito em 15/set/2026 (issue #99, confirmado pelo CI run
  # 34928289217 + regra real explicada pelo Cadu): o cenário original
  # esperava que marcar "Corretor Parceiro?" abrisse campos "Nome do
  # corretor" e "Taxa (%)" no PRÓPRIO formulário de Locação -- isso nunca
  # existiu (RentalFormDialog.tsx só tem o checkbox, sem esses campos).
  # A regra real (confirmada pelo Cadu, 14/set/2026): o checkbox só marca
  # a locação como tendo corretor parceiro; o VALOR da comissão é
  # lançado depois, direto na tabela de Financeiro > Cauções, coluna
  # "Valor Parceiro" -- já coberto em 10-caucoes.feature ("Editar
  # comissão de corretor parceiro inline"). Aqui o cenário passa a
  # validar só o que o formulário de Locação realmente faz: marcar o
  # sinalizador no banco.
  Cenário: Criar locação - Corretor parceiro
    Quando clico no botão "Nova Locação"
    E preencho todos os campos obrigatórios
    E preencho o valor da caução com "5000.00"
    E NÃO marco a opção "Parcelar caução"
    E preencho a "Data Pagamento" com "01/08/2026"
    E marco a opção "Corretor parceiro"
    E salvo a locação
    Então a locação deve ser criada com sucesso
    E a locação criada tem corretor parceiro marcado

  # ⚠️ Corrigido em 07/out/2026 (issue #121, backlog "religar @quebrado"):
  # 1) "Quando crio uma locação com:" (esta tabela, com colunas
  #    Imóvel/Inquilino) batia no step de deposits.steps.ts, que cria a
  #    locação DIRETO NO BANCO -- sem passar pela tela. É a TELA
  #    (RentalFormDialog.tsx -> rentalService.create()) quem gera os 12
  #    recebimentos de aluguel; um insert direto no banco não gera nenhum.
  # 2) O dropdown de Imóvel do formulário (RentalFormDialog.tsx) nunca
  #    mostra o "property_identifier" (ex.: "IMO-001") -- só Local +
  #    Complemento + valor. Não tinha como selecionar "IMO-001" pelo texto
  #    como o cenário tentava.
  # 3) "devem ser criados 12 pagamentos" contava TODAS as linhas da tabela
  #    de Recebimentos, sem filtrar por esta locação -- nunca bateria num
  #    banco de DEV compartilhado com outros cenários.
  # Reescrito reaproveitando "que crio uma locação com:" (já usado pelos
  # cenários "Pagamento proporcional...", 8-pagamentos-calculos.feature),
  # que cria o imóvel/inquilino de teste com marca [E2E] única e cria a
  # locação de verdade PELA TELA. As 3 asserções passam a olhar só os
  # recebimentos desta locação (via this.tenantName), ignorando a parcela
  # de caução -- mesma convenção já usada em "devo ver N recebimento".
  # ⚠️ Corrigido em 16/out/2026 (CI runs #106 e #107): "Data início" 01/01 e
  # "Data fim" 31/12 nao caem no "Dia vencimento" 10 -- isso aciona DUAS
  # regras proporcionais intencionais (nao sao bugs), em calculateFirstInstallment()
  # e na ETAPA 4 (issue #108) de paymentService.ts.
  #
  # Tentativa 1 (run #106->#107) trocou para 10/01/2026 -> 10/12/2026 (ambas
  # no dia 10), mas ISSO AINDA FALHOU, porque a regra real de
  # calculateFirstInstallment() quando dia_inicio === dia_vencimento NAO é
  # "parcela 1 no mesmo mês" -- é "parcela 1 cheia, mas no MES SEGUINTE"
  # (quem muda de imóvel no dia do vencimento só paga o 1º mês completo
  # um mês depois, já tendo morado o mês inteiro). Com início 10/01, a
  # parcela 1 vencia 10/02, e fim 10/12 ficava 1 parcela ANTES do fim real
  # do ciclo de 12 parcelas -- sobravam só 11 regulares + 1 de rescisão.
  #
  # Tentativa 2 (esta): manter início 10/01/2026 (parcela 1 vence 10/02/2026,
  # cheia) e mover o fim para 10/01/2027 -- exatamente a data de vencimento
  # da 12ª parcela (Fev/26 a Jan/27) -- para diasFinais=0 e nenhuma
  # ETAPA 4 extra. Resultado esperado: 12 parcelas CHEIAS de 2500.00,
  # todas vencendo no dia 10 (Fev/2026 a Jan/2027).
  @sistemaCompleto
  Cenário: Criar locação - Gerar pagamentos automaticamente
    Dado que crio uma locação com:
      | campo          | valor      |
      | Data início    | 10/01/2026 |
      | Data fim       | 10/01/2027 |
      | Dia vencimento | 10         |
      | Aluguel        | 2500.00    |
    Então devem ser criados 12 pagamentos
    E cada pagamento deve ter valor de "2500.00"
    E todos os pagamentos devem vencer no dia 10

  # ⚠️ REESCRITOS em 09/set/2026 (issue #95).
  #
  # Os dois cenários mandavam "alterar o valor do aluguel" dentro do
  # formulário de Locação -- e esse campo NÃO EXISTE lá. Conferido em
  # RentalFormDialog.tsx: o valor do aluguel é só EXIBIDO
  # (`formatCurrency(selectedProperty?.value)`), porque ele pertence ao
  # cadastro do IMÓVEL, não ao da locação.
  #
  # O caminho real (confirmado em rentalService.update -- a variável
  # `rentPaymentsChanged` compara `rental.value` com `oldRental.monthlyRent`)
  # é: muda-se o valor do IMÓVEL e depois basta abrir a locação e SALVAR,
  # mesmo sem mexer em mais nada -- os recebimentos são ressincronizados
  # com o valor novo. É a regra que o Cadu lembrava "mais ou menos"; agora
  # está confirmada no código e protegida por estes cenários.
  # ⚠️ Corrigido em 16/set/2026: faltava a própria precondição -- o cenário
  # nunca criava nenhum recebimento antes de editar a locação, e
  # `DatabaseHelper.createRental` (usado por "existe uma locação ativa") não
  # gera a tabela `payments` sozinho. Resultado real observado no CI:
  # "a locação não tem nenhum recebimento pendente para conferir -- o
  # cenário não provou nada". Adicionado um recebimento pendente futuro de
  # verdade para o cenário ter o que conferir.
  # ⚠️ 05/out/2026 (CI run #92): o último passo exige um recebimento PAGO para
  # provar que ele não é reajustado -- mas o preparo nunca criava nenhum.
  # Falha do TESTE, não do sistema. Adicionado o pagamento pago de jan/2026.
  @sistemaCompleto
  Cenário: Editar locação - Atualizar valor do aluguel
    Dado que existe uma locação ativa
    E o pagamento de Janeiro/2026 está "Pago" com valor de "2500.00"
    E existe um recebimento pendente para o mês que vem com valor de "2500.00"
    Quando o valor do imóvel dessa locação muda para "2800.00"
    E edito a locação
    E salvo as alterações
    Então os pagamentos futuros devem ser atualizados para "2800.00"
    E os pagamentos já pagos devem manter o valor original

  # Issue #173 (Cadu, 09/dez/2026): LEMOS APTO 05 (encerrada, aluguel 1.500)
  # abria mostrando 1.600 -- o valor ATUAL do imóvel -- no combo e no bloco
  # verde, e salvar pelo Editar regravava o aluguel e reativava a locação.
  # Locação encerrada é uma foto do momento em que foi encerrada.
  @sistemaCompleto
  Cenário: Locação encerrada mantém o próprio valor quando o imóvel muda de valor
    Dado que existe uma locação encerrada com aluguel de "1500.00"
    Quando o valor do imóvel dessa locação muda para "1600.00"
    E abro a locação encerrada do cenário
    Então o combo do imóvel da locação mostra "R$ 1.500,00"
    E o bloco verde da locação mostra aluguel "R$ 1.500,00" e total "R$ 1.500,00"
    Quando clico em Editar e salvo a locação encerrada sem mudar nada
    Então no banco a locação continua encerrada com aluguel de "1500.00"

  # ⚠️ 29/set/2026 — ficou vermelho por culpa do SISTEMA (issue #113): a tela
  # de Recebimentos só recebia as 1.000 linhas de vencimento mais recente e o
  # recebimento pago de Janeiro/2026 nunca aparecia. Corrigido em 05/out/2026
  # (usePayments busca em páginas até acabar).
  # ⚠️ 06/out/2026 (CI #93) — com a linha finalmente achada, o cenário parou
  # no passo seguinte: ele conferia blocos que NÃO existem nas telas
  # ("Informações do Contrato" com "Valor do Aluguel/Garagem/Total" dentro do
  # recibo). Foi escrito contra uma tela imaginada. Reescrito contra as telas
  # reais: o RECIBO do pago mostra os "Valores" que foram pagos (o retrato da
  # época) e o recebimento PENDENTE do mês que vem mostra, na "Formação de
  # Valores", o valor novo (aluguel 2.800,00 + garagem 400,00).
  @sistemaCompleto
  Cenário: Editar locação - Preservar snapshot em pagamentos pagos
    Dado que existe uma locação ativa com aluguel de "2500.00"
    E o pagamento de Janeiro/2026 está "Pago" com valor de "2500.00"
    E existe um recebimento pendente para o mês que vem com valor de "2500.00"
    Quando o valor do imóvel dessa locação muda para "2800.00"
    E edito a locação
    E altero a garagem para "400.00"
    E salvo as alterações
    E visualizo o recibo do pagamento de Janeiro/2026
    Então o recibo aberto mostra nos valores:
      | descrição | valor    |
      | Aluguel   | 2.500,00 |
    E o recibo aberto não mostra a linha "Garagem"
    E o recibo aberto mostra o total "2.500,00"
    Quando abro o recebimento pendente do mês que vem dessa locação
    Então a Formação de Valores do recebimento aberto mostra:
      | descrição | valor    |
      | Aluguel   | 2.800,00 |
      | Garagem   | 400,00   |

  # ⚠️ CORRIGIDO em 12/set/2026 (issue #99, cluster "bug no teste"): este
  # cenário tentava alterar o valor do aluguel DENTRO do formulário de
  # Locação ("E altero o valor do aluguel para..."), campo que não existe
  # ali -- o valor pertence ao cadastro do IMÓVEL (mesmo motivo já
  # documentado acima, nos cenários "Atualizar valor do aluguel" e
  # "Preservar snapshot em pagamentos pagos"). O Playwright falhava com
  # "Element is not an <input>...". Ajustado para o mesmo padrão correto
  # dos dois cenários irmãos: muda o valor no imóvel primeiro, depois abre
  # e salva a locação.
  #
  # ⚠️ REESCRITO em 16/set/2026 (regra confirmada pelo Cadu): usava meses
  # fixos no calendário (Novembro/2025, Dezembro/2025, Março/2026) e um
  # "edito a locação em 15/02/2026" que só servia pra dizer ao TESTE qual
  # data considerar "hoje" -- o sistema de verdade nunca soube dessa data
  # falsa (sempre usa a data real do relógio). Isso deu errado no CI de
  # 16/set/2026: rodando em setembro/2026, março/2026 já é passado há
  # meses, então o sistema (corretamente) NÃO atualizou aquele mês -- mas o
  # cenário, escrito meses atrás, ainda esperava que fosse atualizado.
  # Trocado por meses relativos ao dia em que o teste roda, pra nunca mais
  # "vencer": 2 meses atrás (deve ficar como estava), mês atual e 2 meses no
  # futuro (devem ganhar o valor novo) -- exatamente a regra do Cadu:
  # "os recebimentos do mês presente e os futuros devem receber o valor
  # atualizado", nunca os de meses passados.
  @sistemaCompleto
  Cenário: Editar locação - Não atualizar pagamentos passados pendentes
    Dado que existe uma locação ativa com aluguel de "2500.00"
    E existe um recebimento pendente de 2 meses atrás com valor de "2500.00"
    E existe um recebimento pendente do mês atual com valor de "2500.00"
    E existe um recebimento pendente daqui a 2 meses com valor de "2500.00"
    Quando o valor do imóvel dessa locação muda para "2800.00"
    E edito a locação
    E salvo as alterações
    Então o recebimento de 2 meses atrás deve manter "2500.00"
    E o recebimento do mês atual deve ser atualizado para "2800.00"
    E o recebimento de 2 meses no futuro deve ser atualizado para "2800.00"

  # ✅ NOVO (bug corrigido 21/ago/2026): quando a data de início é
  # corrigida DEPOIS que a parcela do mês já tinha sido criada, o valor
  # dessa parcela precisa ser recalculado — antes ficava "preso" no valor
  # de mês cheio, mesmo quando a nova data tornava a parcela proporcional.
  @sistemaCompleto
  Cenário: Editar locação - Corrigir data de início recalcula parcela já criada
    Dado que existe uma locação ativa com aluguel de "2500.00"
    E o dia de vencimento é "20"
    E o pagamento de referência Junho/2026 está "Pendente" com valor de "2500.00"
    Quando edito a locação
    E altero a data de início para "18/06/2026"
    E salvo as alterações
    Então o pagamento de referência Junho/2026 deve ser atualizado para "166.67"

  # ⚠️ Corrigido em 07/out/2026 (issue #121, backlog "religar @quebrado"):
  # 1) "que existe uma locação com:" criava a locação DIRETO NO BANCO, sem
  #    passar pela tela. O Comprovante de Contrato (RentalContract.tsx) só
  #    aparece automaticamente logo depois que uma locação é criada PELO
  #    FORMULÁRIO (RentalFormDialog.tsx) -- não existe (e nunca existiu)
  #    nenhum botão "Ver Contrato"/"Comprovante" para reabrir isso numa
  #    locação já existente (conferido em rentals.tsx: o único botão com
  #    ícone de documento na lista é "Histórico de Pagamentos", outra
  #    tela). "visualizo o Comprovante de Contrato de Locação" procurava
  #    um botão que nunca existiu.
  # 2) "que existe uma locação com:" passou a criar de verdade, pela tela
  #    -- e o Comprovante já abre sozinho ao salvar, então não precisa (e
  #    não dá mais) clicar em nenhum botão para "visualizá-lo": o passo
  #    "Quando visualizo..." foi removido daqui.
  # ⚠️ 18/nov/2026: depois de salvar, o sistema agora abre o CONTRATO de verdade
  #    (ContratoLocacaoDialog), não mais o antigo "Comprovante" (RentalContract.tsx)
  #    que mostrava "Valor Total". Este cenário conferia aquele comprovante;
  #    precisa ser reescrito para conferir a soma aluguel + garagem em outro
  #    lugar (resumo verde do formulário, antes de salvar).
  # ⚠️ 28/nov/2026 (#121): reescrito -- confere a soma no card da locação na lista.
  @sistemaCompleto
  Cenário: Locação com garagem - valor do card soma aluguel e garagem
    Dado que existe uma locação com:
      | campo          | valor   |
      | Aluguel        | 1500.00 |
      | Garagem        | 400.00  |
    Então o card da locação na lista deve mostrar "1900.00" como valor do aluguel

  # ⚠️ Corrigido em 13/set/2026 (issue #99, cluster "Locações") -- 2 causas:
  # 1) não existe (e nunca existiu) botão "Encerrar Locação" na tela -- o
  #    botão real (rentals.tsx) chama-se "Rescisão de Contrato" (ícone X,
  #    abre RentalTerminationDialog.tsx, onde vive o campo de data
  #    #termination-date que o próximo passo já preenche).
  # 2) mesmo corrigindo o nome, a locação do cenário é criada DIRETO NO
  #    BANCO depois que "/rentals" já tinha carregado (Contexto) -- a lista
  #    em tela nunca via a locação nova, então o clique caía fora (ou pegava
  #    outra linha). Precisa recarregar a lista antes de agir nela, mesmo
  #    padrão já usado em outros cenários que criam dado direto no banco.
  @sistemaCompleto
  Cenário: Encerrar locação antecipadamente
    Dado que existe uma locação ativa com término em "31/12/2026"
    Quando volto para a lista de locações
    E clico em "Rescisão de Contrato"
    E preencho a data de encerramento com "30/06/2026"
    E confirmo o encerramento
    Então a data de término deve ser atualizada para "30/06/2026"
    E os pagamentos após "30/06/2026" devem ser cancelados
    E o imóvel deve ficar "Disponível"

  # Issue #146 -- troca do DIA DE VENCIMENTO (regra do Cadu, 3/dez/2026). Os dias entre o vencimento
  # antigo e o novo viram COBRANÇA (dia mais tarde) ou DESCONTO (dia mais cedo) no recebimento do MÊS
  # ATUAL; se ele já foi pago, no mês seguinte. Meses passados em aberto não mudam. O teste fixa o
  # "hoje" do navegador em 2020 e usa aluguel de 3.000,00 (100,00 por dia).

  @sistemaCompleto
  Cenário: 1 - Dia mais tarde: o recebimento atrasado do mês atual recebe a cobrança dos dias
    Dado que hoje no sistema é "2020-03-10"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "5", de "2020-01-01" até "2020-12-31"
    E o recebimento de "2020-03" está "atrasado" e vence em "2020-03-05"
    E o recebimento de "2020-04" está "pendente" e vence em "2020-04-05"
    Quando edito a locação
    E altero o dia de vencimento da locação para "15"
    E salvo as alterações
    Então o recebimento de "2020-03" deve passar a vencer em "2020-03-15"
    E o recebimento de "2020-03" deve ter valor esperado de "4000.00"
    E o recebimento de "2020-03" deve ter a linha "Aluguel - 10 dias a mais (vencimento mudou de 05/03 para 15/03)" de "1000.00"
    E o recebimento de "2020-04" deve passar a vencer em "2020-04-15"
    E o recebimento de "2020-04" não deve ter nenhuma linha de mudança de vencimento
    E o log de auditoria deve ter 1 registro da locação e no máximo 1 por recebimento, sem repetidos nem registros desnecessários

  @sistemaCompleto
  Cenário: 2 - Dia mais tarde com 3 meses atrasados: a cobrança vai para o mês atual e os atrasados não mudam
    Dado que hoje no sistema é "2020-03-10"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "5", de "2019-10-01" até "2020-12-31"
    E o recebimento de "2019-12" está "atrasado" e vence em "2019-12-05"
    E o recebimento de "2020-01" está "atrasado" e vence em "2020-01-05"
    E o recebimento de "2020-02" está "atrasado" e vence em "2020-02-05"
    E o recebimento de "2020-03" está "atrasado" e vence em "2020-03-05"
    Quando edito a locação
    E altero o dia de vencimento da locação para "15"
    E salvo as alterações
    Então o recebimento de "2020-03" deve passar a vencer em "2020-03-15"
    E o recebimento de "2020-03" deve ter a linha "Aluguel - 10 dias a mais (vencimento mudou de 05/03 para 15/03)" de "1000.00"
    E o recebimento de "2019-12" deve continuar vencendo em "2019-12-05"
    E o recebimento de "2020-01" deve continuar vencendo em "2020-01-05"
    E o recebimento de "2020-02" deve continuar vencendo em "2020-02-05"
    E o recebimento de "2020-02" não deve ter nenhuma linha de mudança de vencimento

  @sistemaCompleto
  Cenário: 3 - Dia mais tarde com o mês atual já pago: a cobrança vai para o mês seguinte
    Dado que hoje no sistema é "2020-03-10"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "5", de "2020-01-01" até "2020-12-31"
    E o recebimento de "2020-03" está "pago" e vence em "2020-03-05"
    E o recebimento de "2020-04" está "pendente" e vence em "2020-04-05"
    Quando edito a locação
    E altero o dia de vencimento da locação para "15"
    E salvo as alterações
    Então o recebimento de "2020-04" deve passar a vencer em "2020-04-15"
    E o recebimento de "2020-04" deve ter valor esperado de "4000.00"
    E o recebimento de "2020-04" deve ter a linha "Aluguel - 10 dias a mais (vencimento mudou de 05/04 para 15/04)" de "1000.00"
    E o recebimento de "2020-03" deve continuar vencendo em "2020-03-05"
    E o recebimento de "2020-03" não deve ter nenhuma linha de mudança de vencimento

  @sistemaCompleto
  Cenário: 4 - Dia mais cedo: o recebimento do mês atual recebe o desconto dos dias já pagos
    Dado que hoje no sistema é "2020-03-05"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "15", de "2020-01-01" até "2020-12-31"
    E o recebimento de "2020-03" está "pendente" e vence em "2020-03-15"
    E o recebimento de "2020-04" está "pendente" e vence em "2020-04-15"
    Quando edito a locação
    E altero o dia de vencimento da locação para "1"
    E salvo as alterações
    Então o recebimento de "2020-03" deve passar a vencer em "2020-03-01"
    E o recebimento de "2020-03" deve ter valor esperado de "1600.00"
    E o recebimento de "2020-03" deve ter a linha "Desconto do aluguel - 14 dias já pagos (vencimento mudou de 15/03 para 01/03)" de "-1400.00"
    E o recebimento de "2020-04" deve passar a vencer em "2020-04-01"
    E o recebimento de "2020-04" não deve ter nenhuma linha de mudança de vencimento

  @sistemaCompleto
  Cenário: 5 - Dia mais cedo com 3 meses atrasados: o desconto vai para o mês atual e os atrasados não mudam
    Dado que hoje no sistema é "2020-03-05"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "15", de "2019-10-01" até "2020-12-31"
    E o recebimento de "2019-12" está "atrasado" e vence em "2019-12-15"
    E o recebimento de "2020-01" está "atrasado" e vence em "2020-01-15"
    E o recebimento de "2020-02" está "atrasado" e vence em "2020-02-15"
    E o recebimento de "2020-03" está "pendente" e vence em "2020-03-15"
    Quando edito a locação
    E altero o dia de vencimento da locação para "1"
    E salvo as alterações
    Então o recebimento de "2020-03" deve passar a vencer em "2020-03-01"
    E o recebimento de "2020-03" deve ter a linha "Desconto do aluguel - 14 dias já pagos (vencimento mudou de 15/03 para 01/03)" de "-1400.00"
    E o recebimento de "2019-12" deve continuar vencendo em "2019-12-15"
    E o recebimento de "2020-01" deve continuar vencendo em "2020-01-15"
    E o recebimento de "2020-02" deve continuar vencendo em "2020-02-15"
    E o recebimento de "2020-02" não deve ter nenhuma linha de mudança de vencimento

  @sistemaCompleto
  Cenário: 6 - Dia mais cedo com o mês atual já pago: o desconto vai para o mês seguinte
    Dado que hoje no sistema é "2020-03-05"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "15", de "2020-01-01" até "2020-12-31"
    E o recebimento de "2020-03" está "pago" e vence em "2020-03-15"
    E o recebimento de "2020-04" está "pendente" e vence em "2020-04-15"
    Quando edito a locação
    E altero o dia de vencimento da locação para "1"
    E salvo as alterações
    Então o recebimento de "2020-04" deve passar a vencer em "2020-04-01"
    E o recebimento de "2020-04" deve ter valor esperado de "1600.00"
    E o recebimento de "2020-04" deve ter a linha "Desconto do aluguel - 14 dias já pagos (vencimento mudou de 15/04 para 01/04)" de "-1400.00"
    E o recebimento de "2020-03" deve continuar vencendo em "2020-03-15"
    E o recebimento de "2020-03" não deve ter nenhuma linha de mudança de vencimento

  @sistemaCompleto
  Cenário: 7 - Mês atual e o seguinte já pagos: a cobrança vai para o primeiro mês em aberto
    Dado que hoje no sistema é "2020-03-10"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "5", de "2020-01-01" até "2020-12-31"
    E o recebimento de "2020-03" está "pago" e vence em "2020-03-05"
    E o recebimento de "2020-04" está "pago" e vence em "2020-04-05"
    E o recebimento de "2020-05" está "pendente" e vence em "2020-05-05"
    Quando edito a locação
    E altero o dia de vencimento da locação para "15"
    E salvo as alterações
    Então o recebimento de "2020-05" deve passar a vencer em "2020-05-15"
    E o recebimento de "2020-05" deve ter a linha "Aluguel - 10 dias a mais (vencimento mudou de 05/05 para 15/05)" de "1000.00"
    E o recebimento de "2020-04" não deve ter nenhuma linha de mudança de vencimento

  # Fim de contrato: o último trecho (último vencimento regular e proporcional final) é refeito com o dia novo.

  @sistemaCompleto
  Cenário: 8 - O proporcional de fim de contrato é refeito com o dia novo
    Dado que hoje no sistema é "2020-05-10"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "5", de "2020-01-01" até "2020-06-20"
    E o recebimento de "2020-05" está "atrasado" e vence em "2020-05-05"
    E o recebimento de "2020-06" está "pendente" e vence em "2020-06-05"
    E o contrato termina em "2020-06-20" com o proporcional de "15" dias já cobrado
    Quando edito a locação
    E altero o dia de vencimento da locação para "15"
    E salvo as alterações
    Então o recebimento de "2020-06" deve passar a vencer em "2020-06-15"
    E o proporcional de fim de contrato deve passar a ser de "500.00"
    E o log de auditoria não deve ter nenhuma exclusão de recebimento dessa locação

  @sistemaCompleto
  Cenário: 9 - Se o último vencimento deixa de caber no contrato, sai o valor cheio e fica só o proporcional
    Dado que hoje no sistema é "2020-05-10"
    E que existe uma locação com aluguel de "3000.00", vencimento no dia "5", de "2020-01-01" até "2020-06-20"
    E o recebimento de "2020-05" está "atrasado" e vence em "2020-05-05"
    E o recebimento de "2020-06" está "pendente" e vence em "2020-06-05"
    E o contrato termina em "2020-06-20" com o proporcional de "15" dias já cobrado
    Quando edito a locação
    E altero o dia de vencimento da locação para "25"
    E salvo as alterações
    Então não deve existir recebimento regular de "2020-06"
    E o proporcional de fim de contrato deve passar a ser de "2600.00"
