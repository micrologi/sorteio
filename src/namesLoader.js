/**
 * Carrega e analisa a lista de nomes do arquivo `nomes.txt` localizado na raiz do projeto.
 * @returns {Promise<string[]>} Lista de nomes válidos (um por linha).
 */
export async function loadNamesFromRoot() {
  const response = await fetch(`/nomes.txt?t=${Date.now()}`, {
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Não foi possível ler o arquivo nomes.txt (status ${response.status}).`);
  }

  const rawText = await response.text();
  const names = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return names;
}

