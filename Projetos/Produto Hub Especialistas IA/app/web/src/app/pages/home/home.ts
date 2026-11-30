import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HubApiService } from '../../core/hub-api.service';
import { AgenteCatalogo } from '../../core/models';
import { NomeIcone } from '../../shared/icone/icone';
import { SpecialistCard } from '../../shared/specialist-card/specialist-card';

/** Apresentacao do card na home (so visual; regras e rotas continuam em abrir()). */
interface ApresentacaoCard {
  icone: NomeIcone;
  descricao: string;
  cta: string;
}

/**
 * Textos curtos e icones da HOME (redesign 10/11/2026). A descricao longa do catalogo
 * (backend) continua valendo nas outras telas; aqui so muda a apresentacao do card.
 * Agente fora desta lista usa nome/descricao da API e o icone generico.
 */
const APRESENTACAO: Record<string, ApresentacaoCard> = {
  'consulta-rotina-produto': {
    icone: 'livro',
    descricao: 'Entenda telas, regras e rotinas com apoio do código-fonte, da documentação oficial e da base de conhecimento.',
    cta: 'Consultar rotina',
  },
  'curadoria-sara': {
    icone: 'escudo-check',
    descricao: 'Valide respostas da Sara com o ticket, o código e a documentação para produzir um parecer estruturado.',
    cta: 'Validar resposta',
  },
  'investigador-logs': {
    icone: 'terminal-lupa',
    descricao: 'Investigue erros por correlação, tenant e mensagem, cruzando logs com código e documentação.',
    cta: 'Investigar logs',
  },
  'criador-tarefas': {
    icone: 'prancheta-check',
    descricao: 'Transforme tickets do Zendesk em tarefas para o Azure, seguindo o modelo e os critérios de qualidade do time.',
    cta: 'Criar tarefa',
  },
};

@Component({
  selector: 'app-home',
  imports: [SpecialistCard],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home implements OnInit {
  private api = inject(HubApiService);
  private router = inject(Router);

  agentes = signal<AgenteCatalogo[]>([]);
  carregando = signal(true);
  erro = signal<string | null>(null);

  ngOnInit(): void {
    this.api.listarAgentes().subscribe({
      next: (lista) => {
        // Esconde os agentes marcados como ocultoNaHome (os 4 de consulta antigos,
        // agora acessados pelo card unificado "Consulta de Rotina de Produto").
        // Ordem dos cards definida pelo Evan (11/11); agente fora da lista vai para o fim.
        const ordem = ['consulta-rotina-produto', 'investigador-logs', 'criador-tarefas', 'curadoria-sara'];
        const pos = (id: string) => (ordem.indexOf(id) < 0 ? ordem.length : ordem.indexOf(id));
        this.agentes.set(lista.filter((a) => !a.ocultoNaHome).sort((a, b) => pos(a.id) - pos(b.id)));
        this.carregando.set(false);
      },
      error: () => {
        this.erro.set(
          'Nao foi possivel carregar os agentes. Verifique se o backend esta rodando em http://localhost:3333.',
        );
        this.carregando.set(false);
      },
    });
  }

  icone(a: AgenteCatalogo): NomeIcone {
    return APRESENTACAO[a.id]?.icone ?? 'especialista';
  }

  descricao(a: AgenteCatalogo): string {
    return APRESENTACAO[a.id]?.descricao ?? a.descricao;
  }

  cta(a: AgenteCatalogo): string {
    return APRESENTACAO[a.id]?.cta ?? 'Abrir análise';
  }

  abrir(agente: AgenteCatalogo): void {
    if (!agente.disponivel) {
      this.router.navigate(['/em-breve', agente.id]);
      return;
    }
    // Curadoria tem tela propria (fluxo estruturado). Criador de Tarefas idem.
    if (agente.id === 'curadoria-sara') {
      this.router.navigate(['/curadoria']);
      return;
    }
    if (agente.tipo === 'tarefa') {
      this.router.navigate(['/tarefa']);
      return;
    }
    // Agentes de texto (consulta de rotina de produto, investigador de logs) usam o
    // chat com contexto continuo (Leva 2).
    this.router.navigate(['/chat', agente.id]);
  }
}
