import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, SearchCheck, FileSearch } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import {
  buscarSituacaoConsultaCredito,
  consultarCredito,
  type AlvoConsultaCredito,
  type ConsultaCredito,
  type SituacaoConsultaCredito,
} from "@/services/creditCheckService";

/**
 * Consulta de crédito no cadastro do inquilino (issue #154).
 *
 * Regras pedidas pelo Cadu (06/dez/2026):
 * - só aparece para quem está liberado (Carlos D'Uvo, Debora D'Uvo, Cadu) --
 *   quem decide é o servidor; para os outros este bloco não aparece;
 * - o botão "Consultar Crédito" fica desabilitado até marcar
 *   "Inquilino autoriza consulta de crédito";
 * - ao clicar, pede confirmação (a consulta é paga);
 * - o resultado NÃO aparece solto no cadastro: depois de consultar, o botão
 *   vira "Resultado da Consulta de Crédito", e o resultado abre numa janela.
 */

interface Props {
  /** Inquilino já salvo. */
  tenantId?: string;
  /**
   * Novo Inquilino (ainda sem id): consulta pelo CPF/CNPJ digitado no
   * formulário. Pedido do Cadu (06/dez/2026): "no novo inquilino é essencial".
   */
  novoDocumento?: { tipo: "cpf" | "cnpj"; documento: string };
  /** Avisa o cadastro se o bloco aparece, para ele arrumar o espaço ao lado do nome. */
  onPermitidoChange?: (permitido: boolean) => void;
}

function formatarData(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
}

function formatarDia(iso: string): string {
  const [a, m, d] = String(iso).split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

/** Caixa de autorização + botão + confirmação. Usado na 1ª consulta e no "Fazer nova consulta". */
function BotaoConsultar({
  rotulo,
  onConsultar,
  consultando,
  idPrefixo,
}: {
  rotulo: string;
  onConsultar: () => void;
  consultando: boolean;
  idPrefixo: string;
}) {
  const [autorizado, setAutorizado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${idPrefixo}-consent`}
          checked={autorizado}
          onCheckedChange={(v) => setAutorizado(v === true)}
          disabled={consultando}
        />
        <Label htmlFor={`${idPrefixo}-consent`} className="text-sm cursor-pointer">
          Inquilino autoriza consulta de crédito
        </Label>
      </div>
      <div className="flex justify-center">
      <Button
        id={`${idPrefixo}-button`}
        type="button"
        variant="outline"
        disabled={!autorizado || consultando}
        onClick={() => setConfirmando(true)}
        className="h-11 sm:h-10 touch-target"
      >
        {consultando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <SearchCheck className="h-4 w-4 mr-2" />}
        {consultando ? "Consultando..." : rotulo}
      </Button>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar consulta de crédito</AlertDialogTitle>
            <AlertDialogDescription>
              Deseja realmente consultar o crédito deste inquilino? A consulta é paga e fica registrada com o seu
              nome, a data e a autorização do inquilino.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel id={`${idPrefixo}-cancel`}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              id={`${idPrefixo}-confirm`}
              onClick={() => {
                setConfirmando(false);
                setAutorizado(false);
                onConsultar();
              }}
            >
              Sim, consultar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DetalheResultado({ consulta }: { consulta: ConsultaCredito }) {
  const r = consulta.resultado;
  return (
    <div className="space-y-4 text-sm" id="credit-check-result-detail">
      <div className="text-xs text-muted-foreground">
        Consultado em {formatarData(consulta.criadaEm)}
        {consulta.consultadoPor ? ` por ${consulta.consultadoPor}` : ""} · {consulta.tipoDocumento.toUpperCase()}{" "}
        {consulta.documento}
      </div>

      {r.observacao && (
        <div className="rounded-md border border-yellow-300 bg-yellow-50 p-2 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-200">
          {r.observacao}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">Situação</div>
          <div id="credit-check-status" className={`font-semibold ${r.temRestricao ? "text-red-600" : "text-green-600"}`}>
            {r.temRestricao ? "Com restrições" : "Nada consta"}
          </div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">Score</div>
          <div id="credit-check-score" className="font-semibold">{r.score ?? "Não informado"}</div>
        </div>
      </div>

      <Secao titulo={`Dívidas / pendências (${r.pendencias.length})`}>
        {r.pendencias.map((p, i) => (
          <Linha key={i} esquerda={`${p.credor} · ${formatarDia(p.data)}`} direita={formatCurrency(p.valor)} />
        ))}
      </Secao>
      <Secao titulo={`Protestos (${r.protestos.length})`}>
        {r.protestos.map((p, i) => (
          <Linha key={i} esquerda={`${p.cartorio} · ${formatarDia(p.data)}`} direita={formatCurrency(p.valor)} />
        ))}
      </Secao>
      <Secao titulo={`Ações judiciais (${r.acoesJudiciais.length})`}>
        {r.acoesJudiciais.map((a, i) => (
          <Linha key={i} esquerda={a.descricao} direita={formatarDia(a.data)} />
        ))}
      </Secao>
      <div>Cheques sem fundo: {r.chequesSemFundo}</div>
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const vazio = React.Children.count(children) === 0;
  return (
    <div>
      <div className="font-medium mb-1">{titulo}</div>
      {vazio ? <div className="text-muted-foreground">Nada consta.</div> : <div className="space-y-1">{children}</div>}
    </div>
  );
}

function Linha({ esquerda, direita }: { esquerda: string; direita: string }) {
  return (
    <div className="flex justify-between gap-2 border-b py-1 last:border-b-0">
      <span>{esquerda}</span>
      <span className="font-medium whitespace-nowrap">{direita}</span>
    </div>
  );
}

export function CreditCheckSection({ tenantId, novoDocumento, onPermitidoChange }: Props) {
  // Consultas feitas neste formulário de Novo Inquilino (ainda não há id
  // para buscar o histórico no servidor).
  const [consultasLocais, setConsultasLocais] = useState<ConsultaCredito[]>([]);
  const documentoDigitado = novoDocumento?.documento.replace(/\D/g, "") ?? "";
  const tipoDigitado = novoDocumento?.tipo ?? "cpf";
  const [situacao, setSituacao] = useState<SituacaoConsultaCredito | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [resultadoAberto, setResultadoAberto] = useState(false);
  const [selecionada, setSelecionada] = useState<ConsultaCredito | null>(null);

  const carregar = useCallback(async () => {
    try {
      const alvo: AlvoConsultaCredito = tenantId ? { tenantId } : { tipoDocumento: "cpf", documento: "" };
      setSituacao(await buscarSituacaoConsultaCredito(alvo));
    } catch (e: any) {
      // Falha ao carregar não pode atrapalhar o cadastro: só não mostra o bloco.
      console.error("[CreditCheckSection]", e?.message);
      setSituacao(null);
    }
  }, [tenantId]);

  // Trocou o documento digitado no Novo Inquilino: o resultado anterior não vale para ele.
  useEffect(() => {
    setConsultasLocais([]);
    setSelecionada(null);
  }, [documentoDigitado, tipoDigitado]);

  useEffect(() => {
    setSituacao(null);
    setErro("");
    setAviso("");
    carregar();
  }, [carregar]);

  const consultar = useCallback(async () => {
    setConsultando(true);
    setErro("");
    setAviso("");
    try {
      const alvo: AlvoConsultaCredito = tenantId
        ? { tenantId }
        : { tipoDocumento: tipoDigitado, documento: documentoDigitado };
      const { consulta, jaExistia } = await consultarCredito(alvo);
      if (jaExistia) setAviso("Este documento já foi consultado nas últimas 24 horas. Mostrando aquela consulta.");
      if (tenantId) await carregar();
      else setConsultasLocais((atuais) => [consulta, ...atuais.filter((c) => c.id !== consulta.id)]);
      setSelecionada(consulta);
      setResultadoAberto(true);
    } catch (e: any) {
      setErro(e?.message || "Não foi possível fazer a consulta.");
    } finally {
      setConsultando(false);
    }
  }, [tenantId, tipoDigitado, documentoDigitado, carregar]);

  // Só avisa depois de o servidor responder (enquanto carrega, não sabemos).
  const permitido = situacao === null ? null : !!situacao.permitido;
  useEffect(() => {
    if (permitido !== null) onPermitidoChange?.(permitido);
  }, [permitido, onPermitidoChange]);

  if (!situacao?.permitido) return null;

  const consultas = tenantId ? situacao.consultas : consultasLocais;
  const ultima = consultas[0] ?? null;
  const exibida = selecionada ?? ultima;

  return (
    <div className="space-y-2" id="credit-check-section">
      <div className="text-sm font-medium">Consulta de Crédito</div>

      {ultima ? (
        <div className="flex justify-center">
        <Button
          id="credit-check-result-button"
          type="button"
          onClick={() => {
            setSelecionada(ultima);
            setResultadoAberto(true);
          }}
          className="h-11 sm:h-10 touch-target"
        >
          <FileSearch className="h-4 w-4 mr-2" />
          Resultado da Consulta de Crédito
        </Button>
        </div>
      ) : (
        <BotaoConsultar
          rotulo="Consultar Crédito"
          onConsultar={consultar}
          consultando={consultando}
          idPrefixo="credit-check"
        />
      )}

      {erro && !resultadoAberto && (
        <p id="credit-check-error" className="text-sm text-red-600">
          {erro}
        </p>
      )}

      <Dialog open={resultadoAberto} onOpenChange={setResultadoAberto}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" id="credit-check-result-dialog">
          <DialogHeader>
            <DialogTitle>Resultado da Consulta de Crédito</DialogTitle>
            <DialogDescription>Uso restrito à análise desta locação (LGPD).</DialogDescription>
          </DialogHeader>

          {aviso && <p className="text-sm text-amber-700">{aviso}</p>}
          {exibida && <DetalheResultado consulta={exibida} />}

          {consultas.length > 1 && (
            <div className="space-y-1 border-t pt-3">
              <div className="text-sm font-medium">Consultas anteriores</div>
              {consultas.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelecionada(c)}
                  className={`block w-full text-left text-xs rounded px-2 py-1 hover:bg-muted ${
                    exibida?.id === c.id ? "bg-muted font-medium" : ""
                  }`}
                >
                  {formatarData(c.criadaEm)} · {c.resultado.temRestricao ? "Com restrições" : "Nada consta"}
                  {c.consultadoPor ? ` · ${c.consultadoPor}` : ""}
                </button>
              ))}
            </div>
          )}

          <div className="border-t pt-3 space-y-2">
            <div className="text-sm font-medium">Fazer nova consulta</div>
            <BotaoConsultar
              rotulo="Consultar Crédito novamente"
              onConsultar={consultar}
              consultando={consultando}
              idPrefixo="credit-check-again"
            />
            {erro && <p className="text-sm text-red-600">{erro}</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default CreditCheckSection;
