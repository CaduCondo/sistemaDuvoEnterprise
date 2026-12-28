import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Testes unitários (contas puras, sem navegador nem banco).
 * Rodar: npm test
 * Os testes de tela (BDD) continuam em e2e/ e não passam por aqui.
 */
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    globals: true,
    environment: "node",
    // scripts/ci: regras puras do CI (sanity, histórico, e-mail) -- issue #157.
    include: ["src/**/__tests__/**/*.test.ts", "scripts/**/__tests__/**/*.test.ts"],
    // Cobertura (28/dez/2026): mede o que os testes unitários tocam nas pastas
    // de regra de negócio. Só mede e relata; ainda não barra por percentual.
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/services/**/*.ts"],
      exclude: ["**/__tests__/**"],
      reporter: ["text-summary", "json-summary"],
    },
    // Endereço falso: os testes unitários nunca falam com o banco, mas
    // alguns arquivos criam o cliente do Supabase só por serem importados.
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "chave-falsa-de-teste",
    },
  },
});
