/**
 * Imagens do caso: prints embutidos no PDF do ticket + imagens avulsas enviadas na tela.
 *
 * Como o PDF exportado do Zendesk e montado (verificado em tickets reais):
 *   - o texto continua sendo TEXTO (camada de texto do Chrome/Skia);
 *   - cada print e uma IMAGEM embutida, na resolucao original do print.
 * Por isso nao e preciso "fotografar" a pagina: extraimos o texto e as imagens
 * separadamente e marcamos no texto a posicao de cada print ([IMAGEM n]). Assim o
 * agente sabe a que comentario cada imagem pertence (o contexto nao se perde).
 *
 * Fluxo (usado pelas rotas):
 *   1. extrairTextoBruto(arquivo, coletor)  -> texto com tokens de imagem
 *   2. coletor.organizar()                  -> dedupe, descarte de icones/banners, numeracao
 *   3. coletor.resolver(texto)              -> troca tokens por [IMAGEM n]
 *   4. await coletor.executarOcr()          -> OCR local gratuito (tesseract, portugues)
 *   5. coletor.gravar(caseId) (opcional)    -> PNGs numa pasta temporaria p/ o agente abrir
 *   6. coletor.secaoPrompt(...)             -> indice das imagens (contexto + OCR)
 *   7. coletor.limpar()                     -> apaga a pasta temporaria
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { PNG } from 'pngjs';

// ---------------------------------------------------------------------------
// Configuracao (env)
// ---------------------------------------------------------------------------
function num(nome: string, padrao: number): number {
  const n = Number((process.env[nome] || '').trim());
  return Number.isFinite(n) && n >= 0 && (process.env[nome] || '').trim() !== '' ? Math.floor(n) : padrao;
}

/** Maximo de imagens relevantes processadas (OCR) por analise. */
export const maxImagensPorAnalise = (): number => num('MAX_IMAGENS_POR_ANALISE', 30);
/** Maximo de imagens que o agente pode ABRIR (consome creditos) quando o envio esta ligado. */
export const maxImagensAgente = (): number => num('MAX_IMAGENS_AGENTE', 5);
/** Tempo total de OCR por analise (ms). Imagens alem disso ficam sem OCR. */
const tempoMaxOcr = (): number => num('OCR_TEMPO_MAX_MS', 90_000);
const maxCharsOcrImagem = (): number => num('MAX_CHARS_OCR_IMAGEM', 600);
const maxCharsOcrTotal = (): number => num('MAX_CHARS_OCR_TOTAL', 5000);
const ocrHabilitado = (): boolean => (process.env.OCR_HABILITADO || 'true').trim().toLowerCase() !== 'false';

/** Uma imagem que aparece mais vezes que isso no ticket e assinatura/banner de e-mail. */
const REPETICOES_BANNER = 3;
/** Abaixo disso e icone/avatar/logo (sem valor para a analise). */
const MIN_LADO_PX = 48;
const MIN_AREA_PX = 20_000;

const DIR_TMP = resolve(process.cwd(), process.env.IMAGENS_TMP_DIR || './tmp/imagens');
/** Pastas temporarias esquecidas (queda do processo) sao apagadas depois disso. */
const IDADE_MAX_PASTA_MS = 2 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------
export interface ImagemCaso {
  /** Numero exibido ao agente (1..n), so para imagens relevantes. */
  numero: number;
  /** Ex.: 'ticket.pdf, pagina 3' ou 'print.png (enviada na tela)'. */
  origem: string;
  largura: number;
  altura: number;
  /** Texto do ticket logo antes do print (so imagens de PDF). */
  contexto?: string;
  /** Texto lido pelo OCR local (pode conter erros). */
  ocr?: string;
  ocrConfianca?: number;
  /** Quantas vezes o mesmo print aparece no ticket. */
  repeticoes: number;
  /** Caminho absoluto do arquivo gravado para o agente (quando o envio esta ligado). */
  arquivo?: string;
}

interface Candidata {
  hash: string;
  origem: string;
  largura: number;
  altura: number;
  contexto?: string;
  repeticoes: number;
  avulsa: boolean;
  /** Bytes prontos para gravar/OCR (PNG para imagens do PDF; original para avulsas). */
  bytes: Buffer;
  extensao: 'png' | 'jpg';
  numero?: number;
  descartada?: 'pequena' | 'repetida' | 'excedente';
  ocr?: string;
  ocrConfianca?: number;
  arquivo?: string;
}

/**
 * Cache do OCR por hash do print (em memoria, 2 h). As rodadas de complemento do
 * Criador de Tarefas reenviam o mesmo PDF: sem cache, cada rodada refaria o OCR.
 */
const CACHE_OCR = new Map<string, { ocr?: string; confianca?: number; em: number }>();
const CACHE_OCR_TTL_MS = 2 * 60 * 60 * 1000;
const CACHE_OCR_MAX = 300;

function lerCacheOcr(hash: string) {
  const c = CACHE_OCR.get(hash);
  if (!c) return undefined;
  if (Date.now() - c.em > CACHE_OCR_TTL_MS) {
    CACHE_OCR.delete(hash);
    return undefined;
  }
  return c;
}

function gravarCacheOcr(hash: string, ocr: string | undefined, confianca: number | undefined): void {
  if (CACHE_OCR.size >= CACHE_OCR_MAX) {
    const maisAntigo = CACHE_OCR.keys().next().value;
    if (maisAntigo) CACHE_OCR.delete(maisAntigo);
  }
  CACHE_OCR.set(hash, { ocr, confianca, em: Date.now() });
}

const TOKEN = (hash: string) => `\u27E6IMG:${hash}\u27E7`;
const RE_TOKEN = /\u27E6IMG:([0-9a-f]{16})\u27E7/g;

// ---------------------------------------------------------------------------
// Coletor
// ---------------------------------------------------------------------------
export class ColetorImagens {
  private readonly porHash = new Map<string, Candidata>();
  private readonly ordem: Candidata[] = [];
  private pasta?: string;
  private ocrMs = 0;

  /** Registra uma imagem e devolve o token a inserir no texto. */
  registrar(c: Omit<Candidata, 'repeticoes'>): string {
    const existente = this.porHash.get(c.hash);
    if (existente) {
      existente.repeticoes++;
    } else {
      const nova: Candidata = { ...c, repeticoes: 1 };
      this.porHash.set(c.hash, nova);
      this.ordem.push(nova);
    }
    return TOKEN(c.hash);
  }

  /** Imagem avulsa (PNG/JPG enviado na tela). Sempre relevante: o analista escolheu. */
  registrarAvulsa(nomeArquivo: string, buffer: Buffer): string {
    const ext = /\.png$/i.test(nomeArquivo) ? 'png' : 'jpg';
    const dim = dimensoes(buffer);
    return this.registrar({
      hash: hashDe(buffer),
      origem: `${nomeSeguro(nomeArquivo)} (enviada na tela)`,
      largura: dim.largura,
      altura: dim.altura,
      avulsa: true,
      bytes: buffer,
      extensao: ext,
    });
  }

  /** Dedupe ja feito no registro; aqui descarta icones/banners, aplica o teto e numera. */
  organizar(): void {
    const max = maxImagensPorAnalise();
    let n = 0;
    for (const c of this.ordem) {
      if (!c.avulsa && (Math.min(c.largura, c.altura) < MIN_LADO_PX || c.largura * c.altura < MIN_AREA_PX)) {
        c.descartada = 'pequena';
      } else if (!c.avulsa && c.repeticoes >= REPETICOES_BANNER) {
        c.descartada = 'repetida';
      } else if (n >= max) {
        c.descartada = 'excedente';
      } else {
        c.numero = ++n;
      }
    }
  }

  /** Troca os tokens do texto por [IMAGEM n] (ou remove, se descartada). */
  resolver(texto: string): string {
    const vistos = new Set<string>();
    return texto.replace(RE_TOKEN, (_m, hash: string) => {
      const c = this.porHash.get(hash);
      if (!c || c.numero === undefined) return '';
      const repetida = vistos.has(hash);
      vistos.add(hash);
      return repetida ? `[IMAGEM ${c.numero} (mesmo print repetido)]` : `[IMAGEM ${c.numero}]`;
    });
  }

  relevantes(): Candidata[] {
    return this.ordem.filter((c) => c.numero !== undefined);
  }

  /** Numeros das imagens relevantes (para validar citacoes da IA). */
  numeros(): Set<number> {
    return new Set(this.relevantes().map((c) => c.numero as number));
  }

  /** Print relevante como data URL (para a tela mostrar/copiar os prints citados). */
  dataUrl(numero: number): { origem: string; dataUrl: string } | undefined {
    const c = this.relevantes().find((x) => x.numero === numero);
    if (!c) return undefined;
    const mime = c.extensao === 'png' ? 'image/png' : 'image/jpeg';
    return { origem: c.origem, dataUrl: `data:${mime};base64,${c.bytes.toString('base64')}` };
  }

  resumo(): { relevantes: number; descartadas: number; ocrMs: number } {
    const rel = this.relevantes().length;
    return { relevantes: rel, descartadas: this.ordem.length - rel, ocrMs: this.ocrMs };
  }

  /** OCR local, sequencial, com orcamento de tempo. Falhas nao interrompem a analise. */
  async executarOcr(): Promise<void> {
    if (!ocrHabilitado()) return;
    const inicio = Date.now();
    // Prints ja lidos nas ultimas 2 h nao passam de novo pelo OCR.
    const alvo: Candidata[] = [];
    for (const c of this.relevantes()) {
      const cache = lerCacheOcr(c.hash);
      if (cache) {
        c.ocr = cache.ocr;
        c.ocrConfianca = cache.confianca;
      } else {
        alvo.push(c);
      }
    }
    if (!alvo.length) {
      this.ocrMs = Date.now() - inicio;
      return;
    }
    let worker: Awaited<ReturnType<typeof criarWorker>> | undefined;
    try {
      worker = await criarWorker();
      for (const c of alvo) {
        if (Date.now() - inicio > tempoMaxOcr()) break;
        try {
          const { data } = await worker.recognize(c.bytes);
          c.ocr = limparOcr(data.text);
          c.ocrConfianca = Math.round(data.confidence);
        } catch {
          c.ocr = undefined;
        }
        gravarCacheOcr(c.hash, c.ocr, c.ocrConfianca);
      }
    } catch {
      // OCR indisponivel: segue sem OCR (as imagens continuam listadas).
    } finally {
      await worker?.terminate().catch(() => undefined);
      this.ocrMs = Date.now() - inicio;
    }
  }

  /** Grava as imagens relevantes numa pasta temporaria do caso (para o agente abrir). */
  gravar(caseId: string): void {
    limparPastasAntigas();
    const pasta = join(DIR_TMP, `${caseId.replace(/[^A-Za-z0-9_-]/g, '')}-${Date.now()}`);
    mkdirSync(pasta, { recursive: true });
    this.pasta = pasta;
    for (const c of this.relevantes()) {
      const arq = join(pasta, `imagem-${String(c.numero).padStart(2, '0')}.${c.extensao}`);
      writeFileSync(arq, c.bytes);
      c.arquivo = arq;
    }
  }

  /** Apaga a pasta temporaria do caso (chamar no finally da analise). */
  limpar(): void {
    if (this.pasta) {
      rmSync(this.pasta, { recursive: true, force: true });
      this.pasta = undefined;
    }
  }

  /**
   * Secao do prompt com o indice das imagens. enviar=true libera o agente a abrir
   * ate maxImagensAgente() arquivos; enviar=false o limita ao OCR.
   */
  secaoPrompt(enviar: boolean): string {
    const rel = this.relevantes();
    if (!rel.length) return '';
    const { descartadas } = this.resumo();
    const max = maxImagensAgente();
    const podeAbrir = enviar && rel.some((c) => c.arquivo) && max > 0;

    const l: string[] = [
      '',
      `### IMAGENS DO CASO (${rel.length} prints${descartadas ? `; ${descartadas} icones/banners repetidos ignorados` : ''})`,
      'O texto do ticket marca onde cada print aparece com [IMAGEM n]. Para cada imagem: origem,',
      'contexto (texto logo antes do print) e o texto lido por OCR local (pode ter erros de leitura).',
      'Regras para imagens:',
      '- Afirme so o que esta visivel. Valor lido apenas por OCR deve ser citado como "lido por OCR".',
      '- Nao reproduza dados pessoais que aparecam nos prints (nomes, CPF, e-mails) alem do minimo.',
      '- Ao citar uma evidencia de imagem, referencie-a como "IMAGEM n".',
    ];
    if (podeAbrir) {
      l.push(
        `- Voce PODE abrir no maximo ${max} imagens com fs_read (modo Image), no caminho`,
        '  "Pasta das imagens" + nome do "arquivo".',
        '  Escolha as que sustentam a analise (telas de configuracao, grades com valores, mensagens de',
        '  erro), usando o contexto e o OCR para decidir. Nao abra imagens decorativas. Essas leituras',
        `  tem limite proprio (${max}) e nao entram no orcamento de chamadas de ferramenta.`,
        '  Quando abrir, prefira o que voce ve ao texto do OCR e diga quais IMAGENS abriu.',
      );
    } else {
      l.push(
        '- As imagens NAO foram enviadas para leitura visual: use apenas o OCR. Se a conclusao depender',
        '  de um print ilegivel no OCR, diga isso e sugira reenviar com "Enviar imagens ao agente".',
      );
    }

    if (podeAbrir && this.pasta) l.push(`Pasta das imagens: ${this.pasta}`);

    let orcamento = maxCharsOcrTotal();
    for (const c of rel) {
      const cab = [`- IMAGEM ${c.numero} | ${c.origem} | ${c.largura}x${c.altura}px`];
      if (c.repeticoes > 1) cab.push(`aparece ${c.repeticoes}x`);
      if (podeAbrir && c.arquivo) cab.push(`arquivo: ${basename(c.arquivo)}`);
      l.push(cab.join(' | '));
      if (c.contexto) l.push(`  Contexto: "${c.contexto}"`);
      if (c.ocr) {
        const corte = Math.max(0, Math.min(maxCharsOcrImagem(), orcamento));
        const txt = c.ocr.length > corte ? `${c.ocr.slice(0, corte)}...` : c.ocr;
        orcamento -= txt.length;
        l.push(corte > 0 ? `  OCR (confianca ${c.ocrConfianca ?? '?'}%): "${txt}"` : '  OCR: (omitido para reduzir tamanho)');
      } else {
        l.push('  OCR: (sem texto legivel ou nao processado)');
      }
    }
    return l.join('\n');
  }
}

// ---------------------------------------------------------------------------
// PDF: texto por linhas + imagens embutidas na posicao em que aparecem
// ---------------------------------------------------------------------------
type Mat = [number, number, number, number, number, number];
const multiplicar = (m: Mat, n: number[]): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

interface Entrada {
  y: number;
  x: number;
  texto?: string;
  imagem?: { nome: string; global: boolean };
}

/**
 * Extrai o texto do PDF (em linhas, na ordem de leitura) e, se houver coletor,
 * registra as imagens embutidas inserindo um token na posicao vertical de cada uma.
 */
export async function extrairPdfComImagens(
  nomeArquivo: string,
  buffer: Buffer,
  coletor?: ColetorImagens,
): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { OPS } = pdfjs;
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    // Garante pixels crus (data) em vez de ImageBitmap no Node.
    isOffscreenCanvasSupported: false,
    verbosity: 0,
  }).promise;

  const paginas: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const entradas: Entrada[] = [];

      const tc = await page.getTextContent();
      for (const it of tc.items as any[]) {
        if (typeof it.str === 'string' && it.str.trim()) {
          entradas.push({ y: it.transform[5], x: it.transform[4], texto: it.str });
        }
      }

      if (coletor) {
        const ol = await page.getOperatorList();
        let ctm: Mat = [1, 0, 0, 1, 0, 0];
        const pilha: Mat[] = [];
        for (let i = 0; i < ol.fnArray.length; i++) {
          const fn = ol.fnArray[i];
          const a = ol.argsArray[i];
          if (fn === OPS.save) pilha.push(ctm);
          else if (fn === OPS.restore) ctm = pilha.pop() ?? ctm;
          else if (fn === OPS.transform) ctm = multiplicar(ctm, a);
          else if (fn === OPS.paintImageXObject) {
            // Topo da imagem (o PDF mede y de baixo para cima).
            entradas.push({ y: ctm[5] + Math.abs(ctm[3]), x: ctm[4], imagem: { nome: a[0], global: String(a[0]).startsWith('g_') } });
          }
        }
      }

      // Ordem de leitura: de cima para baixo; na mesma linha, da esquerda para a direita.
      entradas.sort((p, q) => (Math.abs(q.y - p.y) > 2 ? q.y - p.y : p.x - q.x));

      const linhas: string[] = [];
      let atual: string[] = [];
      let yAtual: number | undefined;
      const fecharLinha = () => {
        const linha = atual.join(' ').replace(/\s+/g, ' ').trim();
        // Cabecalho/rodape de impressao se repete em toda pagina: mantem so na primeira.
        if (linha && !(n > 1 && ehCabecalhoPagina(linha))) linhas.push(linha);
        atual = [];
      };
      for (const e of entradas) {
        if (e.texto !== undefined) {
          if (yAtual === undefined || Math.abs(yAtual - e.y) > 2) {
            fecharLinha();
            yAtual = e.y;
          }
          atual.push(e.texto);
          continue;
        }
        fecharLinha();
        yAtual = undefined;
        if (!coletor || !e.imagem) continue;
        const img = await obterImagem(page, e.imagem.nome, e.imagem.global);
        const png = img ? paraPng(img) : null;
        if (!png) continue;
        const token = coletor.registrar({
          hash: hashDe(png.bruto, `${png.largura}x${png.altura}`),
          origem: `${nomeSeguro(nomeArquivo)}, pagina ${n}`,
          largura: png.largura,
          altura: png.altura,
          contexto: contextoDe(linhas, paginas),
          avulsa: false,
          bytes: png.arquivo,
          extensao: 'png',
        });
        linhas.push(token);
      }
      fecharLinha();
      paginas.push(linhas.join('\n'));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return paginas.join('\n').trim();
}

/** Ultimos ~180 caracteres de texto antes do print (pagina atual ou anterior). */
function contextoDe(linhas: string[], paginasAnteriores: string[]): string | undefined {
  const fonte = [...(paginasAnteriores.slice(-1)[0] || '').split('\n'), ...linhas]
    .filter((l) => l && !l.includes('\u27E6IMG:') && !ehCabecalhoPagina(l));
  const txt = fonte.slice(-4).join(' ').replace(/\s+/g, ' ').replace(/"/g, "'").trim();
  if (!txt) return undefined;
  return txt.length > 150 ? `...${txt.slice(-150)}` : txt;
}

/** Cabecalho/rodape que o navegador imprime em cada pagina do PDF do Zendesk. */
export function ehCabecalhoPagina(linha: string): boolean {
  return (
    /^about:blank\b/i.test(linha) ||
    /^\d{1,2}\/\d{1,2}\/\d{4},?\s*\d{1,2}:\d{2}\s+#\d+/.test(linha) ||
    /^\d+\s*\/\s*\d+$/.test(linha)
  );
}

function obterImagem(page: any, nome: string, global: boolean): Promise<any | null> {
  return new Promise((ok) => {
    const store = global ? page.commonObjs : page.objs;
    const timer = setTimeout(() => ok(null), 5000);
    try {
      store.get(nome, (img: any) => {
        clearTimeout(timer);
        ok(img ?? null);
      });
    } catch {
      clearTimeout(timer);
      ok(null);
    }
  });
}

/** Converte a imagem decodificada pelo pdf.js (kind 1/2/3) em PNG. */
function paraPng(img: any): { largura: number; altura: number; bruto: Uint8Array; arquivo: Buffer } | null {
  const w: number = img?.width;
  const h: number = img?.height;
  const data: Uint8Array | Uint8ClampedArray | undefined = img?.data;
  if (!w || !h || !data) return null;
  const png = new PNG({ width: w, height: h });
  const out = png.data;
  if (img.kind === 1) {
    // GRAYSCALE_1BPP: bits empacotados por linha.
    const porLinha = (w + 7) >> 3;
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const bit = (data[yy * porLinha + (xx >> 3)] >> (7 - (xx & 7))) & 1;
        const v = bit ? 255 : 0;
        const o = (yy * w + xx) * 4;
        out[o] = out[o + 1] = out[o + 2] = v;
        out[o + 3] = 255;
      }
    }
  } else {
    const bpp = img.kind === 3 ? 4 : 3;
    if (data.length < w * h * bpp) return null;
    for (let p = 0; p < w * h; p++) {
      out[p * 4] = data[p * bpp];
      out[p * 4 + 1] = data[p * bpp + 1];
      out[p * 4 + 2] = data[p * bpp + 2];
      out[p * 4 + 3] = bpp === 4 ? data[p * 4 + 3] : 255;
    }
  }
  return { largura: w, altura: h, bruto: data as Uint8Array, arquivo: PNG.sync.write(png) };
}

// ---------------------------------------------------------------------------
// Utilitarios
// ---------------------------------------------------------------------------
function hashDe(dados: Uint8Array, extra = ''): string {
  return createHash('sha1').update(dados).update(extra).digest('hex').slice(0, 16);
}

function nomeSeguro(nome: string): string {
  return nome.replace(/[\r\n"]/g, ' ').slice(0, 80);
}

/** Largura/altura de PNG ou JPEG lendo so o cabecalho (sem decodificar). */
function dimensoes(b: Buffer): { largura: number; altura: number } {
  try {
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) {
      return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const marca = b[i + 1];
        const tam = b.readUInt16BE(i + 2);
        if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
          return { altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) };
        }
        i += 2 + tam;
      }
    }
  } catch {
    // cabecalho invalido
  }
  return { largura: 0, altura: 0 };
}

/** Remove linhas de ruido do OCR (icones lidos como simbolos) e compacta. */
function limparOcr(texto: string): string {
  return texto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => (l.match(/[\p{L}\p{N}]/gu) || []).length >= 3)
    .join(' / ')
    .replace(/"/g, "'");
}

const requireLocal = createRequire(import.meta.url);

/** Worker do tesseract com o idioma portugues local (sem download). */
async function criarWorker() {
  const { createWorker } = await import('tesseract.js');
  const langPath = join(dirname(requireLocal.resolve('@tesseract.js-data/por/package.json')), '4.0.0_best_int');
  const cachePath = resolve(process.cwd(), './tmp/tesseract-cache');
  mkdirSync(cachePath, { recursive: true });
  return createWorker('por', 1, { langPath, gzip: true, cachePath });
}

/** Apaga pastas temporarias de analises interrompidas (queda/timeout do processo). */
function limparPastasAntigas(): void {
  try {
    for (const nome of readdirSync(DIR_TMP)) {
      const p = join(DIR_TMP, nome);
      if (Date.now() - statSync(p).mtimeMs > IDADE_MAX_PASTA_MS) rmSync(p, { recursive: true, force: true });
    }
  } catch {
    // pasta ainda nao existe
  }
}
