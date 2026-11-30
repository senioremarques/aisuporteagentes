/**
 * Monitor de execucoes do Hub — endpoints de dados (somente leitura dos logs).
 *
 * A PAGINA de acompanhamento e servida pelo frontend Angular (rota /monitor,
 * protegida pelo ADMIN_SECRET). Aqui ficam so os dados que ela consome.
 *
 * Fonte: os MESMOS logs que o Hub ja grava (services/log.ts):
 *   - logs/eventos.log       (uma linha por evento, todos os casos)
 *   - logs/casos/<id>.jsonl  (eventos de um caso, em JSON Lines)
 * NAO altera nada do fluxo de analise; so LE os logs.
 *
 * Rotas (montadas em /api):
 *   GET /api/monitor/dados    -> snapshot JSON (casos recentes + contadores)
 *   GET /api/monitor/caso/:id -> linha do tempo completa de um caso
 *   GET /api/monitor/stream   -> SSE: cada evento novo assim que acontece
 *   GET /api/monitor          -> redireciona para a pagina Angular /monitor
 * Todas (menos o redirect) exigem o ADMIN_SECRET (header x-admin-secret ou ?k=).
 */
import { Router } from 'express';
import { readFileSync, existsSync, statSync, readdirSync, watch } from 'node:fs';
import { join } from 'node:path';
import { CAMINHOS_LOG, log } from './services/log.js';

interface EventoCaso {
  ts?: string;
  data?: string;
  hora?: string;
  caso: string;
  status: string;
  [k: string]: unknown;
}

interface ResumoCaso {
  caso: string;
  agente?: string;
  statusAtual: string;
  inicio?: string;
  fim?: string;
  tempo?: string;
  creditos?: string;
  modelo?: string;
  usuario?: string;
  /** perfil de resposta do solicitante (completa|explicativa), quando o agente usa perfil */
  perfilResposta?: string;
  erro?: string;
  promptChars?: number;
  eventos: number;
  ultimoTs: string;
}

/** Status que marcam o desfecho de um caso (qualquer outro = em andamento). */
const STATUS_FIM = new Set(['concluido', 'erro', 'recusado_ocupado', 'indexacao_fim', 'encerrado_manual']);

/**
 * Sem desfecho e sem atividade ha mais que isto = "interrompida" (ex.: o HubAPI foi
 * reiniciado no meio da analise). O teto de uma analise e 180-300s; 6 min da folga.
 */
const MS_INTERROMPIDA = 6 * 60_000;

/** Caso de ANALISE tem id de 8 hex (ex.: 93b07676). O resto e evento de sistema. */
const RE_CASO_ANALISE = /^[0-9a-f]{8}$/;

function lerEventosDoCaso(id: string): EventoCaso[] {
  const arq = join(CAMINHOS_LOG.dirCasos, `${id}.jsonl`);
  if (!existsSync(arq)) return [];
  return readFileSync(arq, 'utf-8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as EventoCaso;
      } catch {
        return null;
      }
    })
    .filter((e): e is EventoCaso => !!e);
}

function resumirCaso(id: string): ResumoCaso | null {
  const eventos = lerEventosDoCaso(id);
  if (eventos.length === 0) return null;
  const primeiro = eventos[0];
  // `lacuna_tratada` e `filtro_resposta` sao anotacoes feitas depois (so informativas): nao deslocam o fim do caso.
  const ultimo =
    [...eventos].reverse().find((e) => e.status !== 'lacuna_tratada' && e.status !== 'filtro_resposta') ??
    eventos[eventos.length - 1];
  const concluido = eventos.find((e) => e.status === 'concluido');
  const erro = eventos.find((e) => e.status === 'erro');
  const temFim = eventos.some((e) => STATUS_FIM.has(e.status));
  const timeout = eventos.find((e) => e.status === 'timeout');
  // Desfecho = o ULTIMO evento de fim (um encerramento manual depois de um erro vence).
  const fimEv = [...eventos].reverse().find((e) => STATUS_FIM.has(e.status));
  const parado = !temFim && Date.now() - new Date(ultimo.ts || 0).getTime() > MS_INTERROMPIDA;
  return {
    caso: id,
    agente: (eventos.find((e) => e.agente)?.agente as string) || undefined,
    statusAtual: temFim ? fimEv!.status : parado ? 'interrompida' : 'em_andamento',
    inicio: primeiro.ts,
    fim: temFim ? ultimo.ts : undefined,
    tempo: (concluido?.tempo as string) || (erro?.tempo as string) || undefined,
    creditos: (concluido?.creditos as string) || undefined,
    modelo: (eventos.find((e) => e.modelo)?.modelo as string) || undefined,
    usuario: (eventos.find((e) => e.usuarioEmail)?.usuarioEmail as string) || undefined,
    perfilResposta: (eventos.find((e) => e.perfil_resposta)?.perfil_resposta as string) || undefined,
    erro: erro
      ? ((erro.detalhe as string) || `exit=${erro.exit ?? '?'}`)
      : timeout
        ? `tempo limite (${timeout.limiteSeg ?? '?'}s)`
        : undefined,
    promptChars: eventos.find((e) => e.promptChars)?.promptChars as number | undefined,
    eventos: eventos.length,
    ultimoTs: ultimo.ts || '',
  };
}

/** Lista os N casos mais recentes (por data de modificacao do arquivo). */
function casosRecentes(limite = 300): ResumoCaso[] {
  let arquivos: string[];
  try {
    arquivos = readdirSync(CAMINHOS_LOG.dirCasos).filter((f) => f.endsWith('.jsonl'));
  } catch {
    return [];
  }
  return arquivos
    .map((f) => {
      const caminho = join(CAMINHOS_LOG.dirCasos, f);
      return { id: f.replace(/\.jsonl$/, ''), mtime: statSync(caminho).mtimeMs };
    })
    // So ANALISES (id de 8 hex). Fora: admin, auth (troca de senha), indexacao,
    // user-* (eventos de usuario) — nunca "concluem" e ficavam eternamente "em andamento".
    .filter((x) => RE_CASO_ANALISE.test(x.id))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, limite)
    .map((x) => resumirCaso(x.id))
    .filter((c): c is ResumoCaso => !!c);
}

/**
 * Guarda de admin para o monitor. Aceita o ADMIN_SECRET por header
 * (x-admin-secret) OU por query string (?k=...), porque o EventSource (SSE) nao
 * permite enviar headers customizados. Comparacao em tempo "constante" simples.
 */
export function segredoConfere(req: { header: (n: string) => string | undefined; query: Record<string, unknown> }): boolean {
  const esperado = (process.env.ADMIN_SECRET || '').trim();
  if (!esperado) return false; // sem segredo definido, monitor fica indisponivel
  const recebido = (req.header('x-admin-secret') || (typeof req.query.k === 'string' ? req.query.k : '') || '').trim();
  if (recebido.length !== esperado.length) return false;
  let diff = 0;
  for (let i = 0; i < esperado.length; i++) diff |= esperado.charCodeAt(i) ^ recebido.charCodeAt(i);
  return diff === 0;
}

export function criarRotasMonitor(): Router {
  const router = Router();

  // Snapshot JSON: casos recentes + contadores. Exige segredo de admin.
  router.get('/monitor/dados', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const casos = casosRecentes();
    const emAndamento = casos.filter((c) => c.statusAtual === 'em_andamento');
    res.json({
      agora: new Date().toISOString(),
      contadores: {
        emAndamento: emAndamento.length,
        concluidos: casos.filter((c) => c.statusAtual === 'concluido').length,
        erros: casos.filter((c) => c.statusAtual === 'erro').length,
        recusados: casos.filter((c) => c.statusAtual === 'recusado_ocupado').length,
        interrompidas: casos.filter((c) => c.statusAtual === 'interrompida').length,
      },
      casos,
    });
  });

  // Linha do tempo completa de um caso. Exige segredo de admin.
  router.get('/monitor/caso/:id', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      return res.status(400).json({ erro: 'id invalido' });
    }
    return res.json({ caso: id, eventos: lerEventosDoCaso(id) });
  });

  // Encerramento MANUAL de um caso preso (ex.: interrompido por restart). So ACRESCENTA
  // um evento ao log (auditavel); nao apaga nem reescreve nada.
  router.post('/monitor/caso/:id/encerrar', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const id = req.params.id;
    if (!RE_CASO_ANALISE.test(id)) return res.status(400).json({ erro: 'id invalido' });
    const eventos = lerEventosDoCaso(id);
    if (!eventos.length) return res.status(404).json({ erro: 'Caso nao encontrado.' });
    const motivo = String((req.body as { motivo?: string })?.motivo || '').trim().slice(0, 200);
    log({
      caso: id,
      status: 'encerrado_manual',
      resumo: `Encerrado manualmente pelo admin${motivo ? `: ${motivo}` : ' (ja estava ok)'}.`,
    });
    return res.json({ ok: true, resumo: resumirCaso(id) });
  });

  // SSE: empurra as linhas novas do eventos.log assim que sao gravadas.
  // Exige segredo de admin (via ?k= porque EventSource nao envia headers).
  router.get('/monitor/stream', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // nginx: nao bufferizar SSE
    res.flushHeaders?.();

    const arq = CAMINHOS_LOG.arqGeral;
    // Comeca lendo do fim do arquivo (so eventos novos a partir de agora).
    let posicao = existsSync(arq) ? statSync(arq).size : 0;

    res.write(`event: hello\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const enviarNovas = () => {
      try {
        if (!existsSync(arq)) return;
        const tamanho = statSync(arq).size;
        if (tamanho <= posicao) {
          if (tamanho < posicao) posicao = 0; // arquivo rotacionado/truncado
          return;
        }
        const fd = readFileSync(arq, 'utf-8');
        const novo = fd.slice(posicao);
        posicao = Buffer.byteLength(fd, 'utf-8');
        for (const linha of novo.split(/\r?\n/).filter(Boolean)) {
          res.write(`data: ${JSON.stringify({ linha })}\n\n`);
        }
      } catch {
        /* ignora leitura concorrente */
      }
    };

    // watch dispara na escrita; o intervalo e uma rede de seguranca.
    let observador: ReturnType<typeof watch> | null = null;
    try {
      observador = watch(arq, enviarNovas);
    } catch {
      /* sem watch: cai no intervalo */
    }
    const intervalo = setInterval(enviarNovas, 1500);
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000);

    req.on('close', () => {
      clearInterval(intervalo);
      clearInterval(ping);
      observador?.close();
    });
  });

  // A pagina do monitor agora e servida pelo frontend Angular (rota /monitor,
  // protegida pelo ADMIN_SECRET). Mantemos este GET so para redirecionar quem
  // abrir o link antigo /api/monitor para a pagina nova.
  router.get('/monitor', (_req, res) => {
    res.redirect(302, '/monitor');
  });

  return router;
}
