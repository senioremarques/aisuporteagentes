import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-cadastro',
  imports: [FormsModule, RouterLink],
  templateUrl: './cadastro.html',
  styleUrl: './cadastro.scss',
})
export class Cadastro {
  private auth = inject(AuthService);
  private router = inject(Router);

  nome = signal('');
  email = signal('');
  senha = signal('');
  erro = signal<string | null>(null);
  carregando = signal(false);

  criar(): void {
    this.erro.set(null);
    if (!this.nome().trim() || !this.email().trim() || !this.senha()) {
      this.erro.set('Preencha nome, email e senha.');
      return;
    }
    if (this.senha().length < 6) {
      this.erro.set('A senha deve ter ao menos 6 caracteres.');
      return;
    }
    this.carregando.set(true);
    this.auth.cadastrar(this.nome().trim(), this.email().trim(), this.senha()).subscribe({
      next: () => {
        this.carregando.set(false);
        // Volta para o login com aviso de aprovacao pendente.
        this.router.navigate(['/login'], {
          state: { aviso: 'Cadastro criado! Aguarde a aprovacao do administrador para acessar.' },
        });
      },
      error: (e) => {
        this.carregando.set(false);
        this.erro.set(e?.error?.erro || 'Falha ao cadastrar.');
      },
    });
  }
}
