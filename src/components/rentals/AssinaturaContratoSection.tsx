import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, Loader2, PenLine, RefreshCw, Send, Ban } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { NOME_NA_TELA, SITUACAO_NA_TELA, type PapelSignatario, type SituacaoEnvelope } from "@/lib/assinatura/tipos";
import {
  acaoAssinaturaLocacao,
  linkContratoAssinatura,
  buscarAssinaturaLocacao,
  type EnvioAssinatura,
  type SituacaoAssinaturaLocacao,
} from "@/services/assinaturaService";
import type { Attachment } from "@/types";
import { celularBonito } from "@/lib/assinatura/mensagem";
import { EnviarAssinaturaDialog } from "@/components/rentals/EnviarAssinaturaDialog";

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
  /** O contrato foi refeito com as testemunhas: o formulário troca o anexo antigo da lista. */
  onContratoAtualizado?: (anexo: Attachment) => void;
}

export function AssinaturaContratoSection({ rentalId, onAnexoAssinado, onContratoAtualizado }: Props) {
  const { toast } = useToast();
  const [dados, setDados] = useState<SituacaoAssinaturaLocacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [trabalhando, setTrabalhando] = useState<string | null>(null);
  const [abrirEnvio, setAbrirEnvio] = useState(false);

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

  // Abre o contrato como está agora na plataforma (assinado, se já foi). O link vale 5 minutos,
  // então é pedido na hora do clique; a janela é aberta antes para o navegador não bloquear.
  async function abrirContrato(envio: EnvioAssinatura) {
    const janela = window.open("", "_blank");
    setTrabalhando(`link-${envio.id}`);
    try {
      const { url } = await linkContratoAssinatura(rentalId, envio.id);
      if (janela) janela.location.href = url;
      else window.open(url, "_blank");
    } catch (e: any) {
      janela?.close();
      toast({ title: "Não foi possível abrir o contrato", description: e.message, variant: "destructive" });
    } finally {
      setTrabalhando(null);
    }
  }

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

  if (erro) return <p className="text-xs text-red-600" id="assinatura-locacao-erro">Assinatura digital: {erro}</p>;
  if (!dados) return null;

  const emAndamento = dados.envios.find((e) => e.situacao === "enviado" || e.situacao === "parcial");
  const assinado = dados.envios.find((e) => e.situacao === "assinado");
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
            onClick={() => setAbrirEnvio(true)}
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
                {s.situacao === "assinou" ? "✅" : s.situacao === "recusou" ? "❌" : "⏳"} {PAPEL[s.papel]}: {s.nome} ({[s.email, s.telefone ? `WhatsApp ${celularBonito(s.telefone) ?? s.telefone}` : ""].filter(Boolean).join(" · ")})
              </li>
            ))}
          </ul>
          {e.provedor === "clicksign" && e.situacao !== "cancelado" && e.situacao !== "erro" && (
            <div className="space-y-1">
              <Button type="button" size="sm" variant="outline" className="h-7" id="assinatura-abrir-contrato" onClick={() => abrirContrato(e)} disabled={!!trabalhando}>
                {trabalhando === `link-${e.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <ExternalLink className="h-3 w-3" />}
                <span className="ml-1">Abrir contrato na Clicksign (atualizado)</span>
              </Button>
              <p className="text-muted-foreground" id="assinatura-aviso-original">
                O PDF dos Anexos é só o contrato original, de quando a locação foi criada. A versão atual, com as assinaturas, é a da Clicksign.
              </p>
            </div>
          )}
          {e.anexoAssinado && (
            <a href={e.anexoAssinado.url} target="_blank" rel="noreferrer" className="text-blue-700 underline" id="assinatura-pdf-assinado">
              Abrir contrato assinado
            </a>
          )}
          {e.notificacao?.ok && <p className="text-green-700" id="assinatura-notificacao">{e.notificacao.mensagem}</p>}
          {e.erro && <p className="text-red-600" id="assinatura-aviso-erro">{e.erro}</p>}
        </div>
      ))}

      <EnviarAssinaturaDialog
        rentalId={rentalId}
        aberto={abrirEnvio}
        onFechar={() => setAbrirEnvio(false)}
        dados={dados}
        onEnviado={carregar}
        onContratoAtualizado={onContratoAtualizado}
      />
    </div>
  );
}
