/**
 * FILA de analises (11/11/2026): ninguem mais recebe "Hub ocupado".
 *
 * Problema: MAX_EXECUCOES_SIMULTANEAS vagas para a equipe toda; acima disso a rota respondia 503.
 * Agora:
 *   - quem chega com as vagas cheias ESPERA em ordem de chegada;
 *   - 1 analise por analista ao mesmo tempo (FILA_UMA_POR_USUARIO, default true);
 *   - modo ASSINCRONO (campo assincrono=true, usado pelas telas): responde 202 na hora com
 *     { filaId, posicao } e a tela consulta GET /api/fila/:id ate terminar. Assim a espera
 *     nao estoura o tempo do nginx;
 *   - modo SINCRONO (scripts antigos): segura a conexao ate abrir vaga (max. FILA_ESPERA_SINC_S).
 * A fila e EM MEMORIA: um restart do HubAPI apaga quem esta esperando (a tela avisa).
 * Nada aqui usa IA nem gasta credito.
 */
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { analisesEmExecucao, limiteExecucoes, reservarExecucao, rodarComVaga } from './concorrencia.js';
import { log } from './log.js';
import { usuarioDaRequisicao } from '../auth.js';

type Situacao = 'fila' | 'rodando' | 'concluido' | 'erro';

interface Trabalho {
  id: string;
  usuario: string;
  agente: string;
  criadoEm: number;
  iniciadoEm?: number;
  terminadoEm?: number;
  situacao: Situacao;
  /** Resposta da rota (status + JSON), capturada no modo assincrono. */
  resultado?: { status: number; corpo: unknown };
  /** Dispara a rota quando a vaga abre (com a vaga ja reservada). */
  iniciar: (liberar: () => void) => void;
  /** Modo sincrono: avisa quem esta esperando que desistiu (timeout de espera). */
  desistir?: () => void;
}

const num = (nome: string, padrao: number) => {
  const n = Number((process.env[nome] || '').trim());
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : padrao;
};
const umaPorUsuario = () => (process.env.FILA_UMA_POR_USUARIO || 'true').trim().toLowerCase() !== 'false';

const trabalhos = new Map<string, Trabalho>();
const espera: Trabalho[] = [];

function usuarioDe(req: Request): string {
  return usuarioDaRequisicao(req)?.id || `ip:${req.ip}`;
}

/** Posicao na fila (1 = proximo a entrar). 0 = ja rodando/terminado. */
function posicao(t: Trabalho): number {
  const i = espera.indexOf(t);
  return i < 0 ? 0 : i + 1;
}

function resumo(t: Trabalho) {
  return {
    filaId: t.id,
    situacao: t.situacao,
    posicao: posicao(t),
    aFrente: Math.max(0, posicao(t) - 1),
    rodando: analisesEmExecucao(),
    vagas: limiteExecucoes(),
    esperaSeg: Math.round(((t.iniciadoEm ?? Date.now()) - t.criadoEm) / 1000),
  };
}

/** Coloca para rodar quem esta na frente enquanto houver vaga. */
function bombear(): void {
  while (espera.length) {
    const liberar = reservarExecucao();
    if (!liberar) return;
    const t = espera.shift()!;
    t.situacao = 'rodando';
    t.iniciadoEm = Date.now();
    log({ caso: 'fila', status: 'fila_iniciou', agente: t.agente, usuario: t.usuario, esperaSeg: Math.round((t.iniciadoEm - t.criadoEm) / 1000) });
    let liberado = false;
    const soltar = () => {
      if (liberado) return;
      liberado = true;
      liberar();
      setImmediate(bombear);
    };
    // Trava de seguranca: rota que nunca respondeu (bug) nao prende a vaga para sempre.
    const trava = setTimeout(() => {
      if (t.situacao === 'rodando') {
        t.situacao = 'erro';
        t.resultado = { status: 500, corpo: { erro: 'A analise nao terminou no tempo esperado. Tente de novo.' } };
      }
      soltar();
    }, num('FILA_TRAVA_MIN', 12) * 60_000);
    trava.unref();
    try {
      t.iniciar(() => {
        clearTimeout(trava);
        soltar();
      });
    } catch {
      clearTimeout(trava);
      t.situacao = 'erro';
      t.resultado = { status: 500, corpo: { erro: 'Erro interno ao iniciar a analise.' } };
      soltar();
    }
  }
}

/** Remove resultados antigos e quem esperou demais. */
setInterval(() => {
  const agora = Date.now();
  const maxEspera = num('FILA_ESPERA_MAX_MIN', 15) * 60_000;
  for (const t of [...espera]) {
    if (agora - t.criadoEm > maxEspera) {
      espera.splice(espera.indexOf(t), 1);
      t.situacao = 'erro';
      t.terminadoEm = agora;
      t.resultado = { status: 503, corpo: { erro: 'A fila esta muito longa agora e o tempo de espera acabou. Tente de novo em instantes.' } };
      t.desistir?.();
      log({ caso: 'fila', status: 'fila_expirada', agente: t.agente, usuario: t.usuario });
    }
  }
  for (const [id, t] of trabalhos) {
    if (t.terminadoEm && agora - t.terminadoEm > 10 * 60_000) trabalhos.delete(id);
  }
}, 30_000).unref();

/** Mensagem do 409 de "uma por analista". */
const MSG_UMA = 'Voce ja tem uma analise em andamento. Aguarde ela terminar para iniciar outra (1 por analista, para todos conseguirem usar).';

/**
 * Middleware da fila. Usar ANTES do handler da rota (depois do upload/multer, que ja leu o corpo):
 *   router.post('/x', exigirUsuarioAprovado, upload, filaDeAnalise('agente'), handler)
 */
export function filaDeAnalise(rotulo: string | ((req: Request) => string)): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const usuario = usuarioDe(req);
    const agente = typeof rotulo === 'function' ? rotulo(req) : rotulo;

    if (umaPorUsuario()) {
      const ativo = [...trabalhos.values()].find((t) => t.usuario === usuario && (t.situacao === 'fila' || t.situacao === 'rodando'));
      if (ativo) {
        log({ caso: 'fila', status: 'fila_recusada_usuario', agente, usuario });
        res.status(409).json({ erro: MSG_UMA, ...resumo(ativo) });
        return;
      }
    }
    if (espera.length >= num('FILA_TAMANHO_MAX', 60)) {
      res.status(503).json({ erro: 'A fila de analises esta cheia agora. Tente de novo em alguns minutos.' });
      return;
    }

    const assincrono = String(req.body?.assincrono ?? '') === 'true';
    const t: Trabalho = {
      id: randomUUID().slice(0, 12),
      usuario,
      agente,
      criadoEm: Date.now(),
      situacao: 'fila',
      iniciar: () => {},
    };

    if (assincrono) {
      // Responde JA; a rota roda depois, com a resposta capturada (a tela busca em /fila/:id).
      t.iniciar = (liberar) => {
        let statusCap = 200;
        const capturar = (corpo: unknown) => {
          t.resultado = { status: statusCap, corpo };
          t.situacao = statusCap >= 400 ? 'erro' : 'concluido';
          t.terminadoEm = Date.now();
          liberar();
          return res;
        };
        const r = res as any;
        r.status = (c: number) => {
          statusCap = c;
          return r;
        };
        r.json = capturar;
        r.send = capturar;
        r.set = r.setHeader = r.header = () => r;
        rodarComVaga(() => next());
      };
      trabalhos.set(t.id, t);
      espera.push(t);
      log({ caso: 'fila', status: 'fila_entrou', agente, usuario, posicao: espera.length, modo: 'assincrono' });
      // 202 ANTES de bombear: ao iniciar, a fila troca res.status/json pela captura; se iniciasse
      // antes, o proprio 202 seria capturado e a tela ficaria sem resposta (achado no teste-fila).
      res.status(202).json({ ...resumo(t), mensagem: 'Na fila.' });
      bombear();
      return;
    }

    // Sincrono: segura a conexao ate abrir vaga; libera a vaga quando a resposta terminar.
    t.iniciar = (liberar) => {
      res.once('finish', liberar);
      res.once('close', liberar);
      rodarComVaga(() => next());
    };
    t.desistir = () => {
      if (!res.headersSent) res.status(503).json({ erro: 'Muitas analises em andamento. Tente novamente em instantes.' });
    };
    const espSinc = setTimeout(() => {
      if (t.situacao === 'fila') {
        espera.splice(espera.indexOf(t), 1);
        t.situacao = 'erro';
        t.terminadoEm = Date.now();
        t.desistir?.();
      }
    }, num('FILA_ESPERA_SINC_S', 90) * 1000);
    espSinc.unref();
    res.once('close', () => {
      // Quem fechou a conexao enquanto esperava sai da fila.
      if (t.situacao === 'fila') {
        espera.splice(espera.indexOf(t), 1);
        t.situacao = 'erro';
        t.terminadoEm = Date.now();
      }
      if (!t.terminadoEm) t.terminadoEm = Date.now();
      if (t.situacao === 'rodando') t.situacao = 'concluido';
    });
    trabalhos.set(t.id, t);
    espera.push(t);
    log({ caso: 'fila', status: 'fila_entrou', agente, usuario, posicao: espera.length, modo: 'sincrono' });
    bombear();
  };
}

/** GET /fila/:id - a tela acompanha a posicao e, no fim, recebe a resposta da analise. */
export function consultarFila(req: Request, res: Response): void {
  const t = trabalhos.get(String(req.params.id || ''));
  if (!t || t.usuario !== usuarioDe(req)) {
    res.status(404).json({ erro: 'Analise nao encontrada (o Hub pode ter sido reiniciado). Envie de novo.' });
    return;
  }
  res.json({ ...resumo(t), resultado: t.resultado });
}

/** Resumo para o admin/monitor. */
export function estadoFila() {
  return {
    vagas: limiteExecucoes(),
    rodando: analisesEmExecucao(),
    esperando: espera.length,
    porAgente: espera.reduce<Record<string, number>>((m, t) => ((m[t.agente] = (m[t.agente] ?? 0) + 1), m), {}),
  };
}
