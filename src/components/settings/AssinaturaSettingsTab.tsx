import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Loader2, PenLine, Copy, CheckCircle2, XCircle, PlugZap } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { CAMPOS_CREDENCIAIS, NOME_NA_TELA, PROVEDORES, PROVEDORES_NA_TELA, type NomeProvedor } from "@/lib/assinatura/tipos";
import {
  buscarConfigAssinatura,
  salvarConfigAssinatura,
  testarConexaoAssinatura,
  type ResumoConfigAssinatura,
} from "@/services/assinaturaService";

/**
 * Configurações > Assinatura (issue #180, pedido do Cadu em 10/dez/2026).
 *
 * - Escolhe UM provedor (Clicksign, DocuSign, Autentique) -- os 3 ficam
 *   prontos; "Simulado" só existe fora de produção, para teste.
 * - Modo teste (sandbox): ligado = nada tem valor jurídico nem gasta franquia.
 * - Credenciais: digitadas aqui, guardadas CRIPTOGRAFADAS no servidor e nunca
 *   mostradas de volta (decisão do Cadu, 10/dez/2026). Campo vazio = mantém.
 * - Endereço do aviso automático (webhook): copiar e colar no painel do provedor.
 */

const AJUDA: Record<Exclude<NomeProvedor, "simulado">, string> = {
  clicksign:
    "Gere o Access Token da API no painel da Clicksign (conta de teste: sandbox.clicksign.com). Em Webhooks, cole o endereço abaixo e marque os eventos sign, refusal, close, auto_close e cancel; a Clicksign mostra um \"HMAC SHA256 Secret\" — cole aqui também. Atenção: o envio por WhatsApp só funciona se o plano da Clicksign incluir o WhatsApp (plano Plus ou acima); por e-mail funciona em qualquer plano com API.",
  docusign:
    "Crie a conta de desenvolvedor grátis em developers.docusign.com. Em Apps and Keys: copie Integration Key, API Username (User ID) e API Account ID, e gere um par de chaves RSA (cole a chave PRIVADA aqui). Na 1ª vez o \"Testar conexão\" mostra um link para dar o consentimento. Para o aviso automático, crie uma configuração do Connect com o endereço abaixo.",
  autentique:
    "Crie a conta em autentique.com.br. Em Configurações > API, gere o token. Em Webhooks, cole o endereço abaixo e marque os eventos de documento e assinatura; copie o segredo do webhook para cá. O modo teste da Autentique não gasta documentos da franquia.",
};

export function AssinaturaSettingsTab() {
  const { toast } = useToast();
  const [resumo, setResumo] = useState<ResumoConfigAssinatura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [provedor, setProvedor] = useState<NomeProvedor | null>(null);
  const [sandbox, setSandbox] = useState(true);
  const [digitado, setDigitado] = useState<Record<string, Record<string, string>>>({});
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState<NomeProvedor | null>(null);
  const [testes, setTestes] = useState<Record<string, { ok: boolean; detalhe: string }>>({});

  function aplicar(r: ResumoConfigAssinatura) {
    setResumo(r);
    setProvedor(r.provedor);
    setSandbox(r.sandbox);
    setDigitado({});
  }

  useEffect(() => {
    buscarConfigAssinatura().then(aplicar).catch((e) => setErro(e.message));
  }, []);

  async function salvar(limpar?: string[]) {
    setSalvando(true);
    try {
      const digitouAlgo = Object.values(digitado).some((c) => Object.values(c).some((v) => v.trim()));
      const novo = await salvarConfigAssinatura({ provedor, sandbox, credenciais: digitado, limpar });
      aplicar(novo);
      // Digitou um token mas o servidor não o gravou: não pode parecer que deu certo.
      if (digitouAlgo && !limpar && novo.provedor && novo.provedor !== "simulado" && !novo.completos[novo.provedor]) {
        toast({ title: "O token digitado NÃO foi gravado", description: "O servidor respondeu sem gravar o token. Tire um print desta mensagem e me avise.", variant: "destructive" });
        return;
      }
      // Escolher o provedor SEM ter o token gravado salva "com sucesso", mas o envio do contrato
      // depois falha com "Falta o token". Avisa na hora, em vez de só na hora de enviar.
      if (novo.provedor && novo.provedor !== "simulado" && !novo.completos[novo.provedor]) {
        toast({
          title: "Configuração salva, mas falta o token",
          description: `O ${NOME_NA_TELA[novo.provedor]} está escolhido, porém ainda sem o token. Cole o token no campo do cartão abaixo e clique em "Salvar acesso".`,
          variant: "destructive",
        });
      } else {
        toast({ title: "Configuração de assinatura salva" });
      }
    } catch (e: any) {
      toast({ title: "Não foi possível salvar", description: e.message, variant: "destructive" });
    } finally {
      setSalvando(false);
    }
  }

  async function testar(p: NomeProvedor) {
    setTestando(p);
    try {
      const r = await testarConexaoAssinatura(p);
      setTestes((t) => ({ ...t, [p]: r }));
    } catch (e: any) {
      setTestes((t) => ({ ...t, [p]: { ok: false, detalhe: e.message } }));
    } finally {
      setTestando(null);
    }
  }

  if (erro) {
    return (
      <Card>
        <CardContent className="py-6 text-sm text-muted-foreground" id="assinatura-sem-acesso">
          {erro}
        </CardContent>
      </Card>
    );
  }
  if (!resumo) {
    return (
      <div className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
      </div>
    );
  }

  // Só os provedores "na tela" (hoje Clicksign); o Simulado só fora de produção.
  const visiveis = resumo.provedoresNaTela?.length ? resumo.provedoresNaTela : PROVEDORES_NA_TELA;
  const opcoes = PROVEDORES.filter((p) => visiveis.includes(p) || (p === "simulado" && resumo.simuladoPermitido));

  return (
    <div className="space-y-4" id="assinatura-settings">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PenLine className="h-5 w-5" /> Assinatura digital de contratos
          </CardTitle>
          <CardDescription>
            Escolha a plataforma que vai receber os contratos para assinar. Hoje a plataforma usada é a Clicksign.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resumo.credenciaisIlegiveis && (
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              As credenciais gravadas não puderam ser abertas (a chave do servidor mudou). Digite os tokens de novo e salve.
            </p>
          )}
          <div className="space-y-2">
            <Label>Provedor em uso</Label>
            <div className="flex flex-wrap gap-2" id="assinatura-provedor">
              <Button id="assinatura-provedor-nenhum" type="button" size="sm" variant={provedor === null ? "default" : "outline"} onClick={() => setProvedor(null)}>
                Nenhum
              </Button>
              {opcoes.map((p) => (
                <Button key={p} id={`assinatura-provedor-${p}`} type="button" size="sm" variant={provedor === p ? "default" : "outline"} onClick={() => setProvedor(p)}>
                  {NOME_NA_TELA[p]}
                  {resumo.completos[p] && p !== "simulado" && <CheckCircle2 className="ml-1 h-3 w-3" />}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Switch id="assinatura-sandbox" checked={sandbox} onCheckedChange={setSandbox} />
            <Label htmlFor="assinatura-sandbox">
              Modo teste (sandbox) {sandbox ? <Badge variant="secondary">ligado: sem valor jurídico</Badge> : <Badge>desligado: assinaturas valem de verdade</Badge>}
            </Label>
          </div>
          <div className="flex justify-end">
            <Button id="assinatura-salvar" onClick={() => salvar()} disabled={salvando}>
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
            </Button>
          </div>
        </CardContent>
      </Card>

      {(Object.keys(CAMPOS_CREDENCIAIS) as Exclude<NomeProvedor, "simulado">[]).filter((p) => visiveis.includes(p)).map((p) => (
        <Card key={p} id={`assinatura-card-${p}`}>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              {NOME_NA_TELA[p]}
              {resumo.completos[p] ? <Badge variant="secondary">acesso configurado</Badge> : <Badge variant="outline">sem acesso</Badge>}
              {resumo.provedor === p && <Badge>em uso</Badge>}
            </CardTitle>
            <CardDescription>{AJUDA[p]}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {CAMPOS_CREDENCIAIS[p].map((f) => {
              const id = `assinatura-${p}-${f.campo}`;
              const preenchido = resumo.preenchidos?.[p]?.[f.campo];
              const valor = digitado[p]?.[f.campo] ?? "";
              const mudar = (v: string) => setDigitado((d) => ({ ...d, [p]: { ...(d[p] || {}), [f.campo]: v } }));
              const placeholder = preenchido ? "•••••••• configurado (digite só para trocar)" : f.opcional ? "opcional" : "";
              return (
                <div key={f.campo} className="space-y-1">
                  <Label htmlFor={id} className="text-xs">
                    {f.rotulo}
                  </Label>
                  {f.multilinha ? (
                    <Textarea id={id} rows={3} value={valor} placeholder={placeholder} onChange={(e) => mudar(e.target.value)} autoComplete="off" spellCheck={false} />
                  ) : (
                    <Input id={id} type="password" value={valor} placeholder={placeholder} onChange={(e) => mudar(e.target.value)} autoComplete="new-password" />
                  )}
                </div>
              );
            })}
            <div className="space-y-1">
              <Label className="text-xs">Endereço do aviso automático (webhook)</Label>
              <div className="flex gap-2">
                <Input readOnly value={resumo.webhooks[p]} id={`assinatura-${p}-webhook`} className="text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    navigator.clipboard?.writeText(resumo.webhooks[p]);
                    toast({ title: "Endereço copiado" });
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-end">
              {testes[p] && (
                <span id={`assinatura-${p}-teste`} className={`text-xs flex items-start gap-1 mr-auto break-all ${testes[p].ok ? "text-green-700" : "text-red-600"}`}>
                  {testes[p].ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
                  {testes[p].detalhe}
                </span>
              )}
              {resumo.completos[p] && (
                <Button type="button" variant="ghost" size="sm" onClick={() => salvar([p])} disabled={salvando}>
                  Apagar acesso
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => salvar()} disabled={salvando}>
                Salvar acesso
              </Button>
              <Button type="button" size="sm" id={`assinatura-${p}-testar`} onClick={() => testar(p)} disabled={testando !== null || !resumo.completos[p]}>
                {testando === p ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                Testar conexão
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
