/**
 * Descobre se um passo de validação ("Então ...") confere a TELA ou só os
 * DADOS (banco de dados / resposta do servidor). Pedido do Cadu (07/dez/2026,
 * issue #159): a evidência de um cenário tem que provar o que o título
 * promete. Quando a validação é feita direto no banco, a foto da tela no fim
 * do cenário mostrava só o painel inicial -- que não prova nada.
 *
 * Como funciona: lê o código dos step definitions (e2e/step-definitions) e,
 * para cada um, vê se o corpo mexe na tela (page, Page Objects, locator,
 * getBy..., toBeVisible...) -- direto ou por uma função auxiliar do mesmo
 * arquivo. O passo do cenário é casado com o step definition pela mesma
 * expressão que o Cucumber usa.
 *
 * Na dúvida (passo que não casou com nada) a resposta é "tela": nesse caso a
 * foto continua sendo tirada, como antes.
 */
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import {
  CucumberExpression,
  ParameterTypeRegistry,
  RegularExpression,
} from '@cucumber/cucumber-expressions';

export type TipoDeValidacao = 'tela' | 'dados';

// Sinais de que o código mexe na tela do navegador.
const MEXE_NA_TELA =
  /\bpage\b|[a-z]Page\b|\.locator\(|\bgetBy[A-Z]|\bLocator\b|toBeVisible|toBeHidden|toHaveText|toContainText|toHaveClass|toHaveValue|toHaveCount|toHaveURL|toBeChecked|toBeEnabled|toBeDisabled|waitForSelector|\.screenshot\(/;

type Definicao = { casa: (texto: string) => boolean; tela: boolean };

let definicoes: Definicao[] | null = null;

function carregar(): Definicao[] {
  const pasta = path.join(__dirname, '..', 'step-definitions');
  const registro = new ParameterTypeRegistry();
  const lista: Definicao[] = [];

  for (const arquivo of fs.readdirSync(pasta)) {
    if (!arquivo.endsWith('.ts')) continue;
    const fonte = fs.readFileSync(path.join(pasta, arquivo), 'utf8');
    const sf = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true);

    // 1) Funções auxiliares do arquivo (function x() / const x = () =>) e se
    //    elas mexem na tela.
    const auxiliares = new Map<string, string>();
    const juntarAuxiliares = (n: ts.Node) => {
      if (ts.isFunctionDeclaration(n) && n.name) auxiliares.set(n.name.text, n.getText(sf));
      if (
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer &&
        (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
      ) {
        auxiliares.set(n.name.text, n.initializer.getText(sf));
      }
      ts.forEachChild(n, juntarAuxiliares);
    };
    juntarAuxiliares(sf);

    const mexeNaTela = (corpo: string, visitados = new Set<string>()): boolean => {
      if (MEXE_NA_TELA.test(corpo)) return true;
      for (const m of corpo.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) {
        const nome = m[1];
        if (visitados.has(nome) || !auxiliares.has(nome)) continue;
        visitados.add(nome);
        if (mexeNaTela(auxiliares.get(nome)!, visitados)) return true;
      }
      return false;
    };

    // 2) Os step definitions (Given/When/Then('texto' ou /regex/, função)).
    const visitar = (n: ts.Node) => {
      if (
        ts.isCallExpression(n) &&
        ts.isIdentifier(n.expression) &&
        ['Given', 'When', 'Then', 'defineStep'].includes(n.expression.text) &&
        n.arguments.length >= 2
      ) {
        const a = n.arguments[0];
        let casa: ((t: string) => boolean) | null = null;
        try {
          if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) {
            const e = new CucumberExpression(a.text, registro);
            casa = (t) => e.match(t) !== null;
          } else if (ts.isRegularExpressionLiteral(a)) {
            const m = a.text.match(/^\/(.*)\/([a-z]*)$/s);
            if (m) {
              const e = new RegularExpression(new RegExp(m[1], m[2]), registro);
              casa = (t) => e.match(t) !== null;
            }
          }
        } catch {
          casa = null;
        }
        if (casa) {
          const corpo = n.arguments[n.arguments.length - 1].getText(sf);
          lista.push({ casa, tela: mexeNaTela(corpo) });
        }
      }
      ts.forEachChild(n, visitar);
    };
    visitar(sf);
  }
  return lista;
}

/** "tela" quando o passo confere algo na tela; "dados" quando só no banco/servidor. */
export function tipoDaValidacao(textoDoPasso: string): TipoDeValidacao {
  try {
    if (!definicoes) definicoes = carregar();
    const d = definicoes.find((x) => x.casa(textoDoPasso));
    if (!d) return 'tela';
    return d.tela ? 'tela' : 'dados';
  } catch {
    return 'tela';
  }
}
