/**
 * Leitura do arquivo .har (F12 > Rede > Exportar HAR) para o Criador de Tarefas. SEM IA.
 *
 * Por que existe (10/11/2026): o time de desenvolvimento pediu que as tarefas tragam as
 * primitivas/chamadas executadas (e as que deram erro). O analista exporta o .har e o Hub
 * transforma em uma lista curta e legivel:
 *   "POST /rest/hcm/payroll/queries/getEmployee -> 500 (erro: <mensagem>) | campos: a, b".
 *
 * Seguranca (o .har tem tudo que o navegador trafegou):
 *   - headers, cookies, tokens e query string NUNCA vao para a saida;
 *   - do corpo enviado, so os NOMES dos campos de 1o nivel (nunca valores);
 *   - da resposta com erro, so a mensagem (cortada e mascarada).
 */
import { mascararCredenciais } from '../domain/tarefa.js';

export interface ChamadaHar {
  metodo: string;
  rota: string;
  status: number;
  vezes: number;
  ms: number;
  erro?: string;
  campos?: string[];
}

export interface ResultadoHar {
  chamadas: ChamadaHar[];
  /** Linhas prontas: "METODO rota -> status ..." (para o prompt e para a tarefa). */
  linhas: string[];
  totalRequisicoes: number;
  aviso?: string;
}

const MAX_CHAMADAS = 25;
const ESTATICO = /\.(js|mjs|css|map|png|jpe?g|gif|svg|ico|woff2?|ttf|eot|html?)(\?|$)/i;
const MIME_ESTATICO = /^(text\/(css|html|javascript)|image\/|font\/|application\/(javascript|x-javascript|font))/i;

/** Rota sem dominio e sem query: /t/senior.com.br/bridge/1.0/rest/hcm/x/queries/y -> /rest/hcm/x/queries/y */
function rotaLimpa(url: string): string {
  let caminho = url;
  try {
    caminho = new URL(url).pathname;
  } catch {
    caminho = url.split('?')[0];
  }
  const i = caminho.indexOf('/rest/');
  if (i >= 0) caminho = caminho.slice(i);
  // UUIDs e numeros longos no caminho viram marcador (sao IDs, nao fazem parte da primitiva).
  return caminho
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{id}')
    .replace(/\/\d{5,}(?=\/|$)/g, '/{id}')
    .slice(0, 200);
}

/** Nomes dos campos de 1o nivel do corpo JSON enviado (nunca os valores). */
function camposDoCorpo(texto: unknown): string[] | undefined {
  if (typeof texto !== 'string' || !texto.trim().startsWith('{') || texto.length > 200_000) return undefined;
  try {
    const obj = JSON.parse(texto);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
    const nomes = Object.keys(obj).filter((k) => /^[\w.-]{1,60}$/.test(k)).slice(0, 12);
    return nomes.length ? nomes : undefined;
  } catch {
    return undefined;
  }
}

/** Mensagem de erro da resposta (JSON com message/errorCode, ou o inicio do texto). */
function mensagemDeErro(conteudo: any): string | undefined {
  let texto: string = typeof conteudo?.text === 'string' ? conteudo.text : '';
  if (!texto) return undefined;
  if (conteudo?.encoding === 'base64') {
    try {
      texto = Buffer.from(texto, 'base64').toString('utf-8');
    } catch {
      return undefined;
    }
  }
  let msg = '';
  try {
    const obj = JSON.parse(texto);
    msg = [obj?.errorCode, obj?.message ?? obj?.error_description ?? obj?.error ?? obj?.reason]
      .filter((x) => typeof x === 'string' && x.trim())
      .join(': ');
  } catch {
    msg = texto.replace(/<[^>]+>/g, ' ');
  }
  msg = mascararCredenciais(msg.replace(/\s+/g, ' ').trim()).slice(0, 180);
  return msg || undefined;
}

/** Le o .har (Buffer) e devolve as chamadas de API resumidas. Nunca lanca. */
export function lerHar(buffer: Buffer): ResultadoHar {
  const vazio = (aviso: string): ResultadoHar => ({ chamadas: [], linhas: [], totalRequisicoes: 0, aviso });
  let har: any;
  try {
    har = JSON.parse(buffer.toString('utf-8'));
  } catch {
    return vazio('O arquivo .har não pôde ser lido (JSON inválido).');
  }
  const entradas: any[] = Array.isArray(har?.log?.entries) ? har.log.entries : [];
  if (!entradas.length) return vazio('O arquivo .har não tem requisições.');

  const porChave = new Map<string, ChamadaHar>();
  for (const e of entradas) {
    const url: string = typeof e?.request?.url === 'string' ? e.request.url : '';
    const mime: string = typeof e?.response?.content?.mimeType === 'string' ? e.response.content.mimeType : '';
    if (!url || ESTATICO.test(url) || MIME_ESTATICO.test(mime) || /^data:/i.test(url)) continue;
    const metodo = String(e?.request?.method || 'GET').toUpperCase();
    if (metodo === 'OPTIONS') continue;
    const rota = rotaLimpa(url);
    const status = Number(e?.response?.status) || 0;
    const chave = `${metodo} ${rota}`;
    const atual = porChave.get(chave);
    const erro = status >= 400 || status === 0 ? mensagemDeErro(e?.response?.content) : undefined;
    const campos = metodo !== 'GET' ? camposDoCorpo(e?.request?.postData?.text) : undefined;
    if (!atual) {
      porChave.set(chave, { metodo, rota, status, vezes: 1, ms: Math.round(Number(e?.time) || 0), erro, campos });
    } else {
      atual.vezes++;
      // Guarda o PIOR status (erro aparece mesmo se outras vezes deu certo).
      if (status >= 400 && atual.status < 400) {
        atual.status = status;
        atual.erro = erro ?? atual.erro;
      }
      atual.campos ??= campos;
    }
  }

  const chamadas = [...porChave.values()]
    .sort((a, b) => Number(b.status >= 400) - Number(a.status >= 400) || Number(/\/rest\//.test(b.rota)) - Number(/\/rest\//.test(a.rota)))
    .slice(0, MAX_CHAMADAS);
  const linhas = chamadas.map(
    (c) =>
      `${c.metodo} ${c.rota} -> ${c.status || 'sem resposta'}` +
      (c.vezes > 1 ? ` (${c.vezes}x)` : '') +
      (c.erro ? ` | erro: ${c.erro}` : '') +
      (c.campos ? ` | campos enviados: ${c.campos.join(', ')}` : ''),
  );
  return {
    chamadas,
    linhas,
    totalRequisicoes: entradas.length,
    aviso: porChave.size > MAX_CHAMADAS ? `Mantidas ${MAX_CHAMADAS} de ${porChave.size} chamadas (erros primeiro).` : undefined,
  };
}
