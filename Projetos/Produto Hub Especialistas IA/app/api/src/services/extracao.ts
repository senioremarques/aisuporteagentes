/**
 * Extracao de texto dos arquivos enviados na interface.
 *
 * Suporta:
 *   - TXT e Markdown: decodifica o buffer como UTF-8.
 *   - PDF: extrai o texto com pdfjs-dist (pdf.js oficial da Mozilla), em linhas e na
 *     ordem de leitura. Com um ColetorImagens, tambem extrai os prints embutidos e
 *     marca no texto a posicao de cada um (ver imagens.ts).
 *   - PNG/JPG/JPEG: com coletor, viram imagens do caso (OCR local + envio opcional
 *     ao agente). Sem coletor, apenas um marcador.
 */
import { ColetorImagens, extrairPdfComImagens } from './imagens.js';

export type TipoArquivoSuportado = 'txt' | 'md' | 'pdf' | 'png' | 'jpg' | 'jpeg';

export const EXTENSOES_ACEITAS: TipoArquivoSuportado[] = [
  'txt',
  'md',
  'pdf',
  'png',
  'jpg',
  'jpeg',
];

export const EXTENSOES_IMAGEM = ['png', 'jpg', 'jpeg'];

export function extensaoDe(nomeArquivo: string): string {
  const idx = nomeArquivo.lastIndexOf('.');
  return idx >= 0 ? nomeArquivo.slice(idx + 1).toLowerCase() : '';
}

/** Teto de caracteres por ticket enviado ao agente (reduz consumo). Configuravel por env. */
const MAX_CHARS_TICKET = Number(process.env.MAX_CHARS_TICKET || 8000);

/**
 * Limpa ruido tipico de tickets exportados (Zendesk) para reduzir tokens:
 * - remove rodapes "about:blank", paginacao "1/7", timestamps de impressao;
 * - colapsa espacos e linhas em branco repetidas;
 * - remove linhas duplicadas consecutivas (cabecalhos que se repetem por pagina);
 * - aplica um teto de tamanho, preservando inicio e fim (onde estao problema e feedback).
 */
export function limparTexto(texto: string, maxChars = MAX_CHARS_TICKET): string {
  let t = texto
    .replace(/about:blank/gi, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{4},?\s*\d{1,2}:\d{2}\b/g, ' ') // datas de impressao
    .replace(/\bpage \d+ of \d+\b/gi, ' ')
    .replace(/\b\d+\s*\/\s*\d+\b/g, ' ') // "1/7"
    .replace(/[ \t\u00a0]+/g, ' ');

  // Remove linhas vazias/duplicadas consecutivas.
  const linhas = t.split(/\r?\n/).map((l) => l.trim());
  const saida: string[] = [];
  for (const l of linhas) {
    if (l === '' && saida[saida.length - 1] === '') continue;
    if (l !== '' && l === saida[saida.length - 1]) continue;
    saida.push(l);
  }
  t = saida.join('\n').trim();

  // Teto de tamanho: preserva o inicio (problema/consulta) e o fim (feedback/links).
  if (t.length > maxChars) {
    const cabeca = Math.floor(maxChars * 0.7);
    const cauda = maxChars - cabeca;
    t = t.slice(0, cabeca) + '\n[...trecho intermediario omitido para reduzir tamanho...]\n' + t.slice(-cauda);
  }
  return t;
}

/** Extrai e limpa o texto de um arquivo, sem tratar imagens (uso simples). */
export async function extrairTexto(nomeArquivo: string, buffer: Buffer): Promise<string> {
  return limparTexto(await extrairTextoBruto(nomeArquivo, buffer));
}

/**
 * Extrai o texto SEM limpar. Com coletor, registra as imagens (do PDF ou o proprio
 * arquivo de imagem) e devolve tokens de posicao: depois de coletor.organizar(),
 * aplique coletor.resolver(texto) e limparTexto(...).
 */
export async function extrairTextoBruto(
  nomeArquivo: string,
  buffer: Buffer,
  coletor?: ColetorImagens,
): Promise<string> {
  const ext = extensaoDe(nomeArquivo);

  switch (ext) {
    case 'txt':
    case 'md':
      return buffer.toString('utf-8');

    case 'pdf':
      return extrairPdf(nomeArquivo, buffer, coletor);

    case 'png':
    case 'jpg':
    case 'jpeg':
      if (coletor) return `Imagem enviada: ${coletor.registrarAvulsa(nomeArquivo, buffer)}`;
      return `[Imagem "${nomeArquivo}" recebida, sem leitura de imagem neste fluxo.]`;

    default:
      return `[Tipo de arquivo "${ext}" nao suportado.]`;
  }
}

async function extrairPdf(nomeArquivo: string, buffer: Buffer, coletor?: ColetorImagens): Promise<string> {
  try {
    const bruto = await extrairPdfComImagens(nomeArquivo, buffer, coletor);
    if (!bruto) {
      return `[PDF "${nomeArquivo}" sem texto nem imagens extraiveis.]`;
    }
    return bruto;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'erro desconhecido';
    return `[Falha ao extrair o PDF "${nomeArquivo}": ${msg}]`;
  }
}
