// Contrato da locação (issue #125). Aparece UMA vez, logo depois de criar a locação.
//
// Busca tudo direto do banco pelo id da locação (locação, imóvel, local,
// inquilino e locador), monta o contrato com gerarContratoResidencial() e:
//   - se faltar algum dado, mostra a lista do que falta, em português simples;
//   - se estiver completo, mostra o contrato, guarda SOZINHO o PDF nos Anexos
//     da locação (Supabase Storage, categoria "contract") e deixa baixar.
//   - o contrato é criado uma vez só: se a locação já tem o PDF guardado, o
//     sistema não gera nem guarda outro.
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileText, Download, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { uploadAttachment } from "@/lib/uploadAttachment";
import { useAlert } from "@/contexts/AlertContext";
import type { ResultadoContrato } from "@/lib/contrato/contratoResidencial";
import { carregarContratoDaLocacao, nomeArquivoContrato } from "@/lib/contrato/carregarContrato";
import { ESTILO_CONTRATO, gerarPdfDeElemento } from "@/lib/contrato/pdfContrato";
import { EnviarAssinaturaDialog } from "@/components/rentals/EnviarAssinaturaDialog";
import { buscarAssinaturaLocacao, type SituacaoAssinaturaLocacao } from "@/services/assinaturaService";

const db = supabase as any;

interface Props {
  rentalId: string;
  onClose: () => void;
  /** Chamado depois de guardar o PDF nos anexos (para a tela recarregar). */
  onSaved?: () => void;
}

export function ContratoLocacaoDialog({ rentalId, onClose, onSaved }: Props) {
  const { showAlert } = useAlert();
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoContrato | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState("contrato.pdf");
  const [trabalhando, setTrabalhando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [assin, setAssin] = useState<SituacaoAssinaturaLocacao | null>(null);
  const [abrirEnvio, setAbrirEnvio] = useState(false);
  const guardouRef = useRef(false);
  const docRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const { resultado: r, nomeInquilino } = await carregarContratoDaLocacao(db, rentalId);

        if (cancelado) return;
        setNomeArquivo(nomeArquivoContrato(nomeInquilino));
        setResultado(r);
      } catch (e: any) {
        if (!cancelado) setErro(e?.message || "Erro ao montar o contrato.");
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [rentalId]);

  async function recarregarAssinatura() {
    try {
      setAssin(await buscarAssinaturaLocacao(rentalId));
    } catch {
      setAssin(null); // sem permissão ou sem provedor: o botão azul simplesmente não aparece
    }
  }

  async function gerarPdf(): Promise<Blob> {
    const el = docRef.current;
    if (!el) throw new Error("Contrato não está na tela.");
    return gerarPdfDeElemento(el, nomeArquivo);
  }

  async function baixar() {
    setTrabalhando(true);
    try {
      const blob = await gerarPdf();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nomeArquivo;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      showAlert({ title: "Não consegui gerar o PDF", description: e?.message || "Tente de novo.", type: "error" });
    } finally {
      setTrabalhando(false);
    }
  }

  // Guarda o contrato nos anexos da locação, automaticamente e uma única vez.
  async function guardarAutomaticamente() {
    if (guardouRef.current) return;
    guardouRef.current = true;
    setGuardando(true);
    try {
      const { data: atual, error: eLer } = await db.from("rentals").select("attachments").eq("id", rentalId).single();
      if (eLer) throw eLer;
      const lista = Array.isArray(atual?.attachments) ? atual.attachments : [];
      if (lista.some((a: any) => a?.category === "contract")) return; // já existe: nunca gera outro

      const blob = await gerarPdf();
      const arquivo = new File([blob], nomeArquivo, { type: "application/pdf" });
      const url = await uploadAttachment(arquivo, "rental-attachments");
      const novo = {
        id: crypto.randomUUID(),
        name: nomeArquivo,
        url,
        type: "application/pdf",
        uploadedAt: new Date().toISOString(),
        category: "contract",
      };
      const { error: eGravar } = await db
        .from("rentals")
        .update({ attachments: [...lista, novo] })
        .eq("id", rentalId);
      if (eGravar) throw eGravar;
      onSaved?.();
      await recarregarAssinatura();
    } catch (e: any) {
      guardouRef.current = false;
      showAlert({
        title: "Contrato não foi guardado nos anexos",
        description: (e?.message || "Erro desconhecido") + "\nUse Baixar PDF e anexe na locação manualmente.",
        type: "error",
      });
    } finally {
      setGuardando(false);
    }
  }

  useEffect(() => {
    void recarregarAssinatura();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rentalId]);

  useEffect(() => {
    if (resultado && resultado.html && resultado.faltando.length === 0 && !carregando) {
      // espera o contrato aparecer na tela e a assinatura carregar
      const t = setTimeout(() => void guardarAutomaticamente(), 800);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado, carregando]);

  const podeEnviar =
    !!assin?.provedor && assin.podeEnviar && !assin.envios.some((e) => e.situacao === "enviado" || e.situacao === "parcial" || e.situacao === "assinado");

  return (
    <Dialog open={true} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent id="contrato-locacao-dialog" className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Contrato de Locação
          </DialogTitle>
        </DialogHeader>

        {carregando && (
          <div className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Montando o contrato...
          </div>
        )}

        {erro && <p className="text-sm text-red-600">{erro}</p>}

        {resultado?.semModelo && <p className="text-sm">{resultado.semModelo}</p>}

        {resultado && resultado.faltando.length > 0 && (
          <div id="contrato-faltando" className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold mb-2">Falta preencher no sistema para gerar o contrato:</p>
            <ul className="list-disc pl-5 space-y-1">
              {resultado.faltando.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        )}

        {resultado && resultado.html && (
          <>
            <div className="border rounded-md bg-white p-6">
              <style>{ESTILO_CONTRATO}</style>
              <div id="contrato-documento" ref={docRef} className="contrato" dangerouslySetInnerHTML={{ __html: resultado.html }} />
            </div>
            {guardando && (
              <p id="contrato-guardando" className="text-xs text-muted-foreground flex items-center gap-1 justify-end">
                <Loader2 className="h-3 w-3 animate-spin" /> Guardando o contrato nos anexos...
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <Button id="contrato-baixar" variant="outline" onClick={baixar} disabled={trabalhando || guardando}>
                <Download className="mr-2 h-4 w-4" />
                Baixar PDF
              </Button>
              {podeEnviar && (
                <Button id="contrato-enviar-assinatura" onClick={() => setAbrirEnvio(true)} disabled={guardando || !assin?.temContrato}>
                  <Send className="mr-2 h-4 w-4" />
                  Enviar para assinatura
                </Button>
              )}
              <Button id="contrato-fechar" variant="ghost" onClick={onClose}>
                Fechar
              </Button>
            </div>
          </>
        )}

        {!(resultado && resultado.html) && (
          <div className="flex justify-end">
            <Button id="contrato-fechar" variant="ghost" onClick={onClose}>
              Fechar
            </Button>
          </div>
        )}

        {assin && abrirEnvio && (
          <EnviarAssinaturaDialog
            rentalId={rentalId}
            aberto={abrirEnvio}
            onFechar={() => setAbrirEnvio(false)}
            dados={assin}
            onEnviado={async () => {
              await recarregarAssinatura();
              onSaved?.();
            }}
            onContratoAtualizado={() => onSaved?.()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
