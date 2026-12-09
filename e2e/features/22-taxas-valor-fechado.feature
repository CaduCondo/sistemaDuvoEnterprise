# language: pt
@financeiro @taxaValorFechado
Funcionalidade: Taxas Adm e Ger em valor fechado mensal (#172)
  Como Cadu
  Quero que, a partir de janeiro de 2027, as taxas sejam valores fechados por mês
  Para que o líquido desconte R$ 10.000,00 (Adm) e R$ 4.000,00 (Ger) e continue claro de onde sai

  # Pedido do Cadu (09/dez/2026). Os cenários mudam a configuração geral do
  # sistema (tabela configs): a configuração de antes é guardada no começo e
  # devolvida no fim de cada cenário. Meses usados: Junho e Julho/2030, que
  # nenhum outro cenário usa (o filtro de ano vai só até 2030, e os
  # recebimentos de teste só são apagados no fim da rodada).

  Contexto:
    Dado que fiz login como "admin"

  @sistemaCompleto
  Cenário: Mês a partir do início usa o valor fechado, sem olhar o recebido
    Dado que as taxas estão em valor fechado de "10000.00" na Adm e "4000.00" na Ger a partir de "Julho/2030"
    E que existe um local com um recebimento PAGO de "1000.00" em "Julho/2030"
    Quando abro o Financeiro em "Julho/2030" filtrado por esse local
    Então o card "Taxa Adm" deve mostrar "10000.00"
    E o card "Taxa Ger" deve mostrar "4000.00"

  @sistemaCompleto
  Cenário: Mês antes do início continua em porcentagem
    Dado que as taxas estão em valor fechado de "10000.00" na Adm e "4000.00" na Ger a partir de "Julho/2030"
    E que existe um local com um recebimento PAGO de "1000.00" em "Junho/2030"
    Quando abro o Financeiro em "Junho/2030" filtrado por esse local
    Então o card "Taxa Adm" deve mostrar "50.00"
    E o card "Taxa Ger" deve mostrar "30.00"

  @sistemaCompleto
  Cenário: Escolher "Valor fechado" em Configurações grava os valores e o mês de início
    Dado que guardei a configuração das taxas
    Quando abro Configurações na aba de taxas
    E escolho "Valor fechado" com Adm "1000000", Ger "400000" a partir de "2030-07"
    E salvo as taxas
    Então a configuração das taxas no banco deve ser valor fechado de "10000.00" e "4000.00" a partir de "2030-07-01"
