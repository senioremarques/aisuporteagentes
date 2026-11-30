/**
 * Filtros SEM IA aplicados ao texto que os agentes devolvem ao usuario.
 *
 *  1) removerCaminhoLocal: nenhum link vscode:/file: nem caminho da maquina (C:\Users\...,
 *     /Users/..., Workspace\Projetos\...) chega ao usuario. Fica so o caminho relativo no
 *     repositorio: "snr-x-backend/.../Arquivo.java (linha 47)". Blocos ``` ficam intactos
 *     (so caminho absoluto dentro deles e tocado).
 *  2) aplicarPerfilExplicativo: perfil "explicativa" (sem codigo): tira blocos ```, referencias
 *     "Arquivo.ext (linha N)" e links de arquivo, sem destruir o restante do texto.
 *
 * Origem do link vscode: o steering Projetos/.kiro/steering/formato-resposta-codigo.md mandava
 * gerar o link (corrigido em 13/11/2026). Este filtro e a garantia em codigo, caso o modelo
 * volte a gerar. Todas as funcoes sao puras e nunca lancam excecao.
 */
import { log } from './log.js';
import { repoDoCaminho } from './estrutura-repos.js';

export type PerfilResposta = 'completa' | 'explicativa';

export const PERFIS_RESPOSTA: readonly PerfilResposta[] = ['completa', 'explicativa'];

export function perfilValido(v: unknown): v is PerfilResposta {
  return v === 'completa' || v === 'explicativa';
}

/** Perfil explicativo vale so para agentes de consulta e etapa 2 do investigador. */
const AGENTES_COM_PERFIL = new Set([
  'consulta-codigo',
  'consulta-documentacao',
  'consulta-kcs',
  'codigo-x-documentacao',
  'consulta-rotina-produto',
  'investigador-logs',
]);

export function perfilSeAplica(agenteId: string, etapa?: 'logs' | 'completa'): boolean {
  if (!AGENTES_COM_PERFIL.has(agenteId)) return false;
  if (agenteId === 'investigador-logs' && etapa === 'logs') return false;
  return true;
}

// ---------------------------------------------------------------------------
// Caminho local
// ---------------------------------------------------------------------------

const RE_LINK = /\[([^\]\n]*)\]\(\s*<?([^)\n]*?)>?\s*\)/g;
const RE_URL_LOCAL_SOLTA = /\b(?:vscode(?:-insiders)?|file):(?:\/\/)?[^\s)\]>"'`]+/gi;
const EXT = 'java|ts|js|sql|xml|properties|sdl|pdl|edl|json|ya?ml|html|scss|css|cs|py|kt|gradle|sh|ps1';

function decodificar(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s.replace(/%20/g, ' ');
  }
}

/** Destino de link que aponta para a maquina local (ou para arquivo, sem http). */
function destinoLocal(destino: string): boolean {
  const d = decodificar(destino).trim();
  if (/^(https?:|mailto:|#)/i.test(d)) return false;
  if (/^(vscode(-insiders)?|file):/i.test(d)) return true;
  if (/^\\\\/.test(d)) return true; // UNC
  if (/(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/.test(d)) return true;
  if (/(^|[\\/])(Users|home)[\\/]/.test(d)) return true;
  return new RegExp(`\\.(?:${EXT})(?::\\d+)?$`, 'i').test(d); // relativo apontando para arquivo
}

/**
 * Quantos segmentos de ESTRUTURA (produto/modulo/submodulo) vem antes do repo em `segs` (os segmentos
 * apos "Repositorios/"). Usa a descoberta real (qualquer profundidade); sem ela, o 1o segmento "snr-*";
 * sem nada disso, 1 nivel (comportamento antigo).
 */
function qtdEstrutura(segs: string[]): number {
  const limpos = segs.map((s) => s.replace(/[\\/]+$/, ''));
  try {
    for (let k = 0; k < limpos.length; k++) {
      const cand = limpos.slice(0, k + 1).join('/');
      const r = repoDoCaminho(`Repositorios/${cand}`);
      if (r && r.rel.toLowerCase() === cand.toLowerCase()) return k;
    }
  } catch {
    /* sem descoberta: cai no padrao de nome */
  }
  const i = limpos.findIndex((s) => /^snr-[\w.-]+$/i.test(s));
  if (i >= 0) return i;
  return Math.min(1, limpos.length);
}

/** Reduz um caminho absoluto ao trecho a partir do repositorio. */
function cortarAteRepo(s: string): string {
  const plano = decodificar(s).replace(/\\/g, '/');
  const m = plano.match(/Repositorios\/(.+)$/i);
  if (m) {
    const segs = m[1].split('/');
    return segs.slice(qtdEstrutura(segs)).join('/');
  }
  const r = plano.match(/(snr-[\w.-]+\/.*)$/i);
  if (r) return r[1];
  return plano;
}

/** A partir do destino (vscode://file/C:/.../Repositorios/<produto>/[<modulo>/]<repo>/.../Arq.java:47) monta "repo/.../Arq.java (linha 47)". */
function referenciaDoDestino(destino: string): string | null {
  const d = decodificar(destino).replace(/\\/g, '/');
  let m: RegExpMatchArray | null = null;
  const apos = d.match(/Repositorios\/(.+)$/i);
  if (apos) {
    const segs = apos[1].split('/');
    const k = qtdEstrutura(segs);
    if (segs.length > k) m = [apos[0], segs[k], segs.slice(k + 1).join('/')] as unknown as RegExpMatchArray;
  }
  if (!m) m = d.match(/(snr-[\w.-]+)\/(.*)$/i);
  if (!m) return null;
  const repo = m[1];
  const resto = m[2];
  const linha = resto.match(/:(\d+)(?::\d+)?$/);
  const semLinha = resto.replace(/:\d+(?::\d+)?$/, '');
  const arquivo = semLinha.split('/').filter(Boolean).pop() || '';
  if (!arquivo) return repo;
  const meio = semLinha.split('/').filter(Boolean).length > 1 ? '/.../' : '/';
  return `${repo}${meio}${arquivo}${linha ? ` (linha ${linha[1]})` : ''}`;
}

function rotuloLocal(rotulo: string, destino: string): string {
  let r = rotulo.trim();
  const temPrefixoAbsoluto = /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]|^\\\\|(^|[\\/])(Users|home)[\\/]|Repositorios[\\/]/i.test(r);
  if (temPrefixoAbsoluto) r = cortarAteRepo(r);
  else r = r.replace(/\\/g, '/');
  const vazio = r === '' || /^(\.\.\.|…)$/.test(r);
  const doDestino = referenciaDoDestino(destino);
  if (vazio) return doDestino ?? '';
  if (!/\(linhas?\s/i.test(r)) {
    const linha = decodificar(destino).match(/:(\d+)(?::\d+)?\s*$/);
    if (linha) r = `${r} (linha ${linha[1]})`;
  }
  return r;
}

/** Remove caminho absoluto solto (Windows, UNC, /Users, Workspace\Projetos). Vale dentro e fora de blocos. */
function limparAbsolutos(s: string): string {
  // Apos "Repositorios/": ate 6 segmentos de pasta (com espacos); descarta os de estrutura
  // (produto/modulo/submodulo) e mantem do repo em diante.
  const SEGS = '((?:[^\\\\/\\r\\n`|()[\\]]{1,60}[\\\\/]){1,6})';
  const semEstrutura = (_m: string, bloco: string): string => {
    const segs = bloco.match(/[^\\/]+[\\/]/g) ?? [];
    return segs.slice(qtdEstrutura(segs)).join('');
  };
  return s
    .replace(new RegExp(`(?<![A-Za-z0-9])[A-Za-z]:[\\\\/](?:[^\\\\/\\r\\n\`|]*[\\\\/])*?Repositorios[\\\\/]${SEGS}`, 'gi'), semEstrutura)
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/]Users[\\/][^\\/\r\n`|]+[\\/](?:(?:Desktop|Workspace|Projetos|Documents)[\\/])*/gi, '')
    .replace(/(?<![\w.:])\/(?:Users|home)\/[^/\s`|]+\/(?:(?:Desktop|Workspace|Projetos|Documents)\/)*/g, '')
    .replace(/\\\\[\w.$-]+\\[^\s`|]*/g, '')
    .replace(new RegExp(`(?:Workspace[\\\\/])?Projetos[\\\\/]Repositorios[\\\\/]${SEGS}`, 'gi'), semEstrutura)
    .replace(/Workspace[\\/]Projetos[\\/]/gi, '')
    .replace(new RegExp(`\\bRepositorios[\\\\/]${SEGS}`, 'g'), semEstrutura)
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s)\]"'`|]*/g, '');
}

function linhaSemCaminho(linha: string): string {
  let l = linha.replace(RE_LINK, (inteiro, rotulo: string, destino: string) =>
    destinoLocal(destino) ? rotuloLocal(rotulo, destino) : inteiro,
  );
  l = l.replace(RE_URL_LOCAL_SOLTA, (u) => referenciaDoDestino(u) ?? '');
  return limparAbsolutos(l);
}

/** Remove link/caminho local; mantem repo/.../Arquivo.java (linha N). Blocos ``` so perdem caminho absoluto. */
export function removerCaminhoLocal(texto: string): { texto: string; removidos: number } {
  try {
    if (typeof texto !== 'string' || !texto) return { texto: texto ?? '', removidos: 0 };
    let dentro = false;
    let removidos = 0;
    const saida = texto.split('\n').map((linha) => {
      const cr = linha.endsWith('\r') ? '\r' : '';
      const base = cr ? linha.slice(0, -1) : linha;
      if (/^\s*(```|~~~)/.test(base)) {
        dentro = !dentro; // linha de cerca: nao toca
        return linha;
      }
      const novo = dentro ? limparAbsolutos(base) : linhaSemCaminho(base);
      if (novo !== base) removidos++;
      return novo + cr;
    });
    return { texto: saida.join('\n'), removidos };
  } catch {
    return { texto, removidos: 0 };
  }
}

/** Aplica removerCaminhoLocal em todas as strings de um objeto JSON (parecer/rascunho). Nao muta o original. */
export function filtrarStringsProfundo<T>(valor: T): T {
  try {
    const visitar = (v: unknown): unknown => {
      if (typeof v === 'string') return removerCaminhoLocal(v).texto;
      if (Array.isArray(v)) return v.map(visitar);
      if (v && typeof v === 'object') {
        const o: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(v as Record<string, unknown>)) o[k] = visitar(x);
        return o;
      }
      return v;
    };
    return visitar(valor) as T;
  } catch {
    return valor;
  }
}

// ---------------------------------------------------------------------------
// Perfil explicativo (sem codigo)
// ---------------------------------------------------------------------------

const RE_ARQUIVO = new RegExp(
  `[\\w./\\\\-]*[\\w-]\\.(?:${EXT})(?![\\w])(?::\\d+(?::\\d+)?)?(?:\\s*\\((?:linhas?|lines?)\\s*~?\\d+(?:\\s*[-–]\\s*\\d+)?\\))?`,
  'gi',
);
const RE_LINHA_SOLTA = /\s*\((?:linhas?|lines?)\s*~?\d+(?:\s*[-–]\s*\d+)?\)/gi;
const FRAMEWORKS_JS = /^(node|vue|next|nuxt|react|express|angular|three|d3)\.js$/i;

function pareceArquivo(rotulo: string): boolean {
  return new RegExp(`\\.(?:${EXT})(?![\\w])`, 'i').test(rotulo) || /\((?:linhas?|lines?)\s/i.test(rotulo) || /\.\.\.\//.test(rotulo);
}

function limparLinhaExplicativa(linha: string, contagem: { referencias: number }): string {
  // protege URLs http(s) (ex.: documentacao .html) durante a limpeza
  const urls: string[] = [];
  let l = linha.replace(/https?:\/\/[^\s)\]>"']+/gi, (u) => {
    urls.push(u);
    return `\uE000${urls.length - 1}\uE000`;
  });
  l = l.replace(RE_LINK, (inteiro, rotulo: string, destino: string) => {
    const http = /\uE000\d+\uE000/.test(destino); // destino http(s) protegido acima
    if (pareceArquivo(rotulo)) {
      contagem.referencias++;
      return '';
    }
    if (http) return inteiro;
    if (destinoLocal(destino)) {
      contagem.referencias++;
      return rotulo;
    }
    return inteiro;
  });
  l = l.replace(/`([^`\n]+)`/g, (inteiro, interno: string) => {
    if (/[\\/]/.test(interno) || new RegExp(`\\.(?:${EXT})(?![\\w])`, 'i').test(interno)) {
      contagem.referencias++;
      return '';
    }
    return inteiro;
  });
  l = l.replace(RE_ARQUIVO, (m) => {
    if (FRAMEWORKS_JS.test(m)) return m;
    contagem.referencias++;
    return '';
  });
  l = l.replace(RE_LINHA_SOLTA, () => {
    contagem.referencias++;
    return '';
  });
  l = l
    .replace(/\(\s*\)/g, '')
    .replace(/(\S) {2,}/g, '$1 ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/[ \t]+$/, '');
  return l.replace(/\uE000(\d+)\uE000/g, (_m, i: string) => urls[Number(i)] ?? '');
}

function tirarBlocos(texto: string): { texto: string; blocos: number } {
  let dentro = false;
  let blocos = 0;
  let tirouBloco = false;
  const saida: string[] = [];
  for (const linha of texto.split('\n')) {
    if (/^\s*(```|~~~)/.test(linha)) {
      if (!dentro) {
        blocos++;
        tirouBloco = true;
      }
      dentro = !dentro;
      continue;
    }
    if (dentro) continue;
    if (tirouBloco && linha.trim() !== '') {
      // a frase que apresentava o bloco ("...assim:") nao fica com ":" solto
      for (let i = saida.length - 1; i >= 0; i--) {
        if (saida[i].trim() === '') continue;
        if (/:\s*$/.test(saida[i])) saida[i] = saida[i].replace(/:\s*$/, '.');
        break;
      }
      tirouBloco = false;
    }
    saida.push(linha);
  }
  return { texto: saida.join('\n'), blocos };
}

function colapsarBrancos(texto: string): string {
  return texto.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** Perfil explicativo: tira blocos ```, referencias arquivo.ext (linha N) e links de arquivo. Nunca devolve vazio. */
export function aplicarPerfilExplicativo(texto: string): { texto: string; blocos: number; referencias: number } {
  try {
    if (typeof texto !== 'string' || !texto.trim()) return { texto: texto ?? '', blocos: 0, referencias: 0 };
    const semBlocos = tirarBlocos(texto);
    const contagem = { referencias: 0 };
    const linhas: string[] = [];
    for (const linha of semBlocos.texto.split('\n')) {
      const limpa = limparLinhaExplicativa(linha, contagem);
      // linha que so tinha referencia/marcadores (ex.: "- [X.java](...)") some
      if (limpa !== linha && limpa.replace(/[\s\-*_>:|`#.()[\]]+/g, '') === '') continue;
      linhas.push(limpa);
    }
    const final = colapsarBrancos(linhas.join('\n'));
    if (!final) {
      const alternativa = colapsarBrancos(semBlocos.texto);
      return { texto: alternativa || texto, blocos: semBlocos.blocos, referencias: contagem.referencias };
    }
    return { texto: final, blocos: semBlocos.blocos, referencias: contagem.referencias };
  } catch {
    return { texto, blocos: 0, referencias: 0 };
  }
}

// ---------------------------------------------------------------------------
// Atalho usado pelas rotas
// ---------------------------------------------------------------------------

export interface OpcoesFiltro {
  agenteId: string;
  perfil: PerfilResposta;
  etapa?: 'logs' | 'completa';
  /** Se informado, registra a contagem (nunca o conteudo) no log do caso. */
  caso?: string;
}

/** try/catch interno: se algo falhar, devolve o texto original. */
export function filtrarRespostaAgente(texto: string, opcoes: OpcoesFiltro): string {
  try {
    if (typeof texto !== 'string' || !texto) return texto;
    const a = removerCaminhoLocal(texto);
    let saida = a.texto;
    let blocos = 0;
    let referencias = 0;
    const explicativo = opcoes.perfil === 'explicativa' && perfilSeAplica(opcoes.agenteId, opcoes.etapa);
    if (explicativo) {
      const b = aplicarPerfilExplicativo(saida);
      saida = b.texto;
      blocos = b.blocos;
      referencias = b.referencias;
    }
    if (opcoes.caso && (a.removidos > 0 || blocos > 0 || referencias > 0)) {
      log({
        caso: opcoes.caso,
        status: 'filtro_resposta',
        perfil_resposta: explicativo ? 'explicativa' : 'completa',
        caminhos: a.removidos,
        blocos,
        referencias,
      });
    }
    return saida;
  } catch {
    return texto;
  }
}
