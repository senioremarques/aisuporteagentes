import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HubApiService } from '../../core/hub-api.service';
import { AgenteCatalogo } from '../../core/models';

@Component({
  selector: 'app-em-breve',
  imports: [RouterLink],
  templateUrl: './em-breve.html',
  styleUrl: './em-breve.scss',
})
export class EmBreve implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(HubApiService);

  agente = signal<AgenteCatalogo | null>(null);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    this.api.listarAgentes().subscribe((lista) => {
      this.agente.set(lista.find((a) => a.id === id) ?? null);
    });
  }
}
