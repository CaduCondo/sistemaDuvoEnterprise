import { cn } from "@/lib/utils";
import { Html, Head, Main, NextScript } from "next/document";
import { SEOElements } from "@/components/SEO";

export default function Document() {
  return (
    // #145: o site é em português. Com lang="en" o Chrome oferecia traduzir "do inglês" e trocava
    // nomes de Locais (Signore→"Signo", Lemos→"Limões") e quebrava o botão "Salvando...", porque a
    // tradução reescreve os textos por baixo do React. Idioma certo + pedido de não traduzir.
    <Html lang="pt-BR" translate="no">
      <Head>
        <meta name="google" content="notranslate" />
        <SEOElements />
      </Head>
      <body
        className={cn(
          "min-h-screen w-full scroll-smooth bg-background text-foreground antialiased"
        )}
      >
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
