import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Nomes dos icones disponiveis (tracos simples, sem biblioteca externa). */
export type NomeIcone =
  | 'livro'
  | 'escudo-check'
  | 'terminal-lupa'
  | 'prancheta-check'
  | 'sol'
  | 'lua'
  | 'seta-direita'
  | 'menu'
  | 'fechar'
  | 'especialista';

/**
 * Icone SVG do Hub (identidade visual). Herda a cor do texto (currentColor).
 * Decorativo por padrao (aria-hidden); com `rotulo`, vira imagem acessivel.
 * Uso: <app-icone nome="livro" [tamanho]="24" />
 */
@Component({
  selector: 'app-icone',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [':host { display: inline-flex; line-height: 0; flex-shrink: 0; }'],
  template: `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      [attr.width]="tamanho()"
      [attr.height]="tamanho()"
      [attr.aria-hidden]="rotulo() ? null : 'true'"
      [attr.role]="rotulo() ? 'img' : null"
      [attr.aria-label]="rotulo() || null"
      focusable="false"
    >
      @switch (nome()) {
        @case ('livro') {
          <path d="M12 6.5C10.3 5.2 8 4.5 4 4.5v13c4 0 6.3.7 8 2" />
          <path d="M12 6.5c1.7-1.3 4-2 8-2v13c-4 0-6.3.7-8 2" />
          <path d="M12 6.5v13" />
        }
        @case ('escudo-check') {
          <path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6l7-3z" />
          <path d="M9 12l2 2 4-4" />
        }
        @case ('terminal-lupa') {
          <rect x="3" y="4" width="16" height="12" rx="2" />
          <path d="M7 9l2 2-2 2" />
          <path d="M11.5 13H13" />
          <circle cx="17" cy="17" r="3" />
          <path d="M19.2 19.2L21 21" />
        }
        @case ('prancheta-check') {
          <rect x="5" y="4.5" width="14" height="16.5" rx="2" />
          <rect x="9" y="3" width="6" height="3" rx="1" />
          <path d="M9 13l2 2 4-4" />
        }
        @case ('sol') {
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
        }
        @case ('lua') {
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        }
        @case ('seta-direita') {
          <path d="M5 12h14" />
          <path d="M13 6l6 6-6 6" />
        }
        @case ('menu') {
          <path d="M4 7h16M4 12h16M4 17h16" />
        }
        @case ('fechar') {
          <path d="M6 6l12 12M18 6L6 18" />
        }
        @default {
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l2.5 2.5" />
        }
      }
    </svg>
  `,
})
export class Icone {
  nome = input.required<NomeIcone>();
  tamanho = input(24);
  /** Texto para leitor de tela. Vazio = icone decorativo. */
  rotulo = input('');
}
