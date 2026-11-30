/**
 * Utilitarios de seguranca do backend.
 */

/**
 * Sanitiza um identificador de caso antes de usa-lo como nome de arquivo.
 *
 * Previne path traversal (ex.: "../../etc") e caracteres invalidos: aceita
 * apenas letras, numeros, hifen e underscore, com tamanho limitado.
 * Lanca erro se o valor for invalido — melhor recusar do que gravar em local
 * inesperado.
 */
export function sanitizarCaseId(valor: unknown): string {
  const s = String(valor ?? '').trim();
  if (!s) {
    throw new Error('caseId ausente.');
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(s)) {
    throw new Error(
      'caseId invalido. Use apenas letras, numeros, hifen ou underscore (ate 64 caracteres).',
    );
  }
  return s;
}
