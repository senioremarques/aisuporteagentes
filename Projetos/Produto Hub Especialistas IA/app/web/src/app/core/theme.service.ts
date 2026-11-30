import { Injectable, signal } from '@angular/core';

export type Tema = 'light' | 'dark';
const CHAVE = 'hub_tema';

/**
 * Tema global claro/escuro. Aplica data-theme no <html> (as CSS vars em
 * styles.scss reagem a esse atributo) e persiste a escolha no localStorage.
 * Se o usuario nunca escolheu, segue a preferencia do sistema (prefers-color-scheme).
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly tema = signal<Tema>(this.inicial());

  constructor() {
    this.aplicar(this.tema());
  }

  alternar(): void {
    this.definir(this.tema() === 'dark' ? 'light' : 'dark');
  }

  definir(t: Tema): void {
    this.tema.set(t);
    this.aplicar(t);
    try {
      localStorage.setItem(CHAVE, t);
    } catch {
      /* localStorage indisponivel: mantem so em memoria */
    }
  }

  private inicial(): Tema {
    try {
      const salvo = localStorage.getItem(CHAVE);
      if (salvo === 'dark' || salvo === 'light') return salvo;
    } catch {
      /* ignora */
    }
    const prefereDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefereDark ? 'dark' : 'light';
  }

  private aplicar(t: Tema): void {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', t);
    }
  }
}
