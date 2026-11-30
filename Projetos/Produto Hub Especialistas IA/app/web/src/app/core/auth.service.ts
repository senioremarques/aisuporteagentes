import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

export interface UsuarioLogado {
  id: string;
  nome: string;
  email: string;
  status: 'pendente' | 'aprovado' | 'bloqueado';
}

const CHAVE_TOKEN = 'hub_token';
const CHAVE_USER = 'hub_user';

/**
 * Autenticacao por login (email + senha).
 * Guarda o token de sessao e os dados do usuario no localStorage.
 * Quando o backend esta com AUTH_ENABLED=false, o app funciona sem login.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  authEnabled = signal<boolean>(false);
  usuario = signal<UsuarioLogado | null>(lerUsuario());

  /** Descobre se o backend exige autenticacao. */
  carregarConfig(): Observable<{ authEnabled: boolean }> {
    return this.http
      .get<{ authEnabled: boolean }>(`${this.base}/auth/config`)
      .pipe(tap((c) => this.authEnabled.set(c.authEnabled)));
  }

  cadastrar(nome: string, email: string, senha: string): Observable<{ id: string; mensagem: string }> {
    return this.http.post<{ id: string; mensagem: string }>(`${this.base}/auth/cadastro`, {
      nome,
      email,
      senha,
    });
  }

  login(email: string, senha: string): Observable<{ token: string; usuario: UsuarioLogado }> {
    return this.http
      .post<{ token: string; usuario: UsuarioLogado }>(`${this.base}/auth/login`, { email, senha })
      .pipe(
        tap((r) => {
          localStorage.setItem(CHAVE_TOKEN, r.token);
          localStorage.setItem(CHAVE_USER, JSON.stringify(r.usuario));
          this.usuario.set(r.usuario);
        }),
      );
  }

  /**
   * Define a sessao do administrador: guarda o token de admin como sessao ativa
   * (libera painel e telas de agentes) e marca o usuario como Administrador.
   */
  definirSessaoAdmin(token: string): void {
    const u: UsuarioLogado = { id: 'admin', nome: 'Administrador', email: 'admin', status: 'aprovado' };
    localStorage.setItem(CHAVE_TOKEN, token);
    localStorage.setItem(CHAVE_USER, JSON.stringify(u));
    this.usuario.set(u);
  }

  /** Troca de senha obrigatoria (apos redefinicao pelo admin). Nao cria sessao. */
  trocarSenha(email: string, senhaAtual: string, novaSenha: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/auth/trocar-senha`, {
      email,
      senhaAtual,
      novaSenha,
    });
  }

  ehAdmin(): boolean {
    return this.usuario()?.id === 'admin';
  }

  logout(): void {
    this.http.post(`${this.base}/auth/logout`, {}).subscribe({ error: () => {} });
    localStorage.removeItem(CHAVE_TOKEN);
    localStorage.removeItem(CHAVE_USER);
    this.usuario.set(null);
  }

  estaLogado(): boolean {
    return !!localStorage.getItem(CHAVE_TOKEN);
  }
}

function lerUsuario(): UsuarioLogado | null {
  try {
    const raw = localStorage.getItem(CHAVE_USER);
    return raw ? (JSON.parse(raw) as UsuarioLogado) : null;
  } catch {
    return null;
  }
}
