import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { HubApiService } from '../../core/hub-api.service';
import { ImagemTarefa, RascunhoTarefa, TipoTarefa } from '../../core/models';
import { copiarHtml } from '../../core/markdown';
import { textoAlertaObrigatorios } from '../../core/obrigatorios';
import { AnexosCaso, separarAnexos } from '../../shared/anexos-caso/anexos-caso';
import { tarefaHtml, tarefaTexto } from './template-tarefa';

type Estado = 'form' | 'processando' | 'rascunho';

/** As 3 opcoes da tela. "Incidente / Erro" vira `incidente` ou `erro` conforme o toggle. */
type IdOpcao = 'incidente-erro' | 'servico' | 'documentacao';

interface OpcaoTipo {
  id: IdOpcao;
  nome: string;
  descricao: string;
  obrigatorios: string[];
}

const OBRIGATORIOS_INCIDENTE = [
  'Ticket do Zendesk (PDF)',
  'Relato / contexto',
  'Ambiente',
  'Tenant',
  'Cliente',
  'Módulo',
  'Artefato, rotina ou local',
  'Impacto no negócio',
  'Contorno temporário',
  'Simulação interna realizada (Sim/Não)',
  'Se Sim: descrição e tenant ou ambiente interno; se Não: motivo',
];

const OBRIGATORIOS_SERVICO = [
  'Tenant ou cliente',
  'Origem do problema (o que causou a necessidade)',
  'Descrição do serviço solicitado',
  'Impacto ao cliente (operacional, legal, financeiro, negócio)',
];

/** Mesmas regras de app/api/src/domain/tarefa.ts (o backend e quem valida). */
const TIPOS: OpcaoTipo[] = [
  {
    id: 'incidente-erro',
    nome: 'Incidente / Erro',
    descricao: 'Problema no cliente, reproduzido ou não internamente.',
    obrigatorios: OBRIGATORIOS_INCIDENTE,
  },
  {
    id: 'servico',
    nome: 'Serviço',
    descricao: 'Solicitação de serviço (exceção). Justifique a necessidade.',
    obrigatorios: OBRIGATORIOS_SERVICO,
  },
  {
    id: 'documentacao',
    nome: 'Documentação',
    descricao: 'Erro ou melhoria na documentação oficial.',
    obrigatorios: ['Artefatos', 'Descrição do problema da documentação'],
  },
];

/**
 * Criador de Tarefas: o analista escolhe o tipo, envia o ticket do Zendesk, prints, o .har
 * do F12 e o que souber; o agente monta o rascunho no template do Azure em UMA chamada.
 * Revisao 10/11/2026 (reuniao com o Rodrigo): sem rodadas de perguntas; "Revisar e copiar"
 * sempre liberado (so avisa o que falta); prints dentro do texto copiado.
 * Revisao 12/11/2026: template novo da manutencao; 3 opcoes (Incidente/Erro, Servico,
 * Documentacao) e toggle Incidente x Erro, que vira o campo "Tipo" da tarefa.
 */
@Component({
  selector: 'app-tarefa',
  imports: [FormsModule, RouterLink, AnexosCaso],
  templateUrl: './tarefa.html',
  styleUrl: './tarefa.scss',
})
export class Tarefa {
  private api = inject(HubApiService);
  private sanitizer = inject(DomSanitizer);
  /** Posicao na fila de analises (mostrada no "processando"). */
  readonly fila = this.api.fila;

  readonly tipos = TIPOS;
  readonly scoreMinimo = 85;

  estado = signal<Estado>('form');
  erro = signal<string | null>(null);

  // ---- Formulario ----
  opcao = signal<IdOpcao | null>(null);
  /** Toggle Incidente x Erro (so na opcao "Incidente / Erro"). */
  subtipo = signal<'incidente' | 'erro'>('incidente');
  ticket = signal<File | null>(null);
  har = signal<File | null>(null);
  relato = signal('');
  ambiente = signal('');
  tenant = signal('');
  /** Cliente como no Zendesk: "NOME /codigo/" (um campo so, pedido do Evan 10/11). */
  clienteNome = signal('');
  contexto = signal('');
  impacto = signal('');
  contorno = signal('');
  paginaDocumentacao = signal('');
  simulacao = signal('');
  tenantInterno = signal('');
  /** Texto do ambiente quando a opcao "Outro" esta selecionada. */
  ambienteOutro = signal('');
  /**
   * Demais campos do template (texto), por chave com o mesmo nome enviado ao backend:
   * analistaResponsavel, resumo, artefato, chamadas, severidade, justificativaSeveridade, passos,
   * motivoSemPassos, resultadoEsperado, resultadoObtido, navegador, frequencia, desdeQuando,
   * tentativas, dataHora, evidenciaNaoObtida, integracao, comportamentoIntegracao,
   * simulacaoRealizada ('sim' | 'nao'), ambienteInterno, motivoNaoSimulou, origemProblema,
   * servicoSolicitado, impactoOperacional/Legal/Financeiro/Negocio, novaDocumentacao, solucao, origem.
   */
  extras = signal<Record<string, string>>({});
  /** Anexos adicionais (.har, planilha, Word, PDF, imagens avulsas ou coladas). */
  anexos = signal<File[]>([]);

  // ---- Rascunho ----
  tarefaId = signal<string | null>(null);
  rascunho = signal<RascunhoTarefa | null>(null);
  imagensCitadas = signal<ImagemTarefa[]>([]);
  copiado = signal<'tarefa' | 'tarefa-incompleta' | 'falha' | null>(null);
  verScore = signal(false);

  opcaoTipo = computed(() => TIPOS.find((t) => t.id === this.opcao()) ?? null);
  /** Tipo efetivo enviado ao backend (incidente | erro | servico | documentacao). */
  tipo = computed<TipoTarefa | null>(() => {
    const o = this.opcao();
    if (!o) return null;
    return o === 'incidente-erro' ? this.subtipo() : o;
  });
  /** So Incidente e Erro tem simulacao interna, contorno e ambiente do cliente. */
  temSimulacao = computed(() => this.tipo() === 'incidente' || this.tipo() === 'erro');
  ehServico = computed(() => this.tipo() === 'servico');
  ehDocumentacao = computed(() => this.tipo() === 'documentacao');
  tituloPagina = computed(() => {
    const o = this.opcaoTipo();
    return o ? `Criador de tarefas - ${o.nome}` : 'Criador de tarefas';
  });
  /**
   * Incidente/Erro: o botao fica clicavel e a validacao dos obrigatorios acontece em gerar()
   * (com alerta). Servico e Documentacao mantem a regra antiga.
   */
  podeGerar = computed(
    () =>
      !!this.tipo() &&
      (this.temSimulacao() || this.ehServico() || this.ehDocumentacao() ||
        !!this.ticket() || !!this.relato().trim() || this.anexos().length > 0 || !!this.har()),
  );

  /** True depois do 1o clique em "Gerar" com obrigatorio faltando. */
  tentouEnviar = signal(false);

  /**
   * Campos obrigatorios do tipo escolhido (espelha faltandoEntrada* de app/api/src/domain/tarefa.ts;
   * o backend e quem valida). Incidente/Erro: todos, exceto o .har. Servico e Documentacao: os
   * marcados no template. Cada item: [chave, rotulo, preenchido].
   */
  private checks = computed<[string, string, boolean][]>(() => {
    const tem = (k: string) => !!this.v(k).trim();
    if (this.temSimulacao()) {
      const real = this.v('simulacaoRealizada');
      const l: [string, string, boolean][] = [
        ['ticket', 'Ticket do Zendesk (PDF)', !!this.ticket()],
        ['relato', 'Relato / contexto', !!this.relato().trim()],
        ['ambiente', 'Ambiente', !!this.ambienteEnviado()],
        ['tenant', 'Tenant', !!this.tenant().trim()],
        ['clienteNome', 'Cliente', !!this.clienteNome().trim()],
        ['contexto', 'Módulo', !!this.contexto().trim()],
        ['artefato', 'Artefato, rotina ou local', tem('artefato')],
        ['impacto', 'Impacto no negócio', !!this.impacto().trim()],
        ['contorno', 'Contorno temporário', !!this.contorno().trim()],
        ['simulacaoRealizada', 'Foi realizada simulação interna?', real === 'sim' || real === 'nao'],
      ];
      if (real === 'sim') {
        l.push(['simulacao', 'Simulação interna', !!this.simulacao().trim()]);
        l.push(['tenantInterno', 'Tenant ou ambiente interno da simulação', !!(this.tenantInterno().trim() || tem('ambienteInterno'))]);
      } else if (real === 'nao') {
        l.push(['motivoNaoSimulou', 'Motivo de não ter simulado', tem('motivoNaoSimulou')]);
      }
      return l;
    }
    if (this.ehServico()) {
      return [
        ['tenantOuCliente', 'Tenant ou cliente', !!(this.tenant().trim() || this.clienteNome().trim())],
        ['origemProblema', 'Origem do problema', tem('origemProblema')],
        ['servicoSolicitado', 'Descrição do serviço solicitado', tem('servicoSolicitado')],
        [
          'impacto',
          'Impacto ao cliente (ao menos uma categoria)',
          ['impactoOperacional', 'impactoLegal', 'impactoFinanceiro', 'impactoNegocio'].some(tem),
        ],
      ];
    }
    if (this.ehDocumentacao()) {
      return [
        ['artefato', 'Artefatos', tem('artefato')],
        ['resultadoObtido', 'Descrição do problema da documentação', tem('resultadoObtido')],
      ];
    }
    return [];
  });

  faltando = computed<{ chave: string; rotulo: string }[]>(() =>
    this.checks().filter((c) => !c[2]).map((c) => ({ chave: c[0], rotulo: c[1] })),
  );

  /** Valor de um campo de `extras` (vazio se ainda nao preenchido). */
  v(chave: string): string {
    return this.extras()[chave] ?? '';
  }

  set(chave: string, valor: string): void {
    this.extras.update((e) => ({ ...e, [chave]: valor }));
  }

  /** Ambiente que vai ao backend: Producao, Homologacao ou o texto de "Outro" (vazio se sem texto). */
  ambienteEnviado = computed(() => (this.ambiente() === 'Outro' ? this.ambienteOutro().trim() : this.ambiente()));

  /** Aviso de topo; some sozinho quando o analista completa os campos. */
  alertaObrigatorios = computed<string | null>(() =>
    this.tentouEnviar() && this.faltando().length
      ? textoAlertaObrigatorios(this.faltando().map((f) => f.rotulo))
      : null,
  );

  /** True quando o campo deve mostrar "Campo obrigatório." */
  falta(chave: string): boolean {
    return this.tentouEnviar() && this.faltando().some((f) => f.chave === chave);
  }

  previewHtml = computed<SafeHtml>(() => {
    const r = this.rascunho();
    // Conteudo ja escapado em template-tarefa.ts; so as tags geradas la sao HTML
    // (imagens so como data:image/png|jpeg;base64, validado no template).
    return r ? this.sanitizer.bypassSecurityTrustHtml(tarefaHtml(r, this.imagensCitadas())) : '';
  });

  escolherTipo(o: IdOpcao): void {
    this.opcao.set(o);
  }

  escolherSubtipo(s: 'incidente' | 'erro'): void {
    this.subtipo.set(s);
  }

  onTicket(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.ticket.set(input.files && input.files.length ? input.files[0] : null);
  }

  onHar(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.har.set(input.files && input.files.length ? input.files[0] : null);
  }

  /** Gera o rascunho (uma chamada; para complementar, ajuste os campos e gere de novo). */
  gerar(): void {
    if (!this.podeGerar()) return;
    if (this.faltando().length) {
      this.tentouEnviar.set(true);
      this.erro.set(null);
      setTimeout(() => document.getElementById('alerta-obrig')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    this.tentouEnviar.set(false);
    this.erro.set(null);
    this.copiado.set(null);
    const anterior = this.estado();
    this.estado.set('processando');
    const campos = {
      tipo: this.tipo()!,
      tarefaId: this.tarefaId() ?? undefined,
      relato: this.relato().trim(),
      ambiente: this.ehServico() ? '' : this.ambienteEnviado(),
      tenant: this.tenant().trim(),
      clienteNome: this.clienteNome().trim(),
      contexto: this.contexto().trim(),
      impacto: this.ehServico() ? '' : this.impacto().trim(),
      contorno: this.temSimulacao() ? this.contorno().trim() : '',
      paginaDocumentacao: this.tipo() === 'documentacao' ? this.paginaDocumentacao().trim() : '',
      simulacao: this.temSimulacao() ? this.simulacao().trim() : '',
      tenantInterno: this.temSimulacao() ? this.tenantInterno().trim() : '',
      ...this.extrasDoTipo(),
    } as Record<string, string | boolean | object | undefined>;

    // Imagens vao em 'imagens'; um .har escolhido nos anexos vale se o campo dedicado estiver vazio.
    const sep = separarAnexos(this.anexos(), true);
    // Com o campo dedicado preenchido, o .har dos anexos segue em 'anexos' (o backend junta os dois).
    const har = this.har() ?? sep.har;
    const outros = this.har() && sep.har ? [...sep.outros, sep.har] : sep.outros;
    this.api.gerarTarefa(campos, this.ticket(), sep.imagens, har, outros).subscribe({
      next: (resp) => {
        this.tarefaId.set(resp.tarefaId);
        this.rascunho.set(resp.rascunho);
        this.imagensCitadas.set(resp.imagens);
        this.estado.set('rascunho');
      },
      error: (err) => {
        this.erro.set(err?.error?.erro || 'Falha ao gerar a tarefa.');
        this.estado.set(anterior === 'rascunho' ? 'rascunho' : 'form');
      },
    });
  }

  /** Copia texto + prints (sempre liberado; com pendencias, avisa o que falta). */
  async copiarTarefa(): Promise<void> {
    const r = this.rascunho();
    if (!r) return;
    const ok = await copiarHtml(tarefaHtml(r, this.imagensCitadas()), tarefaTexto(r, this.imagensCitadas()));
    this.marcarCopiado(!ok ? 'falha' : r.pendencias.length ? 'tarefa-incompleta' : 'tarefa');
  }

  /** Volta ao formulario mantendo o que foi preenchido (para completar e gerar de novo). */
  ajustarCampos(): void {
    this.estado.set('form');
    this.erro.set(null);
  }

  novaTarefa(): void {
    this.tentouEnviar.set(false);
    this.estado.set('form');
    this.erro.set(null);
    this.tarefaId.set(null);
    this.rascunho.set(null);
    this.imagensCitadas.set([]);
    this.copiado.set(null);
    this.ticket.set(null);
    this.har.set(null);
    this.relato.set('');
    this.ambiente.set('');
    this.tenant.set('');
    this.clienteNome.set('');
    this.contexto.set('');
    this.impacto.set('');
    this.contorno.set('');
    this.paginaDocumentacao.set('');
    this.simulacao.set('');
    this.tenantInterno.set('');
    this.ambienteOutro.set('');
    this.extras.set({});
    this.anexos.set([]);
  }

  /** Campos de `extras` que pertencem ao tipo escolhido (o backend tambem zera o que sobra). */
  private extrasDoTipo(): Record<string, string> {
    const por: Record<string, string[]> = {
      incidente: [
        'analistaResponsavel', 'resumo', 'artefato', 'chamadas', 'severidade', 'justificativaSeveridade',
        'passos', 'motivoSemPassos', 'resultadoEsperado', 'resultadoObtido', 'navegador', 'frequencia',
        'desdeQuando', 'tentativas', 'dataHora', 'evidenciaNaoObtida', 'integracao',
        'comportamentoIntegracao', 'simulacaoRealizada', 'ambienteInterno', 'motivoNaoSimulou',
      ],
      servico: ['origemProblema', 'servicoSolicitado', 'impactoOperacional', 'impactoLegal', 'impactoFinanceiro', 'impactoNegocio'],
      documentacao: ['artefato', 'resultadoObtido', 'novaDocumentacao', 'solucao', 'origem'],
    };
    const t = this.tipo();
    const chaves = por[t === 'erro' ? 'incidente' : (t ?? '')] ?? [];
    const out: Record<string, string> = {};
    for (const k of chaves) out[k] = this.v(k).trim();
    return out;
  }

  /** Quantas pendencias sao obrigatorias (as demais so aparecem em "O que falta"). */
  pendenciasObrigatorias(r: RascunhoTarefa): number {
    return r.pendencias.filter((p) => p.obrigatoria).length;
  }

  classeScore(score: number): string {
    return score >= this.scoreMinimo ? 'ok' : score >= 60 ? 'medio' : 'baixo';
  }

  private marcarCopiado(chave: 'tarefa' | 'tarefa-incompleta' | 'falha'): void {
    this.copiado.set(chave);
    setTimeout(() => this.copiado.set(null), chave === 'falha' ? 6000 : 3500);
  }
}
