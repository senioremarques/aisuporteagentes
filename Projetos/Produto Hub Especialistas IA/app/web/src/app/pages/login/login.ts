import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);

  email = signal('');
  senha = signal('');
  erro = signal<string | null>(null);
  aviso = signal<string | null>(historyAviso());
  carregando = signal(false);

  /** true quando o backend exigiu troca de senha (redefinida pelo admin). */
  trocando = signal(false);
  novaSenha = signal('');
  confirmaSenha = signal('');

  trocarSenha(): void {
    this.erro.set(null);
    if (this.novaSenha().length < 6) {
      this.erro.set('A nova senha deve ter ao menos 6 caracteres.');
      return;
    }
    if (this.novaSenha() !== this.confirmaSenha()) {
      this.erro.set('A confirmacao nao confere com a nova senha.');
      return;
    }
    this.carregando.set(true);
    this.auth.trocarSenha(this.email().trim(), this.senha(), this.novaSenha()).subscribe({
      next: () => {
        // Senha trocada: entra automaticamente com a nova senha.
        this.senha.set(this.novaSenha());
        this.trocando.set(false);
        this.novaSenha.set('');
        this.confirmaSenha.set('');
        this.entrar();
      },
      error: (e) => {
        this.carregando.set(false);
        this.erro.set(e?.error?.erro || 'Falha ao trocar a senha.');
      },
    });
  }

  entrar(): void {
    this.erro.set(null);
    if (!this.email().trim() || !this.senha()) {
      this.erro.set('Informe email e senha.');
      return;
    }
    this.carregando.set(true);
    this.auth.login(this.email().trim(), this.senha()).subscribe({
      next: () => {
        this.carregando.set(false);
        this.router.navigate(['/']);
      },
      error: (e) => {
        this.carregando.set(false);
        if (e?.error?.trocarSenha) {
          this.trocando.set(true);
          this.aviso.set(e.error.erro);
          return;
        }
        this.erro.set(e?.error?.erro || 'Falha ao entrar.');
      },
    });
  }
}

/** Aviso opcional vindo da navegacao (ex.: apos cadastro). */
function historyAviso(): string | null {
  const st = history.state as { aviso?: string } | null;
  return st?.aviso ?? null;
}
