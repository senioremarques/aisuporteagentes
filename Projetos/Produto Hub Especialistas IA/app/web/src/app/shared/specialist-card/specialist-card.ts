import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icone, NomeIcone } from '../icone/icone';
import { StatusBadge } from '../status-badge/status-badge';

/**
 * Card de um especialista na home. Visual apenas: o clique sai pelo evento `acionar`
 * e a pagina decide a rota (mesma regra de sempre, em home.ts).
 */
@Component({
  selector: 'app-specialist-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icone, StatusBadge],
  template: `
    <article class="card-esp" [class.indisponivel]="!disponivel()" [attr.aria-labelledby]="'esp-' + id()">
      <div class="topo">
        <span class="icone-area"><app-icone [nome]="icone()" [tamanho]="26" /></span>
        <app-status-badge [disponivel]="disponivel()" [fase]="fase()" />
      </div>
      <h3 class="titulo" [id]="'esp-' + id()">{{ titulo() }}</h3>
      <p class="descricao">{{ descricao() }}</p>
      <button type="button" class="btn btn-primary acao" (click)="acionar.emit()"
              [attr.aria-describedby]="'esp-' + id()">
        {{ disponivel() ? cta() : 'Ver detalhes' }}
        <app-icone nome="seta-direita" [tamanho]="18" />
      </button>
    </article>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
      }
      .card-esp {
        height: 100%;
        display: flex;
        flex-direction: column;
        gap: var(--space-small);
        padding: var(--space-xmedium);
        background: var(--senior-surface);
        border: 1px solid var(--senior-border);
        border-radius: var(--radius-xxbig);
        box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
        transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
      }
      .card-esp:hover {
        border-color: var(--senior-border-hover);
        box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
        transform: translateY(-2px);
      }
      .card-esp.indisponivel {
        opacity: 0.8;
      }
      .topo {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-small);
      }
      .icone-area {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 48px;
        height: 48px;
        border-radius: var(--radius-xxbig);
        background: var(--senior-primary-light);
        color: var(--senior-primary);
      }
      .titulo {
        font-size: 18px;
        font-weight: 700;
        color: var(--senior-text-primary);
        line-height: 1.35;
      }
      .descricao {
        margin: 0;
        flex: 1;
        color: var(--senior-text-secondary);
        font-size: 14px;
        line-height: 1.55;
      }
      .acao {
        align-self: flex-start;
        display: inline-flex;
        align-items: center;
        gap: var(--space-xsmall);
        font-weight: 600;
        padding: 10px 18px;
        border-radius: var(--radius-big);
        min-height: 44px;
      }
      .indisponivel .acao {
        background: var(--gray-10);
        color: var(--senior-text-secondary);
        box-shadow: none;
      }
    `,
  ],
})
export class SpecialistCard {
  id = input.required<string>();
  titulo = input.required<string>();
  descricao = input('');
  icone = input<NomeIcone>('especialista');
  cta = input('Abrir');
  disponivel = input(true);
  fase = input('Em breve');
  acionar = output<void>();
}
