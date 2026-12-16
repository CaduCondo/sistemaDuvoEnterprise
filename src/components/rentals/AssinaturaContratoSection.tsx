import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, PenLine, RefreshCw, Send, Trash2, Plus, Ban } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { NOME_NA_TELA, SITUACAO_NA_TELA, type PapelSignatario, type SituacaoEnvelope } from "@/lib/assinatura/tipos";
import {
  acaoAssinaturaLocacao,
  buscarAssinaturaLocacao,
  type EnvioAssinatura,
  type SignatarioTela,
  type SituacaoAssinaturaLocacao,
} from "@/services/assinaturaService";
import type { Attachment } from "@/types";
import { cpfValido } from "@/lib/documentoFiscal";

/**
 * Bloco "Assinatura digital" no cadastro da locação (issue #180).
 *
 * - Só aparece com a locação já salva.
 * - Sem contrato em PDF nos anexos: explica que falta o contrato.
 * - Sem provedor escolhido: explica onde configurar.
 * - "Enviar para assinatura": abre a lista de quem assina (locador e
 *   inquilinos vêm do cadastro; dá para corrigir e-mail e incluir testemunhas).
 * - Mostra a situação e, quando todos assinam, o PDF assinado entra nos anexos.
 */

const PAPEL: Record<PapelSignatario, string> = { locador: "Locador", locatario: "Locatário", testemunha: "Testemunha" };

const COR: Record<SituacaoEnvelope, string> = {
  enviado: "bg-blue-100 text-blue-800",
  parcial: "bg-amber-100 text-amber-800",
  assinado: "bg-green-100 text-green-800",
  recusado: "bg-red-100 text-red-800",
  cancelado: "bg-slate-200 text-slate-700",
  erro: "bg-red-100 text-red-800",
};

function dataHora(iso: string) {
  try {
    return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
}

interface Props {
  rentalId: string;
  /** Avisa o formulário quando o PDF assinado entrou nos anexos (para não sumir ao salvar). */
  onAnexoAssinado?: (anexo: Attachment) => void;
}

export function AssinaturaContratoSection({ rentalId, onAnexoAssinado }: Props) {
  const { toast } = useToast();
  const [dados, setDados] = useState<SituacaoAssinaturaLocacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [trabalhando, setTrabalhando] = useState<string | null>(null);
  const [abrirEnvio, setAbrirEnvio] = useState(false);
  const [pessoas, setPessoas] = useState<SignatarioTela[]>([]);

  const carregar = useCallback(async () => {
    try {
      const r = await buscarAssinaturaLocacao(rentalId);
      setDados(r);
      setErro(null);
      for (const e of r.envios) if (e.anexoAssinado) onAnexoAssinado?.(e.anexoAssinado as Attachment);
    } catch (e: any) {
      setErro(e.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rentalId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function acao(envio: EnvioAssinatura, tipo: "atualizar" | "cancelar" | "notificar") {
    setTrabalhando(`${tipo}-${envio.id}`);
    try {
      await acaoAssinaturaLocacao(rentalId, { acao: tipo, envioId: envio.id });
      await carregar();
      if (tipo === "cancelar") toast({ title: "Envio cancelado" });
      if (tipo === "notificar") toast({ title: "Notificação reenviada", description: "Confira o aviso no bloco da assinatura." });
    } catch (e: any) {
      toast({ title: tipo === "cancelar" ? "Não foi possível cancelar" : tipo === "notificar" ? "Não foi possível reenviar" : "Não foi possível atualizar", description: e.message, variant: "destructive" });
    } finally {
      setTrabalhando(null);
    }
  }

  async function enviar() {
    setTrabalhando("enviar");
    try {
      await acaoAssinaturaLocacao(rentalId, { acao: "enviar", signatarios: pessoas });
      setAbrirEnvio(false);
      await carregar();
      toast({ title: "Contrato enviado para assinatura", description: "Cada pessoa recebe o link para assinar por e-mail ou WhatsApp." });
    } catch (e: any) {
      toast({ title: "Não foi possível enviar", description: e.message, variant: "destructive" });
    } finally {
      setTrabalhando(null);
    }
  }

  if (erro) return <p className="text-xs text-red-600" id="assinatura-locacao-erro">Assinatura digital: {erro}</p>;
  if (!dados) return null;

  const emAndamento = dados.envios.find((e) => e.situacao === "enviado" || e.situacao === "parcial");
  const assinado = dados.envios.find((e) => e.situacao === "assinado");
  const cpfErro = (cpf?: string | null) => !!String(cpf || "").trim() && !cpfValido(cpf);
  const mudarPessoa = (i: number, campo: keyof SignatarioTela, v: string) =>
    setPessoas((l) => l.map((p, j) => (j === i ? { ...p, [campo]: v } : p)));

  return (
    <div className="space-y-2 rounded-md border p-3" id="assinatura-locacao">
      <div className="flex items-center justify-between gap-2">
        <Label className="flex items-center gap-2">
          <PenLine className="h-4 w-4" /> Assinatura digital do contrato
        </Label>
        {dados.podeEnviar && dados.temContrato && dados.provedor && !emAndamento && !assinado && (
          <Button
            id="assinatura-enviar-abrir"
            type="button"
            size="sm"
            onClick={() => {
              setPessoas(dados.sugeridos.map((s) => ({ ...s })));
              setAbrirEnvio(true);
            }}
          >
            <Send className="mr-2 h-4 w-4" /> Enviar para assinatura
          </Button>
        )}
      </div>

      {!dados.temContrato && (
        <p className="text-xs text-muted-foreground" id="assinatura-sem-contrato">
          Esta locação ainda não tem o contrato em PDF nos anexos. O contrato é gerado ao criar a locação.
        </p>
      )}
      {dados.temContrato && !dados.provedor && dados.envios.length === 0 && (
        <p className="text-xs text-muted-foreground" id="assinatura-sem-provedor">
          Nenhuma plataforma de assinatura escolhida. Um administrador configura em Configurações &gt; Assinatura.
        </p>
      )}

      {dados.envios.map((e) => (
        <div key={e.id} className="rounded border bg-muted/30 p-2 text-xs space-y-1" id={`assinatura-envio-${e.id}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2 py-0.5 font-medium ${COR[e.situacao]}`} data-situacao={e.situacao} id="assinatura-situacao">
              {SITUACAO_NA_TELA[e.situacao]}
            </span>
            <span className="text-muted-foreground">
              {NOME_NA_TELA[e.provedor]} {e.sandbox && <Badge variant="outline" className="ml-1">teste</Badge>} · enviado em {dataHora(e.criadoEm)}
              {e.enviadoPor ? ` por ${e.enviadoPor}` : ""}
            </span>
            <span className="ml-auto flex gap-1">
              {(e.situacao === "enviado" || e.situacao === "parcial" || (e.situacao === "assinado" && !e.anexoAssinado)) && (
                <Button type="button" size="sm" variant="ghost" className="h-7" id="assinatura-atualizar" onClick={() => acao(e, "atualizar")} disabled={!!trabalhando}>
                  {trabalhando === `atualizar-${e.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  <span className="ml-1">Atualizar situação</span>
                </Button>
              )}
              {dados.podeEnviar && e.provedor === "clicksign" && (e.situacao === "enviado" || e.situacao === "parcial") && (
                <Button type="button" size="sm" variant="ghost" className="h-7" id="assinatura-notificar" onClick={() => acao(e, "notificar")} disabled={!!trabalhando}>
                  {trabalhando === `notificar-${e.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  <span className="ml-1">Reenviar notificação</span>
                </Button>
              )}
              {dados.podeEnviar && (e.situacao === "enviado" || e.situacao === "parcial") && (
                <Button type="button" size="sm" variant="ghost" className="h-7 text-red-600" id="assinatura-cancelar" onClick={() => acao(e, "cancelar")} disabled={!!trabalhando}>
                  <Ban className="h-3 w-3" />
                  <span className="ml-1">Cancelar envio</span>
                </Button>
              )}
            </span>
          </div>
          <ul className="pl-1 space-y-0.5">
            {e.signatarios.map((s) => (
              <li key={s.email || s.telefone || s.nome}>
                {s.situacao === "assinou" ? "✅" : s.situacao === "recusou" ? "❌" : "⏳"} {PAPEL[s.papel]}: {s.nome} ({s.canal === "whatsapp" ? `WhatsApp ${s.telefone || ""}` : s.email})
              </li>
            ))}
          </ul>
          {e.anexoAssinado && (
            <a href={e.anexoAssinado.url} target="_blank" rel="noreferrer" className="text-blue-700 underline" id="assinatura-pdf-assinado">
              Abrir contrato assinado
            </a>
          )}
          {e.notificacao?.ok && <p className="text-green-700" id="assinatura-notificacao">{e.notificacao.mensagem}</p>}
          {e.erro && <p className="text-red-600" id="assinatura-aviso-erro">{e.erro}</p>}
        </div>
      ))}

      <Dialog open={abrirEnvio} onOpenChange={setAbrirEnvio}>
        <DialogContent className="max-w-2xl" id="assinatura-enviar-dialog">
          <DialogHeader>
            <DialogTitle>Enviar contrato para assinatura</DialogTitle>
            <DialogDescription>
              Pelo {dados.provedorNome}
              {dados.sandbox ? " em MODO TESTE (sem valor jurídico)" : ""}. Cada pessoa recebe o link para assinar por e-mail ou WhatsApp, como você escolher. Confira nome, e-mail ou celular.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[50vh] overflow-y-auto">
            {pessoas.map((p, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-2 text-xs pb-2 font-medium">{PAPEL[p.papel]}</div>
                <div className="col-span-3">
                  <Input id={`assinatura-pessoa-${i}-nome`} value={p.nome} placeholder="Nome completo" onChange={(ev) => mudarPessoa(i, "nome", ev.target.value)} />
                </div>
                <div className="col-span-2">
                  <select
                    id={`assinatura-pessoa-${i}-canal`}
                    className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
                    value={p.canal || "email"}
                    onChange={(ev) => mudarPessoa(i, "canal", ev.target.value)}
                  >
                    <option value="email">E-mail</option>
                    <option value="whatsapp">WhatsApp</option>
                  </select>
                </div>
                <div className="col-span-4">
                  {(p.canal || "email") === "whatsapp" ? (
                    <Input id={`assinatura-pessoa-${i}-telefone`} type="tel" value={p.telefone || ""} placeholder="Celular com DDD" onChange={(ev) => mudarPessoa(i, "telefone", ev.target.value)} />
                  ) : (
                    <Input id={`assinatura-pessoa-${i}-email`} type="email" value={p.email} placeholder="E-mail" onChange={(ev) => mudarPessoa(i, "email", ev.target.value)} />
                  )}
                </div>
                <div className="col-span-1">
                  <Button type="button" variant="ghost" size="icon" onClick={() => setPessoas((l) => l.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="col-span-2" />
                <div className="col-span-5">
                  <Input
                    id={`assinatura-pessoa-${i}-cpf`}
                    value={p.cpf || ""}
                    placeholder="CPF (opcional)"
                    inputMode="numeric"
                    className={cpfErro(p.cpf) ? "border-red-500" : ""}
                    onChange={(ev) => mudarPessoa(i, "cpf", ev.target.value)}
                  />
                </div>
                <div className="col-span-5 text-xs text-red-600 pb-2" id={`assinatura-pessoa-${i}-cpf-erro`}>
                  {cpfErro(p.cpf) ? "CPF inválido: corrija ou apague" : ""}
                </div>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              id="assinatura-add-testemunha"
              onClick={() => setPessoas((l) => [...l, { nome: "", email: "", telefone: null, canal: "email", cpf: null, papel: "testemunha" }])}
            >
              <Plus className="mr-1 h-4 w-4" /> Incluir testemunha
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAbrirEnvio(false)}>
              Voltar
            </Button>
            <Button type="button" id="assinatura-enviar-confirmar" onClick={enviar} disabled={trabalhando === "enviar" || pessoas.length === 0 || pessoas.some((p) => cpfErro(p.cpf))}>
              {trabalhando === "enviar" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
