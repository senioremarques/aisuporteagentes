import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { AuthService } from './core/auth.service';
import { ThemeService } from './core/theme.service';
import { HubApiService } from './core/hub-api.service';
import { Icone } from './shared/icone/icone';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icone],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit, OnDestroy {
  auth = inject(AuthService);
  tema = inject(ThemeService);
  private router = inject(Router);
  private api = inject(HubApiService);

  /**
   * "Ping" para o admin: quantos repos clonados estao ATRAS do GitHub (validacao a cada 3h
   * pela tarefa da conta do Evan). Aparece como selo no link "Console admin".
   */
  alertaRepos = signal(0);
  /** Menu de navegacao aberto (so no celular; no desktop a navegacao fica sempre visivel). */
  menuAberto = signal(false);
  private timer?: ReturnType<typeof setInterval>;

  /** Iniciais para o avatar do usuario ("Evan Marques" -> "EM"). */
  iniciais(nome: string): string {
    const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
    const ini = (partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '');
    return ini.toUpperCase() || '?';
  }

  ngOnInit(): void {
    this.verificarAlertas();
    this.timer = setInterval(() => this.verificarAlertas(), 5 * 60_000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** So consulta com acesso de admin na sessao (sem segredo, nao ha selo). */
  private verificarAlertas(): void {
    const s = sessionStorage.getItem('hub_admin_secret');
    if (!s) {
      this.alertaRepos.set(0);
      return;
    }
    this.api.indiceStatus(s).subscribe({
      // Selo: repos com atualizacao no GitHub + lacunas de codigo pendentes.
      next: (st) => this.alertaRepos.set(Number(st?.alertas?.atualizadosNoGitHub || 0) + Number(st?.alertas?.lacunasCodigo || 0) + Number(st?.alertas?.pedidosAgentes || 0)),
      error: () => this.alertaRepos.set(0),
    });
  }

  sair(): void {
    this.menuAberto.set(false);
    // Sai do Hub E do console admin (o "Sair" da barra do console foi removido).
    sessionStorage.removeItem('hub_admin_secret');
    this.alertaRepos.set(0);
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
