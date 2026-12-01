# language: pt
@permissoesFinanceiro
Funcionalidade: Perfil financeiro vê só os Locais liberados para ele
  Como dono do sistema
  Quero que um usuário financeiro enxergue o dinheiro só dos Locais que liberei para ele
  Para não mostrar valores de outros Locais a quem não deve ver

  # Issue #148: com NENHUM local liberado, a tela Financeiro mostrava o dinheiro de TODOS os locais
  # (lista vazia era tratada como "sem restrição"). O Painel já fazia certo (mostrava zero).
  @sistemaCompleto @financeiroPorLocal
  Cenário: Financeiro sem nenhum local liberado não vê dinheiro de nenhum local (#148)
    Dado que existe um local com um recebimento PAGO de "1000.00" em "Janeiro/2030"
    E o usuário financeiro de teste não tem nenhum local liberado
    E que fiz login como "financeiro"
    Quando abro o Financeiro em "Janeiro/2030" sem filtro de local
    Então o card "Receita Bruta" deve mostrar "0.00"

  @sistemaCompleto @financeiroPorLocal
  Cenário: Financeiro com um local liberado vê só o dinheiro desse local (#148)
    Dado que existe um local com um recebimento PAGO de "1000.00" em "Janeiro/2030"
    E guardo esse local como o local liberado ao financeiro
    E que existe um local com um recebimento PAGO de "700.00" em "Janeiro/2030"
    E o usuário financeiro de teste só tem o local guardado liberado
    E que fiz login como "financeiro"
    Quando abro o Financeiro em "Janeiro/2030" sem filtro de local
    Então o card "Receita Bruta" deve mostrar "1000.00"
