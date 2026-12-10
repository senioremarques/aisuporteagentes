import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import type { AgentAdapter, AgenteRequest, CuradoriaRequest } from './adapters/agent-adapter.js';
import { CATALOGO_AGENTES, agentePorId, ID_CONSULTA_PRODUTO } from './domain/agentes.js';
import { EXTENSOES_IMAGEM, extensaoDe, extrairTextoBruto, limparTexto } from './services/extracao.js';
import { lerAnexos, type AnexosLidos } from './services/anexos.js';
import { criarUpload } from './services/upload.js';
import { ColetorImagens } from './services/imagens.js';
import { buscarPistas } from './services/pistas-codigo.js';
import { montarReposAlvo } from './services/repos-alvo.js';
import { prepararEtapa2 } from './services/etapa2-investigador.js';
import { consultarFila, filaDeAnalise } from './services/fila.js';
import { FONTES_FIXAS, resolverAgenteConsulta, type IdAgenteConsulta } from './services/prompt-agentes.js';
import { secaoPontos, BLOCO_PERFIL_EXPLICATIVO } from './services/guardrails.js';
import { filtrarRespostaAgente, filtrarStringsProfundo, perfilSeAplica, type PerfilResposta } from './services/filtro-resposta.js';
import { log, lerLogDoCaso } from './services/log.js';
import { calcularMetricas } from './services/metricas.js';
import { sanitizarCaseId } from './services/seguranca.js';
import { exigirUsuarioAprovado, usuarioDaRequisicao, perfilDaRequisicao } from './auth.js';
import { verificarLimite } from './services/limite.js';
import { montarPromptInvestigadorLogs } from './services/prompt-investigador-logs.js';
import { montarPromptConsulta } from './services/prompt-agentes.js';
import { reservarExecucao } from './services/concorrencia.js';
import { modeloParaConsulta, modeloRobusto } from './services/modelo.js';
import { ID_CRIADOR_TAREFAS } from './domain/agentes.js';
import { LIMITES, faltandoEntradaDocumentacao, faltandoEntradaIncidente, faltandoEntradaServico, mascararCredenciais, normalizarTipo, usaTemplateIncidente, validarTarefa } from './domain/tarefa.js';
import { montarErroObrigatorios } from './domain/obrigatorios.js';
import { montarPromptTarefa, type CamposInformados } from './services/prompt-tarefa.js';
import { lerHar, type ResultadoHar } from './services/har.js';
import { TIMEOUT_TAG, TimeoutKiroError } from './adapters/kiro-cli-adapter.js';

/** Mensagem unica de timeout, exibida em tela quando a analise estoura o tempo. */
const MSG_TIMEOUT =
  'Tempo limite da análise atingido. A execução foi interrompida. ' +
  'Tente de novo; se persistir, reduza o escopo (menos anexos/contexto) ou avise o administrador com o código da requisição.';

/** True se o erro veio do estouro de tempo do kiro-cli. */
function ehTimeout(err: unknown): boolean {
  return err instanceof Error && err.message.includes(TIMEOUT_TAG);
}

/** Corpo do 504 dos agentes de texto: inclui sessionId e o resumo do que foi consultado, quando houver. */
function corpoTimeout(err: unknown, caseId: string): Record<string, unknown> {
  const base: Record<string, unknown> = { erro: MSG_TIMEOUT, timeout: true, caseId };
  if (err instanceof TimeoutKiroError) {
    if (err.sessionId) base.sessionId = err.sessionId;
    if (err.pesquisa) base.pesquisa = err.pesquisa;
  }
  return base;
}
/**
 * Nome original do arquivo em UTF-8. O multer/busboy entrega o nome do multipart
 * como latin1, o que estraga acentos ("MÃ©dia"). Converte quando o resultado e UTF-8 valido.
 */
function nomeOriginal(f: Express.Multer.File): string {
  const convertido = Buffer.from(f.originalname, 'latin1').toString('utf8');
  return convertido.includes('\uFFFD') ? f.originalname : convertido;
}

const ehImagem = (f: Express.Multer.File) => EXTENSOES_IMAGEM.includes(extensaoDe(f.originalname));

/**
 * Monta o router da API. Recebe o adaptador ja resolvido (injecao de dependencia)
 * para manter as rotas agnosticas de qual mecanismo de agente esta em uso.
 */
export function criarRouter(adaptador: AgentAdapter): Router {
  const router = Router();

  /** Arquivos de uma lista multer no formato do leitor de anexos (nome em UTF-8). */
  const comoEntrada = (lista: Express.Multer.File[]) => lista.map((f) => ({ nome: nomeOriginal(f), buffer: f.buffer }));

  /** Registra no log so contagem e tipos dos anexos (nunca o conteudo). */
  const resumoAnexosLog = (l: AnexosLidos | undefined, ticketQtd = 0) => {
    const total = (l?.nomes.length ?? 0) + ticketQtd;
    if (!total) return undefined;
    const tipos = [...new Set([...(ticketQtd ? ['ticket'] : []), ...(l?.tipos ?? [])])];
    return `${total} arquivo(s): ${tipos.join(',')}`;
  };

  // Saude do servico + qual adaptador esta ativo (util para a demo/diagnostico).
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', adaptador: adaptador.nome, assincrono: adaptador.assincrono });
  });

  // Catalogo de agentes para a tela inicial.
  router.get('/agentes', (_req, res) => {
    res.json(CATALOGO_AGENTES);
  });

  // Execucao do Curador Sara.
  // Campos de arquivo: ticketOriginal, ticketCuradoria (obrigatorios), anexos[] (opcional).
  const campos = criarUpload(['ticketOriginal', 'ticketCuradoria', 'anexos', 'imagens']);

  // Fila: a tela consulta a posicao e, no fim, recebe a resposta da analise.
  router.get('/fila/:id', exigirUsuarioAprovado, consultarFila);

  router.post('/curadoria/analisar', exigirUsuarioAprovado, campos, filaDeAnalise('curadoria-sara'), async (req, res) => {
    // Prints do PDF + imagens avulsas do caso. A pasta temporaria e apagada no finally.
    const coletor = new ColetorImagens();
    let liberar: (() => void) | null = null;
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const ticketOriginalFile = files?.ticketOriginal?.[0];
      const ticketCuradoriaFile = files?.ticketCuradoria?.[0];

      // Guardrail DAT-001: curadoria exige ticket original + ticket de curadoria.
      if (!ticketOriginalFile || !ticketCuradoriaFile) {
        return res.status(400).json({
          erro: 'Sao obrigatorios o Ticket Original e o Ticket de Curadoria (DAT-001).',
        });
      }

      const anexos = files?.anexos ?? [];
      const caseIdBruto = (req.body.caseId as string)?.trim();
      const caseId = caseIdBruto ? sanitizarCaseId(caseIdBruto) : randomUUID().slice(0, 8);

      // Extracao (rapida): texto com a posicao de cada print + registro das imagens.
      const brutoOriginal = await extrairTextoBruto(nomeOriginal(ticketOriginalFile), ticketOriginalFile.buffer, coletor);
      const brutoCuradoria = await extrairTextoBruto(nomeOriginal(ticketCuradoriaFile), ticketCuradoriaFile.buffer, coletor);
      const anexosLidos = await lerAnexos(comoEntrada([...anexos, ...(files?.imagens ?? [])]), coletor);
      coletor.organizar();
      const anexosTexto = anexosLidos.montar() || undefined;

      const req_: CuradoriaRequest = {
        caseId,
        ticketOriginal: limparTexto(coletor.resolver(brutoOriginal)),
        ticketCuradoria: limparTexto(coletor.resolver(brutoCuradoria)),
        anexos: anexos.map((a) => nomeOriginal(a)),
        anexosTexto,
        observacoes: (req.body.observacoes as string)?.trim() || undefined,
        pontos: (req.body.pontos as string)?.trim().slice(0, 2000) || undefined,
        config: {
          permitirDocumentacao: parseBool(req.body.permitirDocumentacao, true),
          permitirBaseConhecimento: parseBool(req.body.permitirBaseConhecimento, true),
          permitirLogs: parseBool(req.body.permitirLogs, false),
          permitirCodigo: parseBool(req.body.permitirCodigo, false),
          permitirDeParaCodigoDoc: parseBool(req.body.permitirDeParaCodigoDoc, false),
          resultado: req.body.resultado === 'parecer_kcs' ? 'parecer_kcs' : 'parecer',
        },
      };

      // Carimba QUEM fez a analise (para o console admin somar consumo por usuario).
      const usuario = usuarioDaRequisicao(req);

      // Trava de uso diario (LIMITE_DIARIO, default 5). Admin isento.
      const limite = verificarLimite(usuario?.id);
      if (limite.bloqueado) {
        log({
          caso: caseId,
          status: 'bloqueado_limite',
          usuarioId: usuario?.id || 'anonimo',
          usuarioEmail: usuario?.email || 'anonimo',
          usadas: limite.usadas,
          limite: limite.limite,
        });
        return res.status(429).json({
          erro: `Limite diario de ${limite.limite} analises atingido. Tente novamente amanha.`,
          limite: limite.limite,
          usadas: limite.usadas,
        });
      }

      // Vaga de execucao ANTES de registrar a requisicao: recusa por ocupacao
      // nao consome a cota diaria do usuario.
      liberar = reservarExecucao();
      if (!liberar) {
        log({ caso: caseId, status: 'recusado_ocupado', agente: 'curadoria-sara' });
        return res.status(503).json({ erro: 'Muitas analises em andamento. Tente novamente em instantes.' });
      }

      log({
        caso: caseId,
        status: 'requisicao',
        origem: 'web',
        agente: 'curadoria-sara',
        usuarioId: usuario?.id || 'anonimo',
        usuarioEmail: usuario?.email || 'anonimo',
        arquivos: `${nomeOriginal(ticketOriginalFile)},${nomeOriginal(ticketCuradoriaFile)}`,
        anexos: resumoAnexosLog(anexosLidos),
      });

      // OCR (lento) so depois da vaga reservada; envio visual so se o adaptador ler imagens.
      req_.imagens = await prepararImagens(coletor, caseId, parseBool(req.body.enviarImagens, false), 'curadoria-sara');
      if (req_.config.permitirCodigo || req_.config.permitirDeParaCodigoDoc) {
        req_.pistas = await prepararPistas(
          [req_.pontos, req_.observacoes, req_.ticketCuradoria, req_.ticketOriginal].filter(Boolean).join('\n'),
          caseId,
          'curadoria-sara',
        );
      }

      req_.modeloKiro = modeloRobusto();
      const resultado = await adaptador.executarCuradoria(req_);

      // Modo assincrono (fila): devolve o caseId para a web fazer polling.
      if (adaptador.assincrono) {
        return res.status(202).json({
          modo: 'assincrono',
          caseId,
          status: resultado.status, // 'pendente'
        });
      }

      // Modo sincrono (replay/llm/kirocli): o parecer ja esta pronto.
      if (resultado.status === 'pronto' && resultado.parecer) {
        // Nenhum caminho/link local chega ao usuario (filtro sem IA; curadoria nao usa perfil).
        return res.json({ modo: 'sincrono', status: 'pronto', caseId, parecer: filtrarStringsProfundo(resultado.parecer) });
      }
      return res.status(500).json({ erro: 'Falha ao gerar o parecer. Tente novamente.' });
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Erro desconhecido';
      // Erros de validacao (caseId invalido, etc.) sao seguros e uteis -> 400.
      const ehValidacao = /caseId|invalid|obrigat/i.test(mensagem);
      log({ caso: (req.body?.caseId as string) || '-', status: 'erro', detalhe: mensagem.slice(0, 200) });
      if (ehValidacao) {
        return res.status(400).json({ erro: mensagem });
      }
      if (ehTimeout(err)) {
        return res.status(504).json({ erro: MSG_TIMEOUT, timeout: true, caseId: (req.body?.caseId as string) || undefined });
      }
      // Demais erros: loga o detalhe internamente, responde generico.
      return res.status(500).json({ erro: 'Erro interno ao processar a analise.' });
    } finally {
      liberar?.();
      // No modo fila o agente le so o OCR (texto); nada fica gravado para ele.
      coletor.limpar();
    }
  });

  /**
   * OCR local das imagens do caso e, se pedido e suportado, grava os arquivos para o
   * agente abrir. Devolve a secao do prompt (vazia quando nao ha imagens).
   */
  async function prepararImagens(
    coletor: ColetorImagens,
    caseId: string,
    enviarPedido: boolean,
    agente: string,
  ): Promise<string> {
    const { relevantes } = coletor.resumo();
    if (!relevantes) return '';
    await coletor.executarOcr();
    const enviar = enviarPedido && adaptador.leImagens === true;
    if (enviar) coletor.gravar(caseId);
    const r = coletor.resumo();
    log({
      caso: caseId,
      status: 'imagens_processadas',
      agente,
      imagens: r.relevantes,
      ignoradas: r.descartadas,
      ocrMs: r.ocrMs,
      envioVisual: String(enviar),
      envioPedidoSemSuporte: enviarPedido && !enviar ? 'true' : undefined,
    });
    return coletor.secaoPrompt(enviar);
  }

  /** Busca textual automatica no codigo (sem custo de IA). Falha nunca derruba a analise. */
  async function prepararPistas(textoCaso: string, caseId: string, agente: string): Promise<string> {
    // Repositorios-alvo resolvidos pelo Hub: tira do agente a rodada de leitura do catalogo.
    let alvo = '';
    try {
      const a = montarReposAlvo(textoCaso);
      alvo = a.secao;
      log({
        caso: caseId,
        status: 'repos_alvo',
        agente,
        repos: a.repos.join(', ') || 'nenhum',
        escopo: a.escopo,
      });
    } catch (e) {
      log({ caso: caseId, status: 'repos_alvo', agente, erro: (e instanceof Error ? e.message : 'erro').slice(0, 120) });
    }
    return alvo + (await prepararPistasTexto(textoCaso, caseId, agente));
  }

  async function prepararPistasTexto(textoCaso: string, caseId: string, agente: string): Promise<string> {
    try {
      const r = await buscarPistas(textoCaso);
      log({
        caso: caseId,
        status: 'pistas_codigo',
        agente,
        ancoras: r.ancoras,
        achados: r.achados,
        pastas: r.pastas,
        escopoTodo: r.escopoTodo ? 'true' : undefined,
        ms: r.ms,
      });
      return r.secao;
    } catch (e) {
      log({ caso: caseId, status: 'pistas_codigo', agente, erro: (e instanceof Error ? e.message : 'erro').slice(0, 120) });
      return '';
    }
  }

  // Consulta de status (usada pela web em modo assincrono/fila).
  router.get('/curadoria/status/:caseId', exigirUsuarioAprovado, async (req, res) => {
    try {
      if (!adaptador.consultarStatus) {
        return res.status(400).json({
          erro: 'O adaptador atual nao suporta consulta de status (nao e assincrono).',
        });
      }
      const caseId = sanitizarCaseId(req.params.caseId);
      const resultado = await adaptador.consultarStatus(caseId);
      return res.json(resultado?.parecer ? { ...resultado, parecer: filtrarStringsProfundo(resultado.parecer) } : resultado);
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Erro desconhecido';
      if (/caseId|invalid/i.test(mensagem)) return res.status(400).json({ erro: mensagem });
      return res.status(500).json({ erro: 'Erro ao consultar status.' });
    }
  });

  // Consulta dos eventos (log) de um caso pelo identificador. Protegido: o log pode
  // conter trechos do caso; exige usuario aprovado.
  router.get('/curadoria/log/:caseId', exigirUsuarioAprovado, (req, res) => {
    let caseId: string;
    try {
      caseId = sanitizarCaseId(req.params.caseId);
    } catch {
      return res.status(400).json({ erro: 'caseId invalido.' });
    }
    const { encontrado, eventos } = lerLogDoCaso(caseId);
    if (!encontrado) {
      return res.status(404).json({ erro: `Nenhum log encontrado para o caso "${caseId}".` });
    }
    return res.json({ caseId, total: eventos.length, eventos });
  });

  // Feedback do curador sobre a utilidade do parecer (mede qualidade).
  // Body JSON: { caseId: string, util: boolean, comentario?: string }
  router.post('/curadoria/feedback', exigirUsuarioAprovado, (req, res) => {
    let caseId: string;
    try {
      caseId = sanitizarCaseId(req.body?.caseId);
    } catch {
      return res.status(400).json({ erro: 'caseId invalido.' });
    }
    const util = req.body?.util;
    if (typeof util !== 'boolean') {
      return res.status(400).json({ erro: 'Informe util (boolean).' });
    }
    log({
      caso: caseId,
      status: 'feedback',
      util: String(util),
      comentario: (req.body?.comentario as string)?.slice(0, 300) || undefined,
    });
    return res.json({ ok: true, caseId, util });
  });

  // Execucao GENERICA de agente (todos que nao sao a curadoria estruturada).
  // Aceita JSON puro OU multipart (com anexo opcional de ticket no campo "ticket").
  // Os demais campos vao em req.body (texto). Resposta: { caseId, texto }.
  const uploadAgente = criarUpload(['ticket', 'anexos', 'imagens']);
  router.post('/agente/:id/analisar', exigirUsuarioAprovado, uploadAgente, filaDeAnalise((r) => String(r.params.id)), async (req, res) => {
    const coletor = new ColetorImagens();
    let liberar: (() => void) | null = null;
    let caseId = '-'; // preenchido assim que gerado; disponivel no catch (timeout/erro)
    try {
      let agente = agentePorId(req.params.id);
      if (!agente || !agente.disponivel) {
        return res.status(404).json({ erro: 'Agente nao encontrado ou indisponivel.' });
      }
      if (agente.tipo !== 'generico') {
        return res.status(400).json({ erro: 'Este agente usa fluxo proprio (ex.: /curadoria/analisar).' });
      }

      // Card unificado "Consulta de Rotina de Produto": nada e fixo. Resolve o agente
      // de consulta real pela combinacao de fontes marcadas na tela. Erro de validacao
      // (nenhuma fonte) vira 400.
      if (agente.id === ID_CONSULTA_PRODUTO) {
        // Codigo-fonte e fonte obrigatoria neste card.
        if (!parseBool(req.body?.consultarCodigo, false)) {
          return res.status(400).json(montarErroObrigatorios([{ chave: 'codigo', rotulo: 'Código-fonte (fonte obrigatória)' }]));
        }
        try {
          const idReal = resolverAgenteConsulta({
            codigo: parseBool(req.body?.consultarCodigo, false),
            documentacao: parseBool(req.body?.consultarDocumentacao, false),
            kcs: parseBool(req.body?.consultarKcs, false),
          });
          const real = agentePorId(idReal);
          if (!real) {
            return res.status(500).json({ erro: 'Agente de consulta nao encontrado no catalogo.' });
          }
          agente = real;
        } catch (e) {
          return res.status(400).json({ erro: e instanceof Error ? e.message : 'Selecione ao menos uma fonte.' });
        }
      }
      if (!adaptador.executarAgente) {
        return res.status(400).json({
          erro: `O adaptador atual (${adaptador.nome}) nao suporta execucao generica de agente.`,
        });
      }

      // Ticket anexado: texto com a posicao de cada print. Imagens avulsas: registradas.
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const ticketFile = files?.ticket?.[0];
      const brutoTicket = ticketFile
        ? await extrairTextoBruto(nomeOriginal(ticketFile), ticketFile.buffer, coletor)
        : undefined;
      for (const img of (files?.imagens ?? []).filter(ehImagem)) {
        coletor.registrarAvulsa(nomeOriginal(img), img.buffer);
      }
      const anexosLidos = await lerAnexos(comoEntrada(files?.anexos ?? []), coletor);
      coletor.organizar();
      const ticketTexto = brutoTicket !== undefined ? limparTexto(coletor.resolver(brutoTicket)) : undefined;
      const anexosTexto = anexosLidos.montar();
      const temImagens = coletor.resumo().relevantes > 0 || anexosLidos.nomes.length > 0;

      // Monta o prompt conforme o agente. Erros de validacao viram 400.
      let prompt: string;
      try {
        prompt = montarPromptDoAgente(agente.id, req.body, ticketTexto, temImagens);
      } catch (e) {
        const m = e instanceof Error ? e.message : 'Entrada invalida.';
        return res.status(400).json({ erro: m });
      }
      if (anexosTexto) prompt += `\n\n${anexosTexto}`;

      caseId = randomUUID().slice(0, 8);
      const usuario = usuarioDaRequisicao(req);

      // Trava de uso diario (mesma da curadoria). Admin isento.
      const limite = verificarLimite(usuario?.id);
      if (limite.bloqueado) {
        log({
          caso: caseId,
          status: 'bloqueado_limite',
          agente: agente.id,
          usuarioId: usuario?.id || 'anonimo',
          usuarioEmail: usuario?.email || 'anonimo',
          usadas: limite.usadas,
          limite: limite.limite,
        });
        return res.status(429).json({
          erro: `Limite diario de ${limite.limite} analises atingido. Tente novamente amanha.`,
          limite: limite.limite,
          usadas: limite.usadas,
        });
      }

      // Vaga de execucao antes de registrar (recusa nao consome cota diaria).
      liberar = reservarExecucao();
      if (!liberar) {
        log({ caso: caseId, status: 'recusado_ocupado', agente: agente.id });
        return res.status(503).json({ erro: 'Muitas analises em andamento. Tente novamente em instantes.' });
      }

      // Perfil de resposta do usuario AUTENTICADO (nunca de campo enviado pelo cliente).
      const perfil: PerfilResposta = perfilSeAplica(agente.id) ? perfilDaRequisicao(req) : 'completa';

      log({
        caso: caseId,
        status: 'requisicao',
        origem: 'web',
        agente: agente.id,
        usuarioId: usuario?.id || 'anonimo',
        usuarioEmail: usuario?.email || 'anonimo',
        perfil_resposta: perfilSeAplica(agente.id) ? perfil : undefined,
        anexos: resumoAnexosLog(anexosLidos),
      });

      // OCR e pistas (lentos, sem custo de IA) so depois da vaga reservada.
      prompt += await prepararImagens(coletor, caseId, parseBool(req.body?.enviarImagens, false), agente.id);
      if (usaCodigo(agente.id, req.body)) {
        const b = req.body ?? {};
        const textoCaso = [b.pontos, b.pergunta, b.produtoModulo, b.observacoes, b.mensagemErro, ticketTexto?.slice(0, 12000), anexosTexto.slice(0, 6000)]
          .filter((v) => typeof v === 'string' && v.trim())
          .join('\n');
        prompt += await prepararPistas(textoCaso, caseId, agente.id);
      }
      if (perfil === 'explicativa') prompt += BLOCO_PERFIL_EXPLICATIVO;

      // Modelo por agente: consulta decide por fonte (robusto se toca codigo,
      // economico se so doc/KCS); investigador de logs sempre robusto.
      const modeloKiro =
        agente.id === 'investigador-logs'
          ? modeloRobusto()
          : modeloParaConsulta({
              codigo: parseBool(req.body?.consultarCodigo, false),
              documentacao: parseBool(req.body?.consultarDocumentacao, false),
              kcs: parseBool(req.body?.consultarKcs, false),
            });

      const req_: AgenteRequest = {
        caseId,
        agenteId: agente.id,
        agenteKiro: agente.agenteKiro,
        prompt,
        modeloKiro,
      };
      const resultado = await adaptador.executarAgente(req_);
      // Filtro em codigo (sem IA), depois da resposta pronta: caminho local e, no perfil explicativo, codigo.
      const texto = filtrarRespostaAgente(resultado.texto, { agenteId: agente.id, perfil, caso: caseId });
      return res.json({
        caseId,
        agente: agente.id,
        texto,
        perfilResposta: perfil === 'explicativa' ? perfil : undefined,
        parcial: resultado.parcial ? true : undefined,
      });
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Erro desconhecido';
      log({ caso: caseId, status: 'erro', agente: req.params.id, detalhe: mensagem.slice(0, 200) });
      if (ehTimeout(err)) return res.status(504).json(corpoTimeout(err, caseId));
      return res.status(500).json({ erro: 'Erro interno ao processar a analise.' });
    } finally {
      liberar?.();
      coletor.limpar();
    }
  });

  // ============================ CHAT (conversa continua) ============================
  // Modo chat dos agentes de TEXTO (consulta de rotina de produto e investigador de
  // logs): mantem o CONTEXTO entre mensagens via kiro-cli --resume-id.
  //  - 1a mensagem (sem sessionId): monta o prompt completo (como /agente/:id/analisar),
  //    reserva vaga e consome 1 da cota diaria (conversa inteira = 1 analise).
  //  - mensagens seguintes (com sessionId): enviam SO o texto novo + resumeId; NAO
  //    consomem cota de novo (continuacao da mesma analise).
  router.post('/conversa/:id/mensagem', exigirUsuarioAprovado, uploadAgente, filaDeAnalise((r) => String(r.params.id)), async (req, res) => {
    const coletor = new ColetorImagens();
    let liberar: (() => void) | null = null;
    let caseId = '-'; // preenchido assim que gerado; disponivel no catch (timeout/erro)
    try {
      let agente = agentePorId(req.params.id);
      if (!agente || !agente.disponivel) {
        return res.status(404).json({ erro: 'Agente nao encontrado ou indisponivel.' });
      }
      if (agente.tipo !== 'generico') {
        return res.status(400).json({ erro: 'Chat disponivel apenas para os agentes de consulta e investigador de logs.' });
      }
      if (!adaptador.executarAgente) {
        return res.status(400).json({ erro: `O adaptador atual (${adaptador.nome}) nao suporta chat.` });
      }

      const sessionId = (req.body?.sessionId as string)?.trim() || undefined;
      const continuacao = !!sessionId;

      // Card unificado: resolve o agente real pela combinacao de fontes (so na 1a msg
      // importa para montar o prompt; na continuacao o contexto ja esta na sessao).
      if (agente.id === ID_CONSULTA_PRODUTO) {
        // Codigo-fonte obrigatorio so na 1a mensagem (continuacao reaproveita a sessao).
        if (!continuacao && !parseBool(req.body?.consultarCodigo, false)) {
          return res.status(400).json(montarErroObrigatorios([{ chave: 'codigo', rotulo: 'Código-fonte (fonte obrigatória)' }]));
        }
        try {
          const idReal = resolverAgenteConsulta({
            codigo: parseBool(req.body?.consultarCodigo, false),
            documentacao: parseBool(req.body?.consultarDocumentacao, false),
            kcs: parseBool(req.body?.consultarKcs, false),
          });
          const real = agentePorId(idReal);
          if (!real) return res.status(500).json({ erro: 'Agente de consulta nao encontrado.' });
          agente = real;
        } catch (e) {
          return res.status(400).json({ erro: e instanceof Error ? e.message : 'Selecione ao menos uma fonte.' });
        }
      }

      // Investigador de logs, ETAPA 1: Kibana, Periodo e Primitiva sao obrigatorios (mensagem do
      // log e usuario continuam opcionais). Antes de OCR, vaga e IA: nao gasta credito.
      if (agente.id === 'investigador-logs' && !continuacao) {
        const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
        const faltandoLogs = [
          ...(['opensearch', 'elastic'].includes(txt(req.body?.fonte)) ? [] : [{ chave: 'fonte', rotulo: 'Kibana' }]),
          ...(txt(req.body?.periodo) ? [] : [{ chave: 'periodo', rotulo: 'Período' }]),
          ...(txt(req.body?.primitiva) ? [] : [{ chave: 'primitiva', rotulo: 'Primitiva' }]),
        ];
        if (faltandoLogs.length) return res.status(400).json(montarErroObrigatorios(faltandoLogs));
      }

      // Anexos (ticket + imagens) desta mensagem.
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const ticketFile = files?.ticket?.[0];
      const brutoTicket = ticketFile
        ? await extrairTextoBruto(nomeOriginal(ticketFile), ticketFile.buffer, coletor)
        : undefined;
      for (const img of (files?.imagens ?? []).filter(ehImagem)) {
        coletor.registrarAvulsa(nomeOriginal(img), img.buffer);
      }
      // Anexos extras (so na 1a mensagem entram no prompt; a etapa 2 do investigador nao recebe novos).
      const anexosLidos = await lerAnexos(comoEntrada(files?.anexos ?? []), coletor);
      coletor.organizar();
      const ticketTexto = brutoTicket !== undefined ? limparTexto(coletor.resolver(brutoTicket)) : undefined;
      const anexosTexto = continuacao ? '' : anexosLidos.montar();
      const temImagens = coletor.resumo().relevantes > 0 || anexosLidos.nomes.length > 0;

      const textoMsg = ((req.body?.texto as string) || '').trim().slice(0, 8000);
      if (!textoMsg && !ticketTexto?.trim() && !temImagens) {
        return res.status(400).json({ erro: 'Escreva uma mensagem, anexe o ticket ou envie prints.' });
      }

      const usuario = usuarioDaRequisicao(req);
      caseId = randomUUID().slice(0, 8);

      // Cota diaria: SO na 1a mensagem (continuacao nao consome). Admin isento.
      if (!continuacao) {
        const limite = verificarLimite(usuario?.id);
        if (limite.bloqueado) {
          return res.status(429).json({
            erro: `Limite diario de ${limite.limite} analises atingido. Tente novamente amanha.`,
            limite: limite.limite,
            usadas: limite.usadas,
          });
        }
      }

      liberar = reservarExecucao();
      if (!liberar) {
        log({ caso: caseId, status: 'recusado_ocupado', agente: agente.id });
        return res.status(503).json({ erro: 'Muitas analises em andamento. Tente novamente em instantes.' });
      }

      // Perfil de resposta do usuario AUTENTICADO. Etapa 1 do investigador (so logs) nao usa perfil.
      const etapaPerfil: 'logs' | 'completa' = agente.id === 'investigador-logs' && !continuacao ? 'logs' : 'completa';
      const aplicaPerfil = perfilSeAplica(agente.id, etapaPerfil);
      const perfil: PerfilResposta = aplicaPerfil ? perfilDaRequisicao(req) : 'completa';

      log({
        caso: caseId,
        status: 'requisicao',
        origem: 'chat',
        agente: agente.id,
        rodada: continuacao ? 'continuacao' : 'inicio',
        usuarioId: usuario?.id || 'anonimo',
        usuarioEmail: usuario?.email || 'anonimo',
        perfil_resposta: aplicaPerfil ? perfil : undefined,
        anexos: resumoAnexosLog(anexosLidos),
      });

      // Monta o prompt. 1a msg: prompt completo com guardrails (reusa montarPromptDoAgente).
      // Continuacao: so o texto novo (o contexto/guardrails ja vivem na sessao retomada).
      // Investigador de logs em DUAS ETAPAS: a 1a mensagem (inicio) extrai SO os logs
      // e oferece a analise de codigo; a continuacao (apos o "sim") faz a fase de codigo.
      // Isso evita a fase de codigo travar a extracao de log. Demais agentes: fluxo normal.
      const ehLogsEtapa1 = agente.id === 'investigador-logs' && !continuacao;
      const etapaLogs: 'logs' | 'completa' = ehLogsEtapa1 ? 'logs' : 'completa';

      let prompt: string;
      if (continuacao) {
        prompt = textoMsg;
        // Continuacao do investigador = ETAPA 2 (analise de codigo com os logs ja extraidos).
        // Reforca o metodo para ir direto ao repo do servico pelo indice, sem grep na raiz.
        // ETAPA 2: o Hub (sem IA) le a resposta da etapa 1 que a tela reenvia (evidencias),
        // resolve servico -> repo, roda repos-alvo + pistas e entrega as mesmas regras dos
        // demais agentes (caso f1a13456: sem isso a IA procurava o repo no workspace inteiro).
        if (agente.id === 'investigador-logs') {
          const evidencias = typeof req.body?.evidencias === 'string' ? req.body.evidencias.slice(0, 12_000) : '';
          const e2 = await prepararEtapa2(evidencias || textoMsg);
          log({
            caso: caseId,
            status: 'repos_alvo',
            agente: agente.id,
            etapa: '2',
            servicos: e2.servicos.join(', ') || 'nenhum',
            primitivas: e2.primitivas.join(', ') || 'nenhuma',
            repos: e2.repos.join(', ') || 'nenhum',
            pistas: e2.pistas,
            evidencias: evidencias ? `${evidencias.length} chars` : 'nao enviadas (tela antiga)',
          });
          prompt += `\n\n${e2.secao}`;
        }
      } else {
        // Reaproveita o montador dos agentes de consulta/logs: injeta o texto do chat
        // como "pergunta" e repassa as fontes/campos que vierem no corpo.
        const body = { ...req.body, pergunta: textoMsg };
        try {
          prompt = montarPromptDoAgente(agente.id, body, ticketTexto, temImagens, etapaLogs);
        } catch (e) {
          return res.status(400).json({ erro: e instanceof Error ? e.message : 'Entrada invalida.' });
        }
      }

      if (anexosTexto) prompt += `\n\n${anexosTexto}`;

      // OCR + pistas so na 1a mensagem (continuacao herda o contexto). Na etapa 1 de
      // logs NAO preparamos pistas de codigo (seria busca de codigo, que deixamos p/ depois).
      if (!continuacao) {
        prompt += await prepararImagens(coletor, caseId, parseBool(req.body?.enviarImagens, false), agente.id);
        if (!ehLogsEtapa1 && usaCodigo(agente.id, req.body)) {
          const b = req.body ?? {};
          const textoCaso = [b.pontos, textoMsg, b.produtoModulo, b.mensagemErro, ticketTexto?.slice(0, 12000), anexosTexto.slice(0, 6000)]
            .filter((v) => typeof v === 'string' && v.trim())
            .join('\n');
          prompt += await prepararPistas(textoCaso, caseId, agente.id);
        }
      }

      if (perfil === 'explicativa') prompt += BLOCO_PERFIL_EXPLICATIVO;

      const modeloKiro =
        agente.id === 'investigador-logs'
          ? modeloRobusto()
          : modeloParaConsulta({
              codigo: parseBool(req.body?.consultarCodigo, false),
              documentacao: parseBool(req.body?.consultarDocumentacao, false),
              kcs: parseBool(req.body?.consultarKcs, false),
            });

      // Investigador em 2 etapas usa DOIS agentes diferentes:
      //  - etapa 1 (so logs): agente "investigador-logs-extracao" — SO os MCPs de logs,
      //    sem codebase-memory, para subir rapido e nunca travar/bloquear por indice.
      //  - etapa 2 (codigo): agente "investigador-logs" completo (com codebase-memory).
      // Como os agentes diferem, a etapa 2 NAO usa resume (sessao nova); o contexto dos
      // logs ja foi reinjetado no prompt da continuacao (bloco [ETAPA 2]).
      let agenteKiroUsar = agente.agenteKiro;
      let resumeUsar = sessionId;
      if (agente.id === 'investigador-logs') {
        if (ehLogsEtapa1) {
          agenteKiroUsar = 'investigador-logs-extracao';
        } else {
          agenteKiroUsar = 'investigador-logs';
          resumeUsar = sessionId; // mantem contexto se o resume funcionar entre agentes
        }
      }

      const resultado = await adaptador.executarAgente({
        caseId,
        agenteId: agente.id,
        agenteKiro: agenteKiroUsar,
        prompt,
        modeloKiro,
        resumeId: resumeUsar,
      });

      // Filtro em codigo (sem IA), depois da resposta pronta: caminho local e, no perfil explicativo, codigo.
      const texto = filtrarRespostaAgente(resultado.texto, { agenteId: agente.id, perfil, etapa: etapaPerfil, caso: caseId });
      return res.json({
        caseId,
        agente: agente.id,
        texto,
        perfilResposta: perfil === 'explicativa' ? perfil : undefined,
        // sessionId para o front continuar a conversa. Mantem o anterior se o CLI
        // nao reportar um novo (continuacao costuma preservar o mesmo id).
        sessionId: resultado.sessionId || sessionId,
        parcial: resultado.parcial ? true : undefined,
      });
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Erro desconhecido';
      log({ caso: caseId, status: 'erro', agente: req.params.id, detalhe: mensagem.slice(0, 200) });
      if (ehTimeout(err)) return res.status(504).json(corpoTimeout(err, caseId));
      return res.status(500).json({ erro: 'Erro interno ao processar a mensagem.' });
    } finally {
      liberar?.();
      coletor.limpar();
    }
  });

  // Upload do Criador de Tarefas: ticket + anexos extras + prints + .har do F12 (campo "har",
  // .har ou .json; limite maior porque o .har costuma ter varios MB).
  const uploadTarefa = criarUpload(['ticket', 'anexos', 'imagens', 'har']);

  // Criador de Tarefas: rascunho da tarefa do Azure a partir do ticket do Zendesk.
  // Uma chamada por tarefa (sem rodadas desde 10/11/2026). Score, obrigatorios e status:
  // calculados aqui (domain/tarefa.ts); o status nao bloqueia a copia na tela.
  router.post('/tarefa/gerar', exigirUsuarioAprovado, uploadTarefa, filaDeAnalise('criador-tarefas'), async (req, res) => {
    const coletor = new ColetorImagens();
    let liberar: (() => void) | null = null;
    let caseId = '-'; // preenchido assim que gerado; disponivel no catch (timeout/erro)
    try {
      const agente = agentePorId(ID_CRIADOR_TAREFAS);
      if (!agente?.disponivel || !adaptador.executarAgente) {
        return res.status(400).json({ erro: `O adaptador atual (${adaptador.nome}) nao suporta o Criador de Tarefas.` });
      }
      const body = req.body ?? {};
      // Tipos: incidente, erro, servico e documentacao (incidente_duvida antigo conta como incidente).
      const tipo = normalizarTipo(body.tipo);
      if (!tipo) {
        return res.status(400).json({ erro: 'Escolha o tipo da tarefa: Incidente, Erro, Serviço ou Documentação.' });
      }

      // Guardrails de entrada: mascara credenciais e corta cada campo no limite.
      const limpo = (v: unknown, max: number) =>
        typeof v === 'string' ? mascararCredenciais(v.trim()).slice(0, max) : '';
      // Lista de itens (passos, chamadas): 1 item por linha, sem numeracao, ate o limite.
      const limpoLista = (v: unknown, maxItem: number, limite: number) =>
        typeof v === 'string'
          ? v.split(/\r?\n/).map((l) => mascararCredenciais(l.replace(/^\s*(\d+[.)-]|[-*•])\s*/, '').trim()).slice(0, maxItem))
              .filter(Boolean).slice(0, limite).join('\n')
          : '';
      const inc = usaTemplateIncidente(tipo);
      const srv = tipo === 'servico';
      const doc = tipo === 'documentacao';
      // So entra o que pertence ao tipo (o resto e zerado, como a simulacao ja era).
      const soInc = (v: string) => (inc ? v : '');
      const soSrv = (v: string) => (srv ? v : '');
      const soDoc = (v: string) => (doc ? v : '');
      const realizadaBruta = limpo(body.simulacaoRealizada, 10);
      const realizada = inc ? (/^(sim|s)$/i.test(realizadaBruta) ? 'sim' : /^(n[aã]o|nao|n)$/i.test(realizadaBruta) ? 'nao' : '') : '';
      const campos: CamposInformados = {
        ambiente: limpo(body.ambiente, LIMITES.curto),
        tenant: limpo(body.tenant, LIMITES.curto),
        clienteNome: limpo(body.clienteNome, LIMITES.curto),
        clienteCodigo: limpo(body.clienteCodigo, LIMITES.curto),
        contexto: limpo(body.contexto, LIMITES.curto),
        impacto: limpo(body.impacto, LIMITES.descricao),
        contorno: limpo(body.contorno, LIMITES.descricao),
        paginaDocumentacao: limpo(body.paginaDocumentacao, 500),
        // Simulacao: Sim -> texto + tenant/ambiente interno; Nao -> so o motivo.
        simulacaoRealizada: realizada,
        simulacao: realizada === 'sim' ? limpo(body.simulacao, LIMITES.mensagem) : '',
        tenantInterno: realizada === 'sim' ? limpo(body.tenantInterno, LIMITES.curto) : '',
        ambienteInterno: realizada === 'sim' ? limpo(body.ambienteInterno, LIMITES.curto) : '',
        motivoNaoSimulou: realizada === 'nao' ? limpo(body.motivoNaoSimulou, LIMITES.descricao) : '',
        // Artefato e resultado obtido (em Documentacao = descricao do problema): Incidente/Erro e Documentacao.
        artefato: inc || doc ? limpo(body.artefato, LIMITES.descricao) : '',
        resultadoObtido: inc || doc ? limpo(body.resultadoObtido, LIMITES.descricao) : '',
        analistaResponsavel: soInc(limpo(body.analistaResponsavel, LIMITES.curto)),
        resumo: soInc(limpo(body.resumo, LIMITES.resumo)),
        chamadas: soInc(limpoLista(body.chamadas, LIMITES.chamada, LIMITES.chamadas)),
        severidade: soInc(limpo(body.severidade, LIMITES.curto)),
        justificativaSeveridade: soInc(limpo(body.justificativaSeveridade, LIMITES.descricao)),
        passos: soInc(limpoLista(body.passos, LIMITES.passo, LIMITES.passos)),
        motivoSemPassos: soInc(limpo(body.motivoSemPassos, LIMITES.descricao)),
        resultadoEsperado: soInc(limpo(body.resultadoEsperado, LIMITES.descricao)),
        navegador: soInc(limpo(body.navegador, LIMITES.curto)),
        frequencia: soInc(limpo(body.frequencia, LIMITES.curto)),
        desdeQuando: soInc(limpo(body.desdeQuando, LIMITES.curto)),
        tentativas: soInc(limpo(body.tentativas, LIMITES.descricao)),
        dataHora: soInc(limpo(body.dataHora, LIMITES.curto)),
        evidenciaNaoObtida: soInc(limpo(body.evidenciaNaoObtida, LIMITES.descricao)),
        integracao: soInc(limpo(body.integracao, LIMITES.curto)),
        comportamentoIntegracao: soInc(limpo(body.comportamentoIntegracao, LIMITES.descricao)),
        origemProblema: soSrv(limpo(body.origemProblema, LIMITES.descricao)),
        servicoSolicitado: soSrv(limpo(body.servicoSolicitado, LIMITES.descricao)),
        impactoOperacional: soSrv(limpo(body.impactoOperacional, LIMITES.descricao)),
        impactoLegal: soSrv(limpo(body.impactoLegal, LIMITES.descricao)),
        impactoFinanceiro: soSrv(limpo(body.impactoFinanceiro, LIMITES.descricao)),
        impactoNegocio: soSrv(limpo(body.impactoNegocio, LIMITES.descricao)),
        novaDocumentacao: soDoc(limpo(body.novaDocumentacao, LIMITES.descricao)),
        solucao: soDoc(limpo(body.solucao, LIMITES.descricao)),
        origem: soDoc(limpo(body.origem, LIMITES.curto)),
      };
      const relato = limpo(body.relato, LIMITES.mensagem);
      const tarefaId = sanitizarCaseId(typeof body.tarefaId === 'string' && body.tarefaId ? body.tarefaId : randomUUID().slice(0, 8));

      // Ticket (texto + posicao dos prints) e prints avulsos.
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const ticketFile = files?.ticket?.[0];

      // Incidente/Erro: todos os campos de entrada sao obrigatorios (exceto o .har). Validado em
      // codigo ANTES de OCR, vaga, cota e IA (nao gasta credito). A mensagem antiga "Anexe o
      // ticket..." continua vindo primeiro quando nao ha nenhuma entrada (teste-fila espera 400 dela).
      const nImagens = [...(files?.imagens ?? []), ...(files?.anexos ?? [])].filter(ehImagem).length;
      const semEntrada = !relato && !ticketFile && !nImagens && !files?.har?.length && !files?.anexos?.length;
      if (usaTemplateIncidente(tipo)) {
        if (semEntrada) {
          return res.status(400).json({ erro: 'Anexe o ticket, cole o relato, envie prints ou o arquivo .har.' });
        }
        const faltando = faltandoEntradaIncidente({
          ticket: !!ticketFile,
          relato,
          ambiente: campos.ambiente ?? '',
          tenant: campos.tenant ?? '',
          clienteNome: campos.clienteNome ?? '',
          contexto: campos.contexto ?? '',
          artefato: campos.artefato ?? '',
          impacto: campos.impacto ?? '',
          contorno: campos.contorno ?? '',
          simulacaoRealizada: campos.simulacaoRealizada ?? '',
          simulacao: campos.simulacao ?? '',
          tenantInterno: campos.tenantInterno ?? '',
          ambienteInterno: campos.ambienteInterno ?? '',
          motivoNaoSimulou: campos.motivoNaoSimulou ?? '',
        });
        if (faltando.length) return res.status(400).json(montarErroObrigatorios(faltando));
      } else {
        // Servico e Documentacao: os campos obrigatorios do template (400 antes de OCR, vaga e IA).
        // Sem nenhuma entrada (nem campos), vale a mensagem antiga "Anexe o ticket...".
        const semCampos = Object.values(campos).every((v) => !v);
        if (semEntrada && semCampos) {
          return res.status(400).json({ erro: 'Anexe o ticket, cole o relato, envie prints ou o arquivo .har.' });
        }
        const faltando =
          tipo === 'servico'
            ? faltandoEntradaServico({
                tenant: campos.tenant ?? '',
                clienteNome: campos.clienteNome ?? '',
                origemProblema: campos.origemProblema ?? '',
                servicoSolicitado: campos.servicoSolicitado ?? '',
                impactoOperacional: campos.impactoOperacional ?? '',
                impactoLegal: campos.impactoLegal ?? '',
                impactoFinanceiro: campos.impactoFinanceiro ?? '',
                impactoNegocio: campos.impactoNegocio ?? '',
                impacto: campos.impacto ?? '',
              })
            : faltandoEntradaDocumentacao({ artefato: campos.artefato ?? '', resultadoObtido: campos.resultadoObtido ?? '' });
        if (faltando.length) return res.status(400).json(montarErroObrigatorios(faltando));
      }

      const brutoTicket = ticketFile
        ? await extrairTextoBruto(nomeOriginal(ticketFile), ticketFile.buffer, coletor)
        : undefined;
      for (const img of (files?.imagens ?? []).filter(ehImagem)) {
        coletor.registrarAvulsa(nomeOriginal(img), img.buffer);
      }
      const anexosLidos = await lerAnexos(comoEntrada(files?.anexos ?? []), coletor);
      coletor.organizar();
      const ticket = brutoTicket !== undefined ? mascararCredenciais(limparTexto(coletor.resolver(brutoTicket))) : undefined;
      // Texto dos anexos extras (o .har dos anexos entra pelas chamadas, nao repetido no texto).
      const anexosTexto = anexosLidos.montar({ harNoTexto: false });
      const temImagens = coletor.resumo().relevantes > 0;
      // .har do F12 (campo "har" e/ou .har em "anexos"): lido pelo Hub, sem IA (so metodo, rota,
      // status, erro e nomes de campos).
      const harFile = files?.har?.[0];
      const harCampo: ResultadoHar | undefined = harFile ? lerHar(harFile.buffer) : undefined;
      const harAnexo = anexosLidos.har;
      const har: ResultadoHar | undefined =
        harCampo && harAnexo
          ? {
              chamadas: [],
              linhas: [...harCampo.linhas, ...harAnexo.linhas].slice(0, 25),
              totalRequisicoes: harCampo.totalRequisicoes + harAnexo.totalRequisicoes,
              aviso: harCampo.aviso ?? harAnexo.aviso,
            }
          : (harCampo ?? harAnexo);
      // Servico/Documentacao ja passaram pelos obrigatorios do template (os campos sao a entrada).
      if (usaTemplateIncidente(tipo) && !relato && !ticket && !temImagens && !har?.linhas.length && !anexosLidos.nomes.length) {
        return res.status(400).json({ erro: 'Anexe o ticket, cole o relato, envie prints ou o arquivo .har.' });
      }

      caseId = randomUUID().slice(0, 8);
      const usuario = usuarioDaRequisicao(req);

      // Limite diario: cada geracao conta (nao ha mais rodadas de complemento).
      const limite = verificarLimite(usuario?.id);
      if (limite.bloqueado) {
        return res.status(429).json({
          erro: `Limite diario de ${limite.limite} analises atingido. Tente novamente amanha.`,
          limite: limite.limite,
          usadas: limite.usadas,
        });
      }
      liberar = reservarExecucao();
      if (!liberar) {
        log({ caso: caseId, status: 'recusado_ocupado', agente: agente.id });
        return res.status(503).json({ erro: 'Muitas analises em andamento. Tente novamente em instantes.' });
      }

      log({
        caso: caseId,
        status: 'requisicao',
        origem: 'web',
        agente: agente.id,
        tarefa: tarefaId,
        tipoTarefa: tipo,
        har: har ? `${har.linhas.length} chamada(s) de ${har.totalRequisicoes} requisicao(oes)` : undefined,
        anexos: resumoAnexosLog(anexosLidos),
        usuarioId: usuario?.id || 'anonimo',
        usuarioEmail: usuario?.email || 'anonimo',
      });

      // OCR so depois da vaga; o texto lido tambem passa pela mascara de credenciais.
      const secaoImagens = mascararCredenciais(
        await prepararImagens(coletor, caseId, parseBool(body.enviarImagens, false), agente.id),
      );
      const prompt = montarPromptTarefa({
        tipo,
        campos,
        relato,
        ticket,
        chamadasHar: har?.linhas,
        anexos: anexosTexto || undefined,
        imagens: secaoImagens,
      });

      const resultado = await adaptador.executarAgente({ caseId, agenteId: agente.id, agenteKiro: agente.agenteKiro, prompt, modeloKiro: modeloRobusto() });
      const bruto = isolarJson(resultado.texto);
      if (!bruto) {
        log({ caso: caseId, status: 'erro', agente: agente.id, detalhe: 'resposta sem JSON valido' });
        return res.status(502).json({ erro: 'O agente não devolveu um rascunho válido. Tente novamente.' });
      }

      // Campo informado pelo analista (e as chamadas do .har) valem quando a IA deixou vazio.
      completarComInformados(bruto, campos, tipo !== 'documentacao' ? har?.linhas : undefined);

      // Evidencias anexadas (sem IA): o que o analista realmente enviou. A IA complementa com logs/contextId citados.
      if (tipo !== 'documentacao') {
        const anexos: string[] = [];
        if (ticketFile) anexos.push(`Ticket do Zendesk (${nomeOriginal(ticketFile)})`);
        if (har) anexos.push(`Arquivo .har (${har.linhas.length} chamada(s))`);
        const outros = anexosLidos.nomes.filter((n) => !/\.har$/i.test(n) && !/\.(png|jpe?g)$/i.test(n));
        if (outros.length) anexos.push(`Anexos: ${outros.join(', ')}`);
        const nPrints = coletor.resumo().relevantes;
        if (nPrints > 0) anexos.push(`${nPrints} print(s)`);
        const daIa = Array.isArray(bruto.evidencias) ? bruto.evidencias.filter((x: unknown) => typeof x === 'string' && x.trim()) : [];
        bruto.evidencias = daIa.length ? daIa : anexos;
      }

      const rascunho = validarTarefa(bruto, tipo, usuario?.nome || 'Analista', coletor.numeros());
      if (har?.aviso) rascunho.avisos.push(har.aviso);
      // Cada print volta com a SECAO do texto onde aparece (a tela poe a imagem no lugar certo).
      const imagens = rascunho.conteudo.imagens
        .map((i) => ({ numero: i.numero, legenda: i.legenda, secao: i.secao, ...coletor.dataUrl(i.numero) }))
        .filter((i) => !!i.dataUrl);

      log({
        caso: caseId,
        status: 'tarefa_validada',
        agente: agente.id,
        tarefa: tarefaId,
        score: rascunho.score,
        situacao: rascunho.status,
        pendencias: rascunho.pendencias.length,
      });
      // Nenhum caminho/link local no rascunho (filtro sem IA; as imagens ficam fora: sao data URLs).
      return res.json({ caseId, tarefaId, rascunho: filtrarStringsProfundo(rascunho), imagens });
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Erro desconhecido';
      log({ caso: caseId, status: 'erro', agente: ID_CRIADOR_TAREFAS, detalhe: mensagem.slice(0, 200) });
      if (/caseId/i.test(mensagem)) return res.status(400).json({ erro: 'Identificador da tarefa invalido.' });
      if (ehTimeout(err)) return res.status(504).json({ erro: MSG_TIMEOUT, timeout: true, caseId });
      return res.status(500).json({ erro: 'Erro interno ao gerar a tarefa.' });
    } finally {
      liberar?.();
      coletor.limpar();
    }
  });

  // Consumo diario do usuario logado (para a tela mostrar quantas restam).
  router.get('/limite', exigirUsuarioAprovado, (req, res) => {
    const usuario = usuarioDaRequisicao(req);
    const l = verificarLimite(usuario?.id);
    return res.json({
      limite: l.limite,
      usadas: l.usadas,
      restantes: l.restantes === Number.POSITIVE_INFINITY ? null : l.restantes,
      ilimitado: l.restantes === Number.POSITIVE_INFINITY,
    });
  });

  // Metricas agregadas do produto (para o dashboard Admin).
  router.get('/metricas', exigirUsuarioAprovado, (_req, res) => {
    try {
      return res.json(calcularMetricas());
    } catch {
      return res.status(500).json({ erro: 'Erro ao calcular metricas.' });
    }
  });

  return router;
}

/** O agente vai consultar codigo-fonte nesta execucao? (fonte fixa ou marcada na tela) */
function usaCodigo(agenteId: string, body: any): boolean {
  if (agenteId === 'investigador-logs') return true;
  const fixas = FONTES_FIXAS[agenteId as IdAgenteConsulta];
  return !!fixas && (fixas.includes('codigo') || parseBool(body?.consultarCodigo, false));
}

/** JSON vindo de campo multipart; devolve o padrao se ausente ou invalido. */
function lerJson<T>(valor: unknown, padrao: T): T {
  if (typeof valor !== 'string' || !valor.trim() || valor.length > 60_000) return padrao;
  try {
    return JSON.parse(valor) as T;
  } catch {
    return padrao;
  }
}

/** Isola o objeto JSON da resposta do agente (tolera cercas ``` e texto em volta). */
function isolarJson(texto: string): any | null {
  let t = texto.trim();
  const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (cerca) t = cerca[1].trim();
  const ini = t.indexOf('{');
  const fim = t.lastIndexOf('}');
  if (ini < 0 || fim <= ini) return null;
  try {
    const obj = JSON.parse(t.slice(ini, fim + 1));
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

/** Preenche com o que o analista informou os campos que a IA deixou vazios. */
function completarComInformados(bruto: any, c: CamposInformados, chamadasHar?: string[]): void {
  const vazio = (v: unknown) => typeof v !== 'string' || !v.trim();
  if (vazio(bruto.ambiente) && c.ambiente) bruto.ambiente = c.ambiente;
  if (vazio(bruto.tenant) && c.tenant) bruto.tenant = c.tenant;
  // "contexto" e o nome antigo de "modulo" (a IA ainda pode devolve-lo).
  if (vazio(bruto.modulo) && vazio(bruto.contexto) && c.contexto) bruto.modulo = c.contexto;
  // Servico: o impacto informado (texto livre) so entra se a IA nao classificou nenhuma categoria.
  const temCategoria = ['impactoOperacional', 'impactoLegal', 'impactoFinanceiro', 'impactoNegocio'].some((k) => !vazio(bruto[k]));
  if (vazio(bruto.impacto) && c.impacto && !temCategoria) bruto.impacto = c.impacto;
  if (vazio(bruto.contorno) && c.contorno) bruto.contorno = c.contorno;
  if (vazio(bruto.paginaDocumentacao) && c.paginaDocumentacao) bruto.paginaDocumentacao = c.paginaDocumentacao;
  // Campos novos do template: o que o analista informou preenche o que a IA deixou vazio.
  for (const k of [
    'analistaResponsavel', 'resumo', 'artefato', 'severidade', 'justificativaSeveridade', 'motivoSemPassos',
    'resultadoEsperado', 'resultadoObtido', 'navegador', 'desdeQuando', 'tentativas', 'dataHora',
    'evidenciaNaoObtida', 'integracao', 'comportamentoIntegracao', 'origemProblema', 'servicoSolicitado',
    'impactoOperacional', 'impactoLegal', 'impactoFinanceiro', 'impactoNegocio', 'novaDocumentacao', 'solucao', 'origem',
  ] as const) {
    if (vazio(bruto[k]) && c[k]) bruto[k] = c[k];
  }
  // Frequencia e "foi realizada simulacao?" sao escolhas do analista (radio/select): valem mais que o inferido.
  if (c.frequencia) bruto.frequencia = c.frequencia;
  // Passo a passo informado (1 por linha) entra quando a IA nao listou nenhum.
  const lerLista = (v: unknown) => (Array.isArray(v) ? v.some((x: unknown) => !vazio(x)) : !vazio(v));
  if (c.passos && !lerLista(bruto.passos)) bruto.passos = c.passos.split('\n');
  if (c.simulacaoRealizada || c.tenantInterno || c.ambienteInterno || c.motivoNaoSimulou) {
    if (!bruto.simulacao || typeof bruto.simulacao !== 'object') bruto.simulacao = {};
    if (c.simulacaoRealizada) bruto.simulacao.realizada = c.simulacaoRealizada;
    if (vazio(bruto.simulacao.tenant) && c.tenantInterno) bruto.simulacao.tenant = c.tenantInterno;
    if (vazio(bruto.simulacao.ambiente) && c.ambienteInterno) bruto.simulacao.ambiente = c.ambienteInterno;
    if (vazio(bruto.simulacao.motivoNaoSimulou) && c.motivoNaoSimulou) bruto.simulacao.motivoNaoSimulou = c.motivoNaoSimulou;
  }
  if (!bruto.cliente || typeof bruto.cliente !== 'object') bruto.cliente = {};
  if (vazio(bruto.cliente.nome) && c.clienteNome) bruto.cliente.nome = c.clienteNome;
  if (vazio(bruto.cliente.codigo) && c.clienteCodigo) bruto.cliente.codigo = c.clienteCodigo;
  // A simulacao agora e texto livre estruturado pela IA (sem campos separados para copiar).
  // Chamadas: se a IA nao listou nenhuma e o .har trouxe, usa as do .har como estao.
  // As chamadas digitadas pelo analista complementam o .har (sem repetir).
  const semChamadas = !Array.isArray(bruto.chamadas) || !bruto.chamadas.some((x: unknown) => !vazio(x));
  if (semChamadas && (c.chamadas || chamadasHar?.length)) {
    const todas = [...(c.chamadas ? c.chamadas.split('\n') : []), ...(chamadasHar ?? [])];
    bruto.chamadas = todas.filter((x, i) => todas.indexOf(x) === i);
  }
}

function parseBool(valor: unknown, padrao: boolean): boolean {
  if (valor === undefined || valor === null || valor === '') return padrao;
  return valor === true || valor === 'true' || valor === '1' || valor === 'on';
}

/** Texto obrigatorio (trim) com limite de tamanho; lanca erro de validacao. */
function textoObrigatorio(valor: unknown, campo: string, max = 8000): string {
  const s = typeof valor === 'string' ? valor.trim() : '';
  if (!s) throw new Error(`Informe "${campo}".`);
  return s.slice(0, max);
}

/**
 * Monta o prompt do agente generico a partir do body da requisicao.
 * Cada agente valida e formata suas proprias entradas (espelha a curadoria).
 * ticketTexto: texto extraido de um ticket anexado (opcional).
 */
function montarPromptDoAgente(
  agenteId: string,
  body: any,
  ticketTexto?: string,
  temImagens = false,
  etapaLogs: 'logs' | 'completa' = 'completa',
): string {
  switch (agenteId) {
    case 'investigador-logs': {
      const fonte = body?.fonte === 'elastic' ? 'elastic' : 'opensearch';
      // Modo CHAT: a entrada vem como texto livre (body.texto), sem os campos
      // estruturados do formulario. Nesse caso o agente extrai contextId/tenant/erro
      // do proprio texto da conversa. Fora do chat (form), exige os campos.
      const textoChat = (body?.texto as string)?.trim();
      const temId = !!(body?.correlationId as string)?.trim();
      const temEstruturado =
        temId || ['mensagemErro', 'tenant', 'primitiva', 'usuarioLog'].some((k) => !!(body?.[k] as string)?.trim());
      // Com ID de correlacao = busca por ID; senao, tenant + primitiva + mensagem (como no Kibana).
      const modo = body?.modo === 'lucene' || body?.modo === 'id' ? body.modo : temId ? 'id' : 'lucene';
      if (!textoChat && !temEstruturado) {
        if (modo === 'id') {
          textoObrigatorio(body?.correlationId, 'ID de correlacao (contextId/requestId)', 200);
        } else {
          textoObrigatorio(body?.mensagemErro, 'mensagem de erro', 2000);
        }
      }
      if (textoChat) {
        // Texto livre do chat SEMPRE vai junto (antes era descartado quando havia campos).
        body = { ...body, observacoes: [textoChat, body?.observacoes].filter(Boolean).join('\n') };
      }
      const pontos = (body?.pontos as string)?.trim().slice(0, 2000);
      // Fontes a cruzar com o log (checkbox na tela). Default: codigo + doc.
      const fontesLog = {
        codigo: parseBool(body?.consultarCodigo, true),
        documentacao: parseBool(body?.consultarDocumentacao, true),
        kcs: parseBool(body?.consultarKcs, false),
      };
      const promptLogs = montarPromptInvestigadorLogs({
        fonte,
        modo,
        indexPattern: (body?.indexPattern as string)?.trim() || undefined,
        correlationId: (body?.correlationId as string)?.trim() || undefined,
        tenant: (body?.tenant as string)?.trim() || undefined,
        mensagemErro: (body?.mensagemErro as string)?.trim() || undefined,
        periodo: (body?.periodo as string)?.trim().slice(0, 120) || undefined,
        primitiva: (body?.primitiva as string)?.trim().slice(0, 120) || undefined,
        usuarioLog: (body?.usuarioLog as string)?.trim().slice(0, 200) || undefined,
        observacoes: (body?.observacoes as string)?.trim() || undefined,
        fontes: fontesLog,
        etapa: etapaLogs,
      });
      return pontos ? `${promptLogs}\n\n${secaoPontos(pontos).join('\n')}` : promptLogs;
    }
    case 'consulta-codigo':
    case 'consulta-documentacao':
    case 'consulta-kcs':
    case 'codigo-x-documentacao': {
      // Pergunta, ticket anexado ou imagens (ao menos um).
      const pergunta = ((body?.pergunta as string) || '').trim().slice(0, 4000);
      if (!pergunta && !ticketTexto?.trim() && !temImagens) {
        throw new Error('Informe a pergunta/assunto, anexe o ticket ou envie imagens.');
      }
      return montarPromptConsulta(agenteId, {
        pergunta: pergunta || undefined,
        produtoModulo: (body?.produtoModulo as string)?.trim().slice(0, 200) || undefined,
        paginaDoc: (body?.paginaDoc as string)?.trim().slice(0, 500) || undefined,
        ticket: ticketTexto?.slice(0, 8000),
        observacoes: (body?.observacoes as string)?.trim().slice(0, 2000) || undefined,
        pontos: (body?.pontos as string)?.trim().slice(0, 2000) || undefined,
        fontes: {
          codigo: parseBool(body?.consultarCodigo, false),
          documentacao: parseBool(body?.consultarDocumentacao, false),
          kcs: parseBool(body?.consultarKcs, false),
        },
        acaoKcs: body?.acaoKcs === 'verificar_gerar' ? 'verificar_gerar' : 'verificar',
        tipoKcs: body?.tipoKcs === 'duvida' ? 'duvida' : body?.tipoKcs === 'incidente' ? 'incidente' : 'auto',
      });
    }
    default:
      throw new Error(`Agente sem montador de prompt: ${agenteId}.`);
  }
}
