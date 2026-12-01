// Issue #148: quem pode ver qual Local. Admin/corretor veem todos (null = sem restrição).
// Financeiro vê SÓ os locais liberados para ele — e lista vazia significa NENHUM local (antes a
// tela do Financeiro tratava lista vazia como "sem restrição" e mostrava o dinheiro de todos).

export function locaisVisiveis(role: string | null | undefined, locaisLiberados: string[]): string[] | null {
  if (role !== "financial") return null;
  return [...locaisLiberados];
}

export function podeVerLocal(restricao: string[] | null, locationId: string | null | undefined): boolean {
  if (restricao === null) return true;
  return !!locationId && restricao.includes(locationId);
}
