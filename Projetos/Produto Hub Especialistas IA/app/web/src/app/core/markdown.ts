/**
 * Conversor de Markdown -> HTML seguro, sem dependencia externa.
 *
 * Objetivo: deixar o resultado dos agentes (texto Markdown) bonito na tela,
 * mantendo o texto original intacto para exportacao/copia. NAO e um parser
 * completo de Markdown; cobre o que os agentes usam: titulos, negrito, italico,
 * codigo, links, listas, citacoes e paragrafos.
 *
 * Seguranca: todo o texto e escapado ANTES de aplicar a formatacao. Nenhum HTML
 * do conteudo do agente e interpretado — so a formatacao que geramos aqui.
 */

/** Escapa caracteres perigosos para uso como HTML. */
function escaparHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Defesa no front: link com destino que nao seja http(s)/mailto/# (ex.: vscode://, file://, C:\...)
 * vira so o rotulo; URL vscode:/file: solta e prefixo de caminho da maquina (C:\Users\..., /Users/...)
 * sao removidos. Blocos ``` so perdem caminho absoluto. O backend ja filtra; isto cobre respostas
 * antigas e qualquer rota esquecida. Nunca lanca.
 */
export function limparReferenciasLocais(md: string): string {
  try {
    if (typeof md !== 'string' || !md) return md;
    const abs = (s: string) =>
      s
        .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/](?:[^\\/\r\n`|]*[\\/])*?Repositorios[\\/][^\\/\r\n`|]+[\\/]/gi, '')
        .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/]Users[\\/][^\\/\r\n`|]+[\\/](?:(?:Desktop|Workspace|Projetos|Documents)[\\/])*/gi, '')
        .replace(/(?<![\w.:])\/(?:Users|home)\/[^/\s`|]+\/(?:(?:Desktop|Workspace|Projetos|Documents)\/)*/g, '')
        .replace(/(?:Workspace[\\/])?Projetos[\\/]Repositorios[\\/][^\\/\r\n`|]+[\\/]/gi, '')
        .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s)\]"'`|]*/g, '');
    let dentro = false;
    return md
      .split('\n')
      .map((linha) => {
        if (/^\s*(```|~~~)/.test(linha)) {
          dentro = !dentro;
          return linha;
        }
        if (dentro) return abs(linha);
        const semLink = linha
          .replace(/\[([^\]\n]*)\]\(\s*<?([^)\n]*?)>?\s*\)/g, (inteiro, rotulo: string, destino: string) =>
            /^(https?:|mailto:|#)/i.test(destino.trim()) ? inteiro : rotulo,
          )
          .replace(/\b(?:vscode(?:-insiders)?|file):(?:\/\/)?[^\s)\]>"'`]+/gi, '');
        return abs(semLink);
      })
      .join('\n');
  } catch {
    return md;
  }
}

/** Formatacao inline: `codigo`, **negrito**, *italico*, [texto](url). */
function inline(texto: string): string {
  let t = escaparHtml(texto);

  // Codigo inline `assim` (antes dos demais, para nao formatar dentro dele).
  t = t.replace(/`([^`]+)`/g, (_m, c) => `<code>${c}</code>`);

  // Links [texto](url) — so http/https, para evitar javascript: e afins.
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, txt, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${txt}</a>`;
  });

  // Negrito **texto** e __texto__
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>');

  // Italico *texto* e _texto_ (evita casar dentro de palavras)
  t = t.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>');
  t = t.replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s).,;:]|$)/g, '$1<em>$2</em>');

  return t;
}

/**
 * Converte um bloco de Markdown em HTML seguro. Trata:
 * - # ate ###### -> h3..h5 (limitado para caber no card)
 * - listas (- / * / 1.) -> ul/ol
 * - > citacao -> blockquote
 * - ``` cerca ``` -> pre/code
 * - linhas em branco -> paragrafos
 */
export function markdownParaHtml(md: string): string {
  const linhas = limparReferenciasLocais(md).replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];

  let i = 0;
  let emLista: 'ul' | 'ol' | null = null;
  let emCodigo = false;
  const bufferCodigo: string[] = [];

  const fecharLista = () => {
    if (emLista) {
      out.push(`</${emLista}>`);
      emLista = null;
    }
  };

  while (i < linhas.length) {
    const linha = linhas[i];

    // Bloco de codigo cercado ```
    if (/^\s*```/.test(linha)) {
      if (emCodigo) {
        out.push(`<pre class="cod"><code>${escaparHtml(bufferCodigo.join('\n'))}</code></pre>`);
        bufferCodigo.length = 0;
        emCodigo = false;
      } else {
        fecharLista();
        emCodigo = true;
      }
      i++;
      continue;
    }
    if (emCodigo) {
      bufferCodigo.push(linha);
      i++;
      continue;
    }

    // Linha em branco
    if (/^\s*$/.test(linha)) {
      fecharLista();
      i++;
      continue;
    }

    // Titulos # .. ######
    const tit = linha.match(/^(#{1,6})\s+(.*)$/);
    if (tit) {
      fecharLista();
      const nivel = Math.min(tit[1].length + 2, 5); // # -> h3, ## -> h4...
      out.push(`<h${nivel}>${inline(tit[2].trim())}</h${nivel}>`);
      i++;
      continue;
    }

    // Citacao >
    const cit = linha.match(/^\s*>\s?(.*)$/);
    if (cit) {
      fecharLista();
      out.push(`<blockquote>${inline(cit[1])}</blockquote>`);
      i++;
      continue;
    }

    // Tabela Markdown: linha de cabecalho com | e a linha seguinte de separador |---|---|
    if (
      /\|/.test(linha) &&
      i + 1 < linhas.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(linhas[i + 1])
    ) {
      fecharLista();
      const parseRow = (l: string): string[] =>
        l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
      const cabecalho = parseRow(linha);
      const corpo: string[][] = [];
      let k = i + 2;
      while (k < linhas.length && /\|/.test(linhas[k]) && !/^\s*$/.test(linhas[k])) {
        corpo.push(parseRow(linhas[k]));
        k++;
      }
      let tabela = '<div class="tabela-wrap"><table><thead><tr>';
      tabela += cabecalho.map((c) => `<th>${inline(c)}</th>`).join('');
      tabela += '</tr></thead><tbody>';
      for (const row of corpo) {
        tabela += '<tr>' + cabecalho.map((_, idx) => `<td>${inline(row[idx] ?? '')}</td>`).join('') + '</tr>';
      }
      tabela += '</tbody></table></div>';
      out.push(tabela);
      i = k;
      continue;
    }

    // Lista nao ordenada - ou *
    const li = linha.match(/^\s*[-*]\s+(.*)$/);
    if (li) {
      if (emLista !== 'ul') {
        fecharLista();
        out.push('<ul>');
        emLista = 'ul';
      }
      out.push(`<li>${inline(li[1])}</li>`);
      i++;
      continue;
    }

    // Lista ordenada 1. 2. ...
    const oli = linha.match(/^\s*\d+\.\s+(.*)$/);
    if (oli) {
      if (emLista !== 'ol') {
        fecharLista();
        out.push('<ol>');
        emLista = 'ol';
      }
      out.push(`<li>${inline(oli[1])}</li>`);
      i++;
      continue;
    }

    // Paragrafo (agrupa linhas consecutivas ate uma quebra)
    fecharLista();
    const paragrafo: string[] = [linha];
    let j = i + 1;
    while (
      j < linhas.length &&
      !/^\s*$/.test(linhas[j]) &&
      !/^(#{1,6})\s+/.test(linhas[j]) &&
      !/^\s*[-*]\s+/.test(linhas[j]) &&
      !/^\s*\d+\.\s+/.test(linhas[j]) &&
      !/^\s*>\s?/.test(linhas[j]) &&
      !/^\s*```/.test(linhas[j])
    ) {
      paragrafo.push(linhas[j]);
      j++;
    }
    out.push(`<p>${inline(paragrafo.join(' '))}</p>`);
    i = j;
  }

  fecharLista();
  if (emCodigo && bufferCodigo.length) {
    out.push(`<pre class="cod"><code>${escaparHtml(bufferCodigo.join('\n'))}</code></pre>`);
  }
  return out.join('\n');
}

/** Uma secao do resultado (por titulo Markdown). */
export interface SecaoResultado {
  /** Titulo da secao (texto puro). Vazio = conteudo antes do 1o titulo. */
  titulo: string;
  /** Conteudo Markdown da secao (sem a linha do titulo). */
  markdown: string;
  /** Conteudo ja convertido para HTML seguro. */
  html: string;
}

/**
 * Quebra o texto em secoes expansiveis por titulo Markdown (linhas iniciando
 * com #). O conteudo antes do primeiro titulo vira uma secao inicial sem titulo.
 * Se nao houver nenhum titulo, retorna uma unica secao com todo o conteudo.
 */
export function dividirEmSecoes(md: string): SecaoResultado[] {
  md = limparReferenciasLocais(md);
  const linhas = md.replace(/\r\n/g, '\n').split('\n');
  const secoes: SecaoResultado[] = [];
  let tituloAtual = '';
  let buffer: string[] = [];

  const empurrar = () => {
    const conteudo = buffer.join('\n').trim();
    if (tituloAtual || conteudo) {
      secoes.push({
        titulo: tituloAtual,
        markdown: conteudo,
        html: markdownParaHtml(conteudo),
      });
    }
  };

  for (const linha of linhas) {
    const tit = linha.match(/^#{1,6}\s+(.*)$/);
    if (tit) {
      empurrar();
      tituloAtual = tit[1].trim();
      buffer = [];
    } else {
      buffer.push(linha);
    }
  }
  empurrar();

  // Se so houver a secao inicial sem titulo, ainda assim devolve 1 secao.
  return secoes.length ? secoes : [{ titulo: '', markdown: md, html: markdownParaHtml(md) }];
}

/**
 * Copia conteudo FORMATADO (HTML) com alternativa em texto simples, para colar no
 * Azure/Zendesk mantendo titulos e listas. Sem contexto seguro (pagina aberta por IP
 * via HTTP), usa um elemento editavel oculto + execCommand, que tambem copia formatado.
 */
export async function copiarHtml(html: string, texto: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([texto], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // cai no fallback
  }
  try {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.innerHTML = html;
    div.style.position = 'fixed';
    div.style.left = '-9999px';
    document.body.appendChild(div);
    const range = document.createRange();
    range.selectNodeContents(div);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    const ok = document.execCommand('copy');
    sel?.removeAllRanges();
    document.body.removeChild(div);
    return ok || (await copiarTexto(texto));
  } catch {
    return copiarTexto(texto);
  }
}

/**
 * Copia texto para a area de transferencia com fallback.
 * navigator.clipboard exige contexto seguro (HTTPS/localhost); quando a pagina
 * e aberta por IP via HTTP, cai no fallback com execCommand.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // cai no fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
