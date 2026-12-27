/**
 * Passo do CI "Limpar sobras da rodada" (27/dez/2026): roda UMA vez, depois
 * de todos os cenários -- inclusive quando a rodada falhou ou foi cortada no
 * meio, caso em que o AfterAll do Cucumber não chega a rodar.
 *
 *   npx ts-node --transpile-only -P e2e/tsconfig.json e2e/helpers/limpar-restos.cli.ts
 *
 * Trava: só roda contra o banco de DEV (supabase-environments.json).
 */
import * as fs from 'fs';
import * as path from 'path';
import DatabaseHelper from './database.helper';

async function main() {
  const envs = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', '..', 'supabase-environments.json'), 'utf8')
  );
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  if (!url.includes(envs.development) || url.includes(envs.production)) {
    console.error('[limpar-restos] RECUSADO: a URL não é a do banco de DEV.');
    process.exit(2);
  }
  // MASSA_DESDE = momento (ISO) em que a rodada começou, gravado pelo CI.
  await DatabaseHelper.limparRestosDaRodada(process.env.MASSA_DESDE || undefined);
}

main().catch((e) => {
  console.error('[limpar-restos] erro:', e.message);
  process.exit(3);
});
