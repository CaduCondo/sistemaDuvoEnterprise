import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { celularNacional, type PapelSignatario } from "@/lib/assinatura/tipos";
import { celularBonito } from "@/lib/assinatura/mensagem";
import { formatPhone } from "@/lib/masks";
import { acaoAssinaturaLocacao, type SignatarioTela, type SituacaoAssinaturaLocacao } from "@/services/assinaturaService";
import { cpfValido } from "@/lib/documentoFiscal";
import { regravarContratoComTestemunhas, testemunhaParaContrato } from "@/lib/contrato/contratoComTestemunhas";
import type { Attachment } from "@/types";

/**
 * Janela "Enviar contrato para assinatura" (issue #180). Usada na locação e na
 * tela do contrato.
 *
 * - Sem escolha de canal: o link vai por e-mail e, se a pessoa tem celular, o
 *   WhatsApp também é usado (a Clicksign aceita um canal por tipo de aviso).
 * - Sem campo CPF para locador e inquilinos (vem do cadastro). Para corrigir,
 *   o link "Cadastro Inquilino" abre o cadastro.
 * - Testemunha: nome, e-mail, WhatsApp e CPF obrigatórios; os dados entram nos
 *   espaços de testemunha do contrato, que é refeito antes do envio.
 */

const PAPEL: Record<PapelSignatario, string> = { locador: "Locador", locatario: "Locatário", testemunha: "Testemunha" };
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Props {
  rentalId: string;
  aberto: boolean;
  onFechar: () => void;
  dados: SituacaoAssinaturaLocacao;
  /** Depois de enviar (a tela recarrega a situação). */
  onEnviado: () => void | Promise<void>;
  /** O contrato foi refeito com as testemunhas: o formulário troca o anexo antigo. */
  onContratoAtualizado?: (anexo: Attachment) => void;
}

export function EnviarAssinaturaDialog({ rentalId, aberto, onFechar, dados, onEnviado, onContratoAtualizado }: Props) {
  const { toast } = useToast();
  const [pessoas, setPessoas] = useState<SignatarioTela[]>([]);
  const [enviando, setEnviando] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) setPessoas(dados.sugeridos.map((s) => ({ ...s, telefone: celularBonito(s.telefone) ?? s.telefone ?? null })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const mudar = (i: number, campo: keyof SignatarioTela, v: string) => setPessoas((l) => l.map((p, j) => (j === i ? { ...p, [campo]: v } : p)));
  const testemunhas = pessoas.filter((p) => p.papel === "testemunha");

  const nomeRuim = (p: SignatarioTela) => p.nome.trim().split(/\s+/).filter(Boolean).length < 2;
  const emailRuim = (p: SignatarioTela) => !EMAIL_OK.test(String(p.email || "").trim());
  const zapRuim = (p: SignatarioTela) => (p.papel === "testemunha" ? !celularNacional(p.telefone) : !!String(p.telefone || "").trim() && !celularNacional(p.telefone));
  const cpfRuim = (p: SignatarioTela) => p.papel === "testemunha" && !cpfValido(p.cpf);
  const incompleta = (p: SignatarioTela) => nomeRuim(p) || emailRuim(p) || zapRuim(p) || cpfRuim(p);
  const borda = (ruim: boolean) => (ruim ? "border-red-500" : "");

  async function enviar() {
    setEnviando("enviar");
    try {
      if (testemunhas.length > 0) {
        setEnviando("contrato");
        const anexo = await regravarContratoComTestemunhas(rentalId, testemunhas.slice(0, 2).map(testemunhaParaContrato));
        onContratoAtualizado?.(anexo);
        setEnviando("enviar");
      }
      await acaoAssinaturaLocacao(rentalId, { acao: "enviar", signatarios: pessoas.map((p) => ({ ...p, canal: "email" })) });
      onFechar();
      await onEnviado();
      toast({ title: "Contrato enviado para assinatura", description: "O link para assinar vai por e-mail; quem tem celular recebe também no WhatsApp." });
    } catch (e: any) {
      toast({ title: "Não foi possível enviar", description: e?.message || String(e), variant: "destructive" });
    } finally {
      setEnviando(null);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-3xl" id="assinatura-enviar-dialog">
        <DialogHeader>
          <DialogTitle>Enviar contrato para assinatura</DialogTitle>
          <DialogDescription>
            Pelo {dados.provedorNome}
            {dados.sandbox ? " em MODO TESTE (sem valor jurídico)" : ""}. O link para assinar vai por e-mail e, para quem tem celular, também pelo WhatsApp. Confira os dados.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
          {pessoas.map((p, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-center" id={`assinatura-pessoa-${i}`}>
              <div className="col-span-2 text-xs font-medium">{PAPEL[p.papel]}</div>
              <div className="col-span-3">
                <Input id={`assinatura-pessoa-${i}-nome`} value={p.nome} placeholder="Nome completo" className={borda(nomeRuim(p) && !!p.nome)} onChange={(ev) => mudar(i, "nome", ev.target.value)} />
              </div>
              <div className="col-span-3">
                <Input id={`assinatura-pessoa-${i}-email`} type="email" value={p.email} placeholder="E-mail" className={borda(emailRuim(p) && !!p.email)} onChange={(ev) => mudar(i, "email", ev.target.value)} />
              </div>
              <div className="col-span-2">
                <Input id={`assinatura-pessoa-${i}-telefone`} type="tel" value={p.telefone || ""} placeholder="WhatsApp" className={borda(zapRuim(p) && !!p.telefone)} onChange={(ev) => mudar(i, "telefone", formatPhone(ev.target.value))} />
              </div>
              <div className="col-span-2 flex items-center justify-end gap-1">
                {p.papel === "locatario" && p.tenantId && (
                  <a href={`/tenants?view=${p.tenantId}`} target="_blank" rel="noreferrer" className="text-[11px] text-blue-700 underline leading-tight text-right" id={`assinatura-pessoa-${i}-cadastro`}>
                    Cadastro Inquilino
                  </a>
                )}
                <Button type="button" variant="ghost" size="icon" aria-label="Remover" onClick={() => setPessoas((l) => l.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {p.papel === "testemunha" && (
                <>
                  <div className="col-span-2" />
                  <div className="col-span-4">
                    <Input id={`assinatura-pessoa-${i}-cpf`} value={p.cpf || ""} placeholder="CPF" inputMode="numeric" className={borda(cpfRuim(p) && !!p.cpf)} onChange={(ev) => mudar(i, "cpf", ev.target.value)} />
                  </div>
                  <div className="col-span-6 text-xs text-muted-foreground">Todos os campos da testemunha são obrigatórios. Os dados entram no contrato.</div>
                </>
              )}
            </div>
          ))}
          {testemunhas.length < 2 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              id="assinatura-add-testemunha"
              onClick={() => setPessoas((l) => [...l, { nome: "", email: "", telefone: null, canal: "email", cpf: null, papel: "testemunha" }])}
            >
              <Plus className="mr-1 h-4 w-4" /> Incluir testemunha
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar} disabled={!!enviando}>
            Voltar
          </Button>
          <Button type="button" id="assinatura-enviar-confirmar" onClick={enviar} disabled={!!enviando || pessoas.length === 0 || pessoas.some(incompleta)}>
            {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {enviando === "contrato" ? "Refazendo o contrato..." : "Enviar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
