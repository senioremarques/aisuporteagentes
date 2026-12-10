import { removerCaminhoLocal } from './filtro-resposta.js';

/**
 * Resposta parcial no estouro do teto de tempo (funcoes puras, sem I/O e sem IA).
 *
 * Quando o kiro-cli e cortado, o texto que o modelo ja escreveu depois da ultima ferramenta
 * pode ser aproveitado (em 5 de 10 timeouts de dezembro havia 1,7 a 6,3 mil caracteres).
 * Aqui ficam: a extracao desse texto, o aviso exibido ao analista e o resumo do que foi
 * consultado quando nao ha texto nenhum.
 */

export const AVISO_PARCIAL =
  'Resposta parcial: o tempo limite de 3 minutos acabou enquanto a resposta era escrita, ' +
  'então o final pode estar incompleto. O que não está acima deve ser tratado como não confirmado. ' +
  'Para completar, envie uma nova mensagem pedindo o que faltou ou envie de novo com menos anexos.';

const RE_TITULO = /^#{1,3}\s+\S/m;
const RE_FIM_DE_FRASE = /[.!?:;)\]"'`*…]$/;

/**
 * Devolve o trecho aproveitavel do texto escrito depois da ultima ferramenta, ou null.
 * - descarta o que vem antes do 1o titulo Markdown (narracao entre chamadas);
 * - exige `minChars` apos o titulo;
 * - remove a ultima linha se estiver cortada no meio (linha de tabela sem '|' final ou frase sem pontuacao).
 */
export function extrairParcial(texto: string, minChars = 600): string | null {
  if (typeof texto !== 'string' || !texto) return null;
  const m = RE_TITULO.exec(texto);
  if (!m) return null;
  let t = texto.slice(m.index).replace(/\r\n/g, '\n');
  if (t.trim().length < minChars) return null;

  // Texto terminado em quebra de linha: a ultima linha foi concluida pelo modelo.
  if (!t.endsWith('\n')) {
    const linhas = t.split('\n');
    const ultima = linhas[linhas.length - 1].trimEnd();
    const tabelaCortada = ultima.trimStart().startsWith('|') && !ultima.endsWith('|');
    const fraseCortada = ultima.trim() !== '' && !ultima.trimStart().startsWith('|') && !RE_FIM_DE_FRASE.test(ultima);
    if (tabelaCortada || fraseCortada) {
      linhas.pop();
      t = linhas.join('\n');
    }
  }
  t = t.trim();
  return t.length >= minChars ? t : null;
}

export interface FerramentaConsultada {
  nome: string;
  descricao: string;
  ok?: boolean;
}

/** Ultimo segmento de um caminho (nunca expoe a pasta da maquina). */
function nomeDoArquivo(caminho: string): string {
  const partes = caminho.replace(/\\/g, '/').split('/').filter(Boolean);
  return partes.length ? partes[partes.length - 1] : caminho;
}

/** Host + caminho da URL, sem query nem fragmento. */
function urlLimpa(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').slice(0, 160);
}

function unicos(lista: string[]): string[] {
  return [...new Set(lista)];
}

/**
 * Resume em Markdown o que o agente consultou antes do corte, a partir das descricoes ja
 * registradas por descreverFerramenta. Passa por removerCaminhoLocal: nenhum caminho local sai.
 */
export function resumirPesquisa(ferramentas: FerramentaConsultada[]): string {
  const lista = Array.isArray(ferramentas) ? ferramentas : [];
  const repos: string[] = [];
  const paginas: string[] = [];
  const arquivos: string[] = [];
  let pastas = 0;
  let webs = 0;
  let falhas = 0;

  for (const f of lista) {
    const d = String(f?.descricao ?? '');
    if (f?.ok === false) falhas++;
    const proj = /no projeto (\S+)/.exec(d);
    if (proj && /(search_graph|query_graph|get_code_snippet|get_file_outline|trace_path)/i.test(d)) {
      const i = proj[1].indexOf('snr-');
      if (i >= 0) repos.push(proj[1].slice(i).replace(/[^\w.-]+$/, ''));
      continue;
    }
    const pag = /^Abriu a pagina (\S+)/.exec(d);
    if (pag) {
      paginas.push(urlLimpa(pag[1]));
      continue;
    }
    const arq = /^Leu o arquivo (.+)$/.exec(d);
    if (arq) {
      arquivos.push(nomeDoArquivo(arq[1].trim()));
      continue;
    }
    if (/^Listou a pasta/.test(d)) {
      pastas++;
      continue;
    }
    if (/^Pesquisou na web/.test(d)) webs++;
  }

  const linhas: string[] = [`**O que foi consultado antes do corte** (${lista.length} chamada(s) de ferramenta${falhas ? `, ${falhas} com falha` : ''}):`];
  const r = unicos(repos);
  if (r.length) linhas.push(`- Repositórios consultados no índice: ${r.slice(0, 10).join(', ')}${r.length > 10 ? ` e mais ${r.length - 10}` : ''}.`);
  const p = unicos(paginas);
  if (p.length) linhas.push(`- Páginas abertas: ${p.slice(0, 5).join('; ')}${p.length > 5 ? ` e mais ${p.length - 5}` : ''}.`);
  const a = unicos(arquivos);
  if (a.length) linhas.push(`- Arquivos lidos: ${a.slice(0, 10).join(', ')}${a.length > 10 ? ` e mais ${a.length - 10}` : ''}.`);
  if (pastas) linhas.push(`- Pastas listadas: ${pastas}.`);
  if (webs) linhas.push(`- Pesquisas na web: ${webs}.`);
  if (!lista.length) linhas.push('- Nenhuma ferramenta tinha sido chamada ainda (o tempo acabou na partida ou no raciocínio inicial).');

  return removerCaminhoLocal(linhas.join('\n')).texto;
}
