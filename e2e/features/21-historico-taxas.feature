# language: pt
@financeiro @historicoTaxas
Funcionalidade: Histórico anual de pagamento das Taxas Adm e Ger (#156)
  Como Débora ou Cadu
  Quero registrar quanto de Taxa Adm e de Taxa Ger foi pago em cada mês
  Para comparar com o que o sistema calcula hoje (que muda com pagamentos atrasados)

  # Pedido do Cadu (06 e 07/dez/2026). Só pessoas liberadas (Débora e Cadu)
  # abrem o histórico; nos testes, libera-se o usuário de TESTE admin. Os
  # cenários usam só o ano 2030 (isolado); o histórico de 2030 é apagado antes
  # e depois de cada cenário.

  @sistemaCompleto
  Cenário: Clicar no card Taxa Adm abre o histórico no ano atual
    Dado que o usuário de teste "admin" está liberado para ver o histórico das taxas
    E que fiz login como "admin"
    E que estou na página "/financial"
    Quando clico no card "Taxa Adm" do Financeiro
    Então o título do histórico deve ser "Histórico de pagamento — Taxa de Administração"
    E a janela do histórico mostra o ano atual e os 12 meses

  @sistemaCompleto
  Cenário: Valores pagos ficam gravados, somam no total e mostram a diferença para o sistema
    Dado que o usuário de teste "admin" está liberado para ver o histórico das taxas
    E que fiz login como "admin"
    E que estou na página "/financial"
    Quando abro o histórico da "Taxa Adm" no ano "2030"
    E preencho "Janeiro" do histórico com "7000,00"
    E preencho "Fevereiro" do histórico com "8362,57"
    E salvo o histórico
    E fecho e abro de novo o histórico da "Taxa Adm" no ano "2030"
    Então "Janeiro" do histórico deve mostrar "R$ 7.000,00"
    E "Fevereiro" do histórico deve mostrar "R$ 8.362,57"
    E o total do histórico deve mostrar "R$ 15.362,57"
    E ao lado de "Janeiro" a diferença deve ser o "Sistema hoje" menos o valor pago

  @sistemaCompleto
  Cenário: Taxa Ger tem histórico separado da Taxa Adm
    Dado que o usuário de teste "admin" está liberado para ver o histórico das taxas
    E que fiz login como "admin"
    E que estou na página "/financial"
    Quando abro o histórico da "Taxa Adm" no ano "2030"
    E preencho "Março" do histórico com "1000,00"
    E salvo o histórico
    E fecho e abro de novo o histórico da "Taxa Ger" no ano "2030"
    Então o título do histórico deve ser "Histórico de pagamento — Taxa de Gerenciamento"
    E "Março" do histórico deve mostrar ""
    E o total do histórico deve mostrar "R$ 0,00"

  @sistemaCompleto
  Cenário: Quem não foi liberado não abre o histórico
    Dado que fiz login como "broker"
    E que estou na página "/financial"
    Então clicar no card "Taxa Adm" não abre o histórico
    E a rota do histórico das taxas deve recusar esse usuário
