import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HubApiService } from '../../core/hub-api.service';
import { Metricas } from '../../core/models';

interface Fatia {
  rotulo: string;
  valor: number;
  percent: number;
}

@Component({
  selector: 'app-admin',
  imports: [RouterLink],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
export class Admin implements OnInit {
  private api = inject(HubApiService);

  m = signal<Metricas | null>(null);
  carregando = signal(true);
  erro = signal<string | null>(null);

  ngOnInit(): void {
    this.carregar();
  }

  carregar(): void {
    this.carregando.set(true);
    this.erro.set(null);
    this.api.metricas().subscribe({
      next: (dados) => {
        this.m.set(dados);
        this.carregando.set(false);
      },
      error: () => {
        this.erro.set('Nao foi possivel carregar as metricas. O backend esta rodando?');
        this.carregando.set(false);
      },
    });
  }

  classificacoes = computed(() => this.emFatias(this.m()?.porClassificacao));
  necessidadeKcs = computed(() => this.emFatias(this.m()?.porNecessidadeKcs));
  confianca = computed(() => this.emFatias(this.m()?.porConfianca));

  /** Converte um mapa {rotulo:contagem} em fatias ordenadas com percentual. */
  private emFatias(mapa?: Record<string, number>): Fatia[] {
    if (!mapa) return [];
    const total = Object.values(mapa).reduce((a, b) => a + b, 0) || 1;
    return Object.entries(mapa)
      .map(([rotulo, valor]) => ({ rotulo, valor, percent: Math.round((valor / total) * 100) }))
      .sort((a, b) => b.valor - a.valor);
  }
}
