import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  AgentAdapter,
  CuradoriaRequest,
  StatusResultado,
} from './agent-adapter.js';
import type { Parecer } from '../domain/parecer.js';
import { sanitizarCaseId } from '../services/seguranca.js';

/**
 * FilaAdapter — PONTE ENTRE A WEB E O AGENTE DO KIRO (modo local/semi-automatico).
 *
 * ============================ COMO FUNCIONA ============================
 * Este adaptador NAO analisa nada sozinho. Ele apenas faz a ponte de arquivos
 * entre a interface web e o agente Sara curadoria que roda no Kiro nesta maquina.
 *
 * Fluxo:
 *   1. A web envia os tickets -> o backend extrai o texto -> este adaptador
 *      grava um "pedido" em  fila/pendentes/<caseId>.json  e responde 'pendente'.
 *   2. O AGENTE (no Kiro) le o pedido, faz a analise REAL (documentacao + codigo
 *      conforme as opcoes marcadas) e grava o parecer em
 *      fila/prontos/<caseId>.json  no formato do contrato Parecer.
 *   3. A web consulta consultarStatus(caseId) periodicamente; quando o arquivo
 *      em fila/prontos existir, devolve o parecer e a tela exibe.
 *
 * Isto e semi-automatico e depende do Kiro aberto nesta maquina. E o mesmo teto
 * do modelo "agente na IDE". O modo 100% automatico/multiusuario exige um LLM
 * ou runtime externo (ver AGENT_ADAPTER=llm em llm-adapter.ts).
 * ======================================================================
 */
export class FilaAdapter implements AgentAdapter {
  readonly nome = 'fila' as const;
  readonly assincrono = true;

  private readonly dirPendentes: string;
  private readonly dirProntos: string;
  private readonly dirErros: string;

  constructor(private readonly baseDir: string) {
    this.dirPendentes = join(baseDir, 'pendentes');
    this.dirProntos = join(baseDir, 'prontos');
    this.dirErros = join(baseDir, 'erros');
  }

  /** Enfileira o pedido e devolve 'pendente' (nao bloqueia esperando o agente). */
  async executarCuradoria(req: CuradoriaRequest): Promise<StatusResultado> {
    const caseId = sanitizarCaseId(req.caseId);
    await this.garantirPastas();

    const pedido = {
      caseId,
      recebidoEm: new Date().toISOString(),
      // Instrucoes para o agente que vai processar este pedido.
      instrucoes:
        'Voce e o agente Sara curadoria. Analise os tickets abaixo conforme as ' +
        'regras do agente. Consulte documentacao e codigo SOMENTE se a opcao ' +
        'correspondente estiver true. Grave o parecer no formato do contrato ' +
        'Parecer em fila/prontos/<caseId>.json (as secoes analiseDocumentacao, ' +
        'analiseCodigo, deParaCodigoDocumentacao e propostaKcs so devem existir se a opcao correspondente ' +
        'foi marcada).',
      ticketOriginal: req.ticketOriginal,
      ticketCuradoria: req.ticketCuradoria,
      anexos: req.anexos ?? [],
      anexosTexto: req.anexosTexto ?? '',
      // Indice das imagens com o texto lido por OCR (a fila nao envia os arquivos).
      imagens: req.imagens ?? '',
      observacoes: req.observacoes ?? '',
      config: req.config,
    };

    await writeFile(
      join(this.dirPendentes, `${caseId}.json`),
      JSON.stringify(pedido, null, 2),
      'utf-8',
    );

    return { status: 'pendente' };
  }

  /** Consulta a situacao: pronto (parecer), erro, ou ainda pendente. */
  async consultarStatus(caseIdBruto: string): Promise<StatusResultado> {
    const caseId = sanitizarCaseId(caseIdBruto);
    // 1) Ja tem parecer pronto?
    try {
      const conteudo = await readFile(join(this.dirProntos, `${caseId}.json`), 'utf-8');
      const parecer = JSON.parse(conteudo) as Parecer;
      // Garante a marcacao de origem.
      parecer.origem = {
        adaptador: 'fila',
        observacao:
          'Parecer produzido pelo agente Sara curadoria no Kiro (analise local).',
      };
      return { status: 'pronto', parecer };
    } catch {
      // segue para checar erro/pendencia
    }

    // 2) O agente registrou erro?
    try {
      const erro = await readFile(join(this.dirErros, `${caseId}.json`), 'utf-8');
      return { status: 'erro', erro };
    } catch {
      // segue
    }

    // 3) Ainda pendente/processando.
    return { status: 'pendente' };
  }

  private async garantirPastas(): Promise<void> {
    await mkdir(this.dirPendentes, { recursive: true });
    await mkdir(this.dirProntos, { recursive: true });
    await mkdir(this.dirErros, { recursive: true });
  }
}
