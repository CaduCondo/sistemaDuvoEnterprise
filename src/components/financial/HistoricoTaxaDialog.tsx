import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { formatCurrency, formatCurrencyInput, parseCurrency } from "@/lib/masks";
import { MESES_DO_ANO, diferencaParaOSistema, totalDoAno, type TipoTaxa } from "@/lib/historicoTaxas";
import { buscarHistoricoTaxa, salvarHistoricoTaxa } from "@/services/feeHistoryService";
import { useAlert } from "@/contexts/AlertContext";

/**
 * Histórico anual de pagamento das Taxas Adm e Ger (issue #156).
 *
 * Abre ao clicar no card "Taxa Adm" ou "Taxa Ger" (Financeiro > Recebimentos).
 * Mostra, para o ano escolhido, quanto foi pago de taxa em cada mês (editável)
 * e, em letra menor, quanto o sistema calcula hoje e a diferença -- informação
 * "viva", que muda quando entram pagamentos atrasados ou correções.
 */

const TITULOS: Record<TipoTaxa, string> = {
  admin: "Taxa de Administração",
  management: "Taxa de Gerenciamento",
};

interface Props {
  tipo: TipoTaxa | null;
  onClose: () => void;
}

function anosDisponiveis(anoAtual: number): number[] {
  const anos: number[] = [];
  // Até 5 anos à frente: permite registrar com antecedência e dá aos testes
  // automáticos um ano isolado (2030), sem tocar em dado real.
  for (let a = anoAtual + 5; a >= 2020; a--) anos.push(a);
  return anos;
}

function paraCampo(valor: number | null): string {
  return valor === null ? "" : formatCurrency(valor);
}

export function HistoricoTaxaDialog({ tipo, onClose }: Props) {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [campos, setCampos] = useState<string[]>(Array(12).fill(""));
  const [sistemaHoje, setSistemaHoje] = useState<number[]>(Array(12).fill(0));
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  // Ano cujos valores estão na tela (só muda quando a resposta daquele ano chega).
  const [anoCarregado, setAnoCarregado] = useState<number | null>(null);
  // Troca rápida de ano: a resposta de um pedido antigo pode chegar DEPOIS da
  // do novo e sobrescrever a tela com o ano errado. Só vale a do último pedido.
  const pedidoAtual = useRef(0);
  const { showAlert } = useAlert();

  // Toda vez que abre, volta para o ano atual (pedido do Cadu: "de padrão já
  // vir selecionado o ano atual").
  useEffect(() => {
    if (tipo) setAno(anoAtual);
  }, [tipo, anoAtual]);

  const carregar = useCallback(async () => {
    if (!tipo) return;
    const meuPedido = ++pedidoAtual.current;
    setCarregando(true);
    setAnoCarregado(null);
    try {
      const dados = await buscarHistoricoTaxa(tipo, ano);
      if (meuPedido !== pedidoAtual.current) return;
      setCampos(dados.pagos.map(paraCampo));
      setSistemaHoje(dados.sistemaHoje);
      setAlterado(false);
      setAnoCarregado(ano);
    } catch (erro: any) {
      if (meuPedido !== pedidoAtual.current) return;
      showAlert({ title: "Erro", description: erro?.message || "Não foi possível carregar o histórico.", type: "error" });
    } finally {
      if (meuPedido === pedidoAtual.current) setCarregando(false);
    }
  }, [tipo, ano, showAlert]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const pagos = useMemo(() => campos.map((c) => (c.trim() === "" ? null : parseCurrency(c))), [campos]);
  const totalPago = totalDoAno(pagos);
  const totalSistema = totalDoAno(sistemaHoje);
  // Diferença do total = soma das diferenças só dos meses preenchidos (mês sem
  // valor pago não tem com o que comparar).
  const difTotal = totalDoAno(pagos.map((p, i) => diferencaParaOSistema(p, sistemaHoje[i] ?? 0)));
  const algumPago = pagos.some((p) => p !== null);

  const salvar = async () => {
    if (!tipo) return;
    setSalvando(true);
    try {
      const dados = await salvarHistoricoTaxa(tipo, ano, pagos);
      setCampos(dados.pagos.map(paraCampo));
      setSistemaHoje(dados.sistemaHoje);
      setAlterado(false);
      showAlert({ title: "Sucesso!", description: `Histórico de ${ano} salvo.`, type: "success" });
    } catch (erro: any) {
      showAlert({ title: "Erro", description: erro?.message || "Não foi possível salvar.", type: "error" });
    } finally {
      setSalvando(false);
    }
  };

  // Coluna da direita (pedido do Cadu, 07/dez/2026: ao lado do campo, não embaixo).
  const infoDoMes = (sistema: number, dif: number | null, testId?: string) => (
    <div className="text-[11px] leading-tight text-muted-foreground whitespace-nowrap" data-testid={testId}>
      <div>Sistema hoje: {formatCurrency(sistema)}</div>
      {dif !== null &&
        (Math.abs(dif) < 0.01 ? (
          <div className="text-green-600">sem diferença</div>
        ) : (
          <div className={dif < 0 ? "text-red-600" : "text-blue-600"}>
            diferença {dif > 0 ? "+" : ""}
            {formatCurrency(dif)}
          </div>
        ))}
    </div>
  );

  return (
    <Dialog open={!!tipo} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto gap-3" data-testid="historico-taxa-dialog">
        <DialogHeader>
          <DialogTitle>Histórico de pagamento — {tipo ? TITULOS[tipo] : ""}</DialogTitle>
          <DialogDescription>
            O sistema compara o valor pago em cada mês com o valor atual do card naquele mês e mostra a diferença. Ela se
            atualiza sozinha com pagamentos atrasados ou correções.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">Ano</span>
          <Select
            value={String(ano)}
            onValueChange={(v) => {
              if (alterado && !window.confirm("Há valores não salvos. Trocar de ano mesmo assim?")) return;
              setAno(Number(v));
            }}
          >
            <SelectTrigger className="w-[120px]" data-testid="historico-taxa-ano">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {anosDisponiveis(anoAtual).map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {carregando && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>

        <table className="w-full text-sm" data-testid="historico-taxa-tabela" data-ano-carregado={anoCarregado ?? ""}>
          <tbody>
            {MESES_DO_ANO.map((mes, i) => (
              <tr key={mes} className="border-b last:border-b-0">
                <td className="py-1 pr-2 font-medium w-24">{mes}</td>
                <td className="py-1 pr-3 w-36">
                  <Input
                    value={campos[i]}
                    inputMode="numeric"
                    placeholder="R$ 0,00"
                    disabled={carregando}
                    data-testid={`historico-taxa-mes-${i + 1}`}
                    className="h-8 w-36 text-right"
                    onChange={(e) => {
                      const novo = [...campos];
                      novo[i] = e.target.value.trim() === "" ? "" : formatCurrencyInput(e.target.value);
                      setCampos(novo);
                      setAlterado(true);
                    }}
                  />
                </td>
                <td className="py-1">
                  {infoDoMes(
                    sistemaHoje[i] ?? 0,
                    diferencaParaOSistema(pagos[i], sistemaHoje[i] ?? 0),
                    `historico-taxa-info-${i + 1}`
                  )}
                </td>
              </tr>
            ))}
            <tr className="border-t-2">
              <td className="pt-2 pr-2 font-bold">TOTAL</td>
              <td className="pt-2 pr-3 text-right font-bold" data-testid="historico-taxa-total">
                {formatCurrency(totalPago)}
              </td>
              <td className="pt-2">{infoDoMes(totalSistema, algumPago ? difTotal : null)}</td>
            </tr>
          </tbody>
        </table>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
          <Button onClick={salvar} disabled={salvando || carregando || !alterado} data-testid="historico-taxa-salvar">
            {salvando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
