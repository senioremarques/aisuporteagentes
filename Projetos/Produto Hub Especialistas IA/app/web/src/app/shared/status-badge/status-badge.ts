import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Selo de status de um especialista. O texto sempre aparece (o estado nao depende so da
 * cor). Hoje existem "Disponivel" e a fase (ex.: "Em breve"), vindos do catalogo da API.
 */
@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="badge" [class.ativo]="disponivel()" [class.inativo]="!disponivel()">
      <span class="ponto" aria-hidden="true"></span>
      {{ texto() }}
    </span>
  `,
  styles: [
    `
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
        border: 1px solid transparent;
      }
      .ponto {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: currentColor;
      }
      .ativo {
        color: var(--senior-success);
        background: color-mix(in srgb, var(--senior-success) 10%, transparent);
        border-color: color-mix(in srgb, var(--senior-success) 30%, transparent);
      }
      .inativo {
        color: var(--senior-text-secondary);
        background: var(--gray-10);
        border-color: var(--senior-border);
      }
    `,
  ],
})
export class StatusBadge {
  disponivel = input(true);
  /** Texto quando indisponivel (ex.: a fase do agente). */
  fase = input('Em breve');
  texto = computed(() => (this.disponivel() ? 'Disponível' : this.fase() || 'Em breve'));
}
