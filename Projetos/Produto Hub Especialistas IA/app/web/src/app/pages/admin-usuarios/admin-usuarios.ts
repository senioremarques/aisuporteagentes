import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HubApiService } from '../../core/hub-api.service';
import { AuthService } from '../../core/auth.service';
import { PerfilResposta, UsuarioAdmin, VisaoAdmin } from '../../core/models';
import { Monitor } from '../monitor/monitor';
import { Indice } from '../indice/indice';

const CHAVE_ADMIN = 'hub_admin_secret';
type Aba = 'resumo' | 'usuarios' | 'uso' | 'monitor' | 'indice';

/**
 * Console de administracao — pagina PUBLICA (nao exige login de usuario).
 * O acesso e controlado pelo ADMIN_SECRET do backend.
 * Concentra: resumo, gestao de usuarios (aprovar/bloquear) e uso/consumo.
 */
@Component({
  selector: 'app-admin-usuarios',
  imports: [FormsModule, RouterLink, DatePipe, Monitor, Indice],
  templateUrl: './admin-usuarios.html',
  styleUrl: './admin-usuarios.scss',
})
export class AdminUsuarios implements OnInit {
  private api = inject(HubApiService);
  private auth = inject(AuthService);

  segredoAdmin = signal<string>(sessionStorage.getItem(CHAVE_ADMIN) || '');
  logado = signal<boolean>(false);
  erro = signal<string | null>(null);
  msg = signal<string | null>(null);

  aba = signal<Aba>('resumo');
  /** Caso a abrir no Monitor (link "Ver no Monitor" da aba Indice). */
  casoParaMonitor = signal<string | null>(null);

  verNoMonitor(caso: string): void {
    this.casoParaMonitor.set(caso);
    this.aba.set('monitor');
  }
  visao = signal<VisaoAdmin | null>(null);

  ngOnInit(): void {
    if (this.segredoAdmin()) this.entrar();
  }

  entrar(): void {
    const s = this.segredoAdmin().trim();
    this.erro.set(null);
    this.msg.set(null);
    if (!s) {
      this.erro.set('Informe o segredo de administrador.');
      return;
    }
    this.carregarVisao(s, true);
  }

  private carregarVisao(segredo: string, primeiraVez = false): void {
    this.api.visaoAdmin(segredo).subscribe({
      next: (v) => {
        this.logado.set(true);
        this.visao.set(v);
        if (primeiraVez) {
          sessionStorage.setItem(CHAVE_ADMIN, segredo);
          // Cria a sessao de admin (acesso full) para navegar no Painel/Curadoria.
          this.api.adminLogin(segredo).subscribe({
            next: (r) => this.auth.definirSessaoAdmin(r.token),
            error: () => {}, // se falhar, o console de admin ainda funciona
          });
        }
      },
      error: (e) => {
        this.logado.set(false);
        this.erro.set(
          e?.status === 401 ? 'Segredo de administrador invalido.' : 'Falha ao acessar. O backend esta rodando?',
        );
      },
    });
  }

  recarregar(): void {
    this.carregarVisao(this.segredoAdmin());
  }

  // ---- Conferencia com a conta Kiro (aba Uso e consumo) ----
  contaMes = signal<string>(new Date().toISOString().slice(0, 7));
  contaConsumido = signal<string>('');
  contaLimite = signal<string>('');

  lancarConta(): void {
    const consumido = Number(this.contaConsumido().replace(',', '.'));
    const limite = this.contaLimite().trim() ? Number(this.contaLimite().replace(',', '.')) : undefined;
    if (!/^\d{4}-\d{2}$/.test(this.contaMes()) || !Number.isFinite(consumido) || consumido < 0) {
      this.erro.set('Informe o mês e o total consumido (ex.: 941.53).');
      return;
    }
    this.erro.set(null);
    this.api.salvarContaKiro(this.segredoAdmin(), { mes: this.contaMes(), consumidoConta: consumido, limiteConta: limite }).subscribe({
      next: () => {
        this.msg.set('Total da conta Kiro lançado. A conferência foi atualizada.');
        this.recarregar();
      },
      error: (e) => this.erro.set(e?.error?.erro || 'Não consegui lançar o total da conta.'),
    });
  }

  /** CSV com uma linha por analise (separador ";" e BOM para abrir certo no Excel pt-BR). */
  exportarCsv(): void {
    const v = this.visao();
    if (!v?.detalhe?.length) return;
    const esc = (x: unknown) => {
      const s = x === null || x === undefined ? '' : String(x);
      return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const num = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
    const linhas = [
      ['caso', 'data', 'usuario', 'agente', 'desfecho', 'execucoes', 'creditos', 'sem_medicao', 'tempo_segundos', 'custo_usd_ref'].join(';'),
      ...v.detalhe.map((d) =>
        [
          esc(d.caso),
          esc(d.data),
          esc(d.usuario),
          esc(d.agente),
          esc(d.desfecho),
          d.execucoes,
          num(d.creditos),
          d.semMedicao,
          num(d.tempoSegundos),
          num(d.creditos !== null ? Number((d.creditos * (v.uso.precoCreditoUsd ?? 0.04)).toFixed(2)) : null),
        ].join(';'),
      ),
    ];
    const blob = new Blob(['\uFEFF' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `consumo-hub-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---- Redefinir senha ----
  /** Usuario cujo painel de redefinicao esta aberto. */
  redefinindo = signal<UsuarioAdmin | null>(null);
  novaSenhaAdmin = signal('');
  /** Senha temporaria gerada (exibida uma unica vez). */
  senhaTemporaria = signal<{ nome: string; email: string; senha: string } | null>(null);

  abrirRedefinir(u: UsuarioAdmin): void {
    this.erro.set(null);
    this.msg.set(null);
    this.senhaTemporaria.set(null);
    this.novaSenhaAdmin.set('');
    this.redefinindo.set(u);
  }

  cancelarRedefinir(): void {
    this.redefinindo.set(null);
    this.novaSenhaAdmin.set('');
  }

  /** Redefine a senha: usa a digitada ou, se vazia, gera uma temporaria. */
  confirmarRedefinir(): void {
    const u = this.redefinindo();
    if (!u) return;
    const digitada = this.novaSenhaAdmin();
    if (digitada && digitada.length < 6) {
      this.erro.set('A senha deve ter ao menos 6 caracteres.');
      return;
    }
    this.erro.set(null);
    this.api.redefinirSenhaUsuario(this.segredoAdmin(), u.id, digitada || undefined).subscribe({
      next: (r) => {
        this.redefinindo.set(null);
        this.novaSenhaAdmin.set('');
        if (r.senhaTemporaria) {
          this.senhaTemporaria.set({ nome: u.nome, email: u.email, senha: r.senhaTemporaria });
          this.msg.set(null);
        } else {
          this.msg.set(`Senha de ${u.nome} redefinida. Ela deverá trocá-la no próximo login.`);
        }
      },
      error: (e) => this.erro.set(e?.error?.erro || 'Falha ao redefinir a senha.'),
    });
  }

  copiarSenhaTemporaria(): void {
    const t = this.senhaTemporaria();
    if (t) navigator.clipboard?.writeText(t.senha).then(() => this.msg.set('Senha copiada.'), () => {});
  }

  fecharSenhaTemporaria(): void {
    this.senhaTemporaria.set(null);
  }

  aprovar(u: UsuarioAdmin): void {
    this.api.aprovarUsuario(this.segredoAdmin(), u.id).subscribe({
      next: () => {
        this.msg.set(`${u.nome} aprovado.`);
        this.recarregar();
      },
      error: () => this.erro.set('Falha ao aprovar.'),
    });
  }

  bloquear(u: UsuarioAdmin): void {
    this.api.bloquearUsuario(this.segredoAdmin(), u.id).subscribe({
      next: () => {
        this.msg.set(`${u.nome} bloqueado.`);
        this.recarregar();
      },
      error: () => this.erro.set('Falha ao bloquear.'),
    });
  }

  // ---- Perfil de resposta (salva na hora) ----
  /** Troca o perfil do usuario; em erro volta o valor anterior no select. */
  alterarPerfil(u: UsuarioAdmin, valor: string): void {
    const perfil: PerfilResposta = valor === 'explicativa' ? 'explicativa' : 'completa';
    const anterior = u.perfilResposta ?? 'completa';
    if (perfil === anterior) return;
    this.erro.set(null);
    this.api.definirPerfilResposta(this.segredoAdmin(), u.id, perfil).subscribe({
      next: () => {
        this.msg.set(`Perfil de ${u.nome}: ${perfil === 'explicativa' ? 'Explicativa (sem código)' : 'Completa (com código)'}. Vale a partir da próxima análise.`);
        this.recarregar();
      },
      error: (e) => {
        this.erro.set(e?.error?.erro || 'Não consegui alterar o perfil.');
        this.recarregar(); // devolve o select ao valor salvo
      },
    });
  }

  // ---- Excluir usuario ----
  excluindo = signal<UsuarioAdmin | null>(null);
  nomeConfirmacao = signal('');

  abrirExcluir(u: UsuarioAdmin): void {
    this.erro.set(null);
    this.msg.set(null);
    this.nomeConfirmacao.set('');
    this.excluindo.set(u);
  }

  cancelarExcluir(): void {
    this.excluindo.set(null);
    this.nomeConfirmacao.set('');
  }

  /** Mesma regra do servidor: sem acento, sem maiuscula, espacos nas pontas ignorados. */
  private normalizar(s: string): string {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  nomeConfere(): boolean {
    const u = this.excluindo();
    return !!u && this.normalizar(this.nomeConfirmacao()) === this.normalizar(u.nome);
  }

  confirmarExcluir(): void {
    const u = this.excluindo();
    if (!u || !this.nomeConfere()) return;
    this.erro.set(null);
    this.api.excluirUsuario(this.segredoAdmin(), u.id, this.nomeConfirmacao()).subscribe({
      next: () => {
        this.excluindo.set(null);
        this.nomeConfirmacao.set('');
        this.msg.set(`${u.nome} excluído. O histórico de análises e consumo foi mantido.`);
        this.recarregar();
      },
      error: (e) => this.erro.set(e?.error?.erro || 'Falha ao excluir o usuário.'),
    });
  }

  sair(): void {
    sessionStorage.removeItem(CHAVE_ADMIN);
    this.segredoAdmin.set('');
    this.logado.set(false);
    this.visao.set(null);
    this.auth.logout(); // encerra tambem a sessao de acesso full
  }

  /** Converte segundos em "Xm Ys" ou "Ys". */
  fmtTempo(seg: number): string {
    if (!seg) return '0s';
    const m = Math.floor(seg / 60);
    const s = Math.round(seg % 60);
    return m ? `${m}m ${s}s` : `${s}s`;
  }
}
