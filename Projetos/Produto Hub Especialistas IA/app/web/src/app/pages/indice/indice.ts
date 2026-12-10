import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, computed, inject, signal } from '@angular/core';
import { HubApiService, type PastaEstrutura, type ResultadoMover } from '../../core/hub-api.service';
import { copiarTexto } from '../../core/markdown';

/** Texto para comparacao aproximada: minusculo, sem acento, sem espacos nas pontas. */
function normalizar(s: string | null | undefined): string {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/**
 * Aba "Indice de codigo" do console admin.
 * Mostra o progresso da indexacao feita PELO PROPRIO HUB (o indice que os agentes
 * de codigo usam) e permite iniciar / parar. Atualiza sozinha a cada 10s.
 */
@Component({
  selector: 'app-indice',
  standalone: true,
  template: `
    <section class="indice">
      <header class="cab">
        <div>
          <h2>Índice de código do Hub</h2>
          <p class="sub">
            É o índice que os agentes de código consultam. Sem índice, o agente navega pasta por
            pasta e a análise estoura o tempo.
          </p>
        </div>
        <div class="acoes">
          <button class="btn btn-primary" [disabled]="rodando() || ocupado()" (click)="indexar()">
            Indexar o que falta
          </button>
          <button class="btn btn-tertiary" [disabled]="!rodando() || ocupado()" (click)="parar()">Parar</button>
        </div>
      </header>

      @if (erro()) { <div class="aviso erro" role="alert">{{ erro() }}</div> }
      @if (msg()) { <div class="aviso ok" role="status">{{ msg() }}</div> }

      @if (s(); as st) {
        <div class="cards">
          <div class="card">
            <span class="rot">Repositórios com índice</span>
            <strong>{{ st.reposComIndice }} / {{ st.reposNoDisco }}</strong>
            <div class="barra" role="progressbar" [attr.aria-valuenow]="pct()" aria-valuemin="0" aria-valuemax="100">
              <span [style.width.%]="pct()"></span>
            </div>
            <span class="rot">{{ pct() }}%</span>
          </div>
          <div class="card">
            <span class="rot">Indexação no Hub</span>
            <strong [class.vivo]="st.rodando && !st.pausada" [class.pausa]="st.pausada">
              {{ st.pausada ? 'Pausada (análise em andamento)' : st.rodando ? 'Indexando' : 'Parada (nada na fila)' }}
            </strong>
            <span class="rot">{{ st.naFila }} na fila · nesta rodada {{ st.feitosNestaRodada }} feito(s), {{ st.errosNestaRodada }} erro(s)</span>
            @if (st.atual) {
              <span class="rot">Agora: <b>{{ st.atual.repo }}</b> ({{ rotuloPasta(st.atual.pasta || st.atual.grupo) }}), desde {{ hora(st.atual.desde) }}</span>
            }
          </div>
          @if (st.indexacaoAuto; as ia) {
            <div class="card">
              <span class="rot">Indexação automática (a cada 15 min)</span>
              <strong [class.pausa]="ia.pausada" [class.vivo]="!ia.pausada">{{ ia.pausada ? 'PAUSADA' : 'Ativa' }}</strong>
              @if (ia.pausada) {
                <span class="rot">{{ ia.motivo || 'sem motivo informado' }}@if (ia.desde) { · desde {{ hora(ia.desde) }} }</span>
                <span class="rot">"Indexar o que falta" e "forçar reindexação" continuam funcionando (manual).</span>
              }
              @if (!confirmandoAuto()) {
                <button type="button" class="btn btn-tertiary" [disabled]="ocupado()" (click)="confirmandoAuto.set(true)">
                  {{ ia.pausada ? 'Retomar indexação automática' : 'Pausar indexação automática' }}
                </button>
              } @else {
                <span class="rot"><b>{{ ia.pausada ? 'Retomar? O Hub volta a enfileirar repositórios sem índice ou atualizados no próximo ciclo (até 15 min).' : 'Pausar? Nada novo entra na fila sozinho até você retomar. A fila atual não é interrompida.' }}</b></span>
                <div class="acoes">
                  <button type="button" class="btn btn-primary" [disabled]="ocupado()" (click)="alternarAuto(!ia.pausada)">Confirmar</button>
                  <button type="button" class="btn btn-tertiary" (click)="confirmandoAuto.set(false)">Cancelar</button>
                </div>
              }
            </div>
          }
          @if (st.downloads; as d) {
            <div class="card">
              <span class="rot">Downloads pela sua conta (clonar / baixar atualização)</span>
              <strong [class.vivo]="d.trabalhandoAgora">
                {{ d.pendentes ? (d.trabalhandoAgora ? 'Baixando…' : 'Aguardando a tarefa') : 'Nada pendente' }}
              </strong>
              <span class="rot">
                @if (d.pendentes) { faltam {{ d.pendentesAtualizar }} atualização(ões) e {{ d.pendentesClonar }} clone(s) · }
                últimas 24h: {{ d.ok24h }} ok, {{ d.erros24h }} erro(s)
              </span>
              @if (d.erros24h) {
                <span class="rot erro-txt">Erros: {{ nomesErros(d.errosRecentes) }}</span>
              }
            </div>
          }
        </div>

        @if (st.alertas; as a) {
          <div class="cards">
            <button type="button" class="card alerta" [class.ok]="!a.clonadosSemIndice" (click)="verLista('clonados_sem_indice')">
              <span class="rot">Clonados SEM índice</span>
              <strong>{{ a.clonadosSemIndice }}</strong>
              <span class="rot">{{ a.clonadosSemIndice ? (a.clonadosSemIndice - a.clonadosSemIndiceForaDaFila) + ' já na fila · clique para ver' : 'tudo indexado' }}</span>
            </button>
            <button type="button" class="card alerta" [class.ok]="!a.desatualizados" (click)="verLista('desatualizados')">
              <span class="rot">Índice DESATUALIZADO</span>
              <strong>{{ a.desatualizados }}</strong>
              <span class="rot">{{ a.desatualizados ? 'o código na VM mudou (ex.: atualização baixada). O Hub reindexa sozinho — não precisa fazer nada.' : 'índices em dia com o código da VM' }}</span>
            </button>
            <div class="card alerta" [class.ok]="!pedidos().length && !lacunas().length">
              <span class="rot">Pedidos dos agentes PENDENTES</span>
              <strong>{{ pedidos().length + lacunas().length }}</strong>
              <span class="rot">{{ pedidos().length + lacunas().length ? pedidos().length + ' repositório(s) faltando + ' + lacunas().length + ' lacuna(s) de código (listas abaixo)' : 'nenhum repositório faltando nem lacuna de código' }}</span>
            </div>
            <button type="button" class="card alerta" [class.ok]="!a.atualizadosNoGitHub" (click)="verLista('atualizados_github')">
              <span class="rot">Com ATUALIZAÇÃO no GitHub</span>
              <strong>{{ a.atualizadosNoGitHub || 0 }}</strong>
              <span class="rot">
                {{ a.atualizadosNoGitHub ? 'As áreas publicaram código novo que ainda não foi baixado para a VM. Clique para ver e atualizar.' : 'cópias da VM em dia com o GitHub' }}
                {{ a.validadoGitHubEm ? '(conferido em ' + hora(a.validadoGitHubEm) + ')' : '(ainda não conferido)' }}
              </span>
            </button>
          </div>
        }

        <p class="resumo">{{ st.resumo }}</p>
        <p class="rodape">
          Verificação automática a cada 15 min (repositórios novos ou atualizados entram sozinhos na fila; pausa durante análises).
          @if (st.ultimaVerificacao) { Última: {{ hora(st.ultimaVerificacao) }} — {{ st.ultimaVerificacaoResumo }} }
        </p>

        @if (pedidos().length) {
          <h3>Pedidos dos agentes pendentes</h3>
          <p class="rodape">Repositórios que um agente procurou durante uma análise e não encontrou na VM. Saem daqui assim que forem clonados e indexados.</p>
          <table class="tab">
            <thead><tr><th>Pedido do agente</th><th>Nome real no GitHub</th><th>Situação</th><th>Casos</th><th>Último pedido</th></tr></thead>
            <tbody>
              @for (p of pedidos(); track p.pedido) {
                <tr>
                  <td class="mono">{{ p.pedido }}</td>
                  <td class="mono">{{ p.nomeReal || '—' }}</td>
                  <td><span class="sit" [class]="'sit-' + p.situacao">{{ rotuloSituacao(p.situacao) }}</span>
                    <div class="det">{{ p.situacaoTexto }}</div>
                    @if (p.sugestoes?.length) {
                      <div class="sugestoes">
                        <b>O nome “{{ p.pedido }}” não existe no GitHub. Você quis dizer:</b>
                        @for (s of p.sugestoes; track s.nome) {
                          <div class="sug">
                            <span class="mono">{{ s.nome }}</span>
                            @if (s.descricao) { <span class="det"> — {{ s.descricao }}</span> }
                            @if (s.clonado) {
                              <span class="sit sit-indexado">já clonado{{ s.indexado ? ' e indexado' : '' }}</span>
                            } @else if (s.arquivado) {
                              <span class="sit sit-nao_clonado">arquivado</span>
                            } @else {
                              <select [value]="pastaSug(s.nome)" (change)="escolherPasta(s.nome, $any($event.target).value)" [attr.aria-label]="'Pasta para clonar ' + s.nome">
                                @for (pa of pastasCat(); track pa.rel) { <option [value]="pa.rel" [selected]="pa.rel === pastaSug(s.nome)">{{ pa.rotulo }} ({{ pa.reposTotal }})</option> }
                              </select>
                              <button type="button" class="btn btn-secondary" [disabled]="enviando() || !pastasCat().length" (click)="clonarSugestao(p, s.nome)">Clonar e indexar</button>
                            }
                          </div>
                        }
                      </div>
                    }</td>
                  <td class="mono det">{{ p.casos.join(', ') }}</td>
                  <td>{{ p.ultimo }}
                    <div><button type="button" class="btn btn-tertiary" [disabled]="enviando()" (click)="descartarPedido(p)">Descartar pedido</button></div></td>
                </tr>
              }
            </tbody>
          </table>
        }

        @if (informativos().length) {
          <details class="legenda">
            <summary>Nomes que não existem no GitHub (informativo) — {{ informativos().length }}</summary>
            <p class="rodape">
              Nomes que um agente pediu, que não existem no GitHub e não se parecem com nenhum repositório. Não contam como pendência.
              Provavelmente nome inventado ou serviço fora da organização. “Descartar” só acrescenta um registro (nada é apagado).
            </p>
            <table class="tab">
              <thead><tr><th>Nome pedido</th><th>Casos</th><th>Último pedido</th></tr></thead>
              <tbody>
                @for (p of informativos(); track p.pedido) {
                  <tr>
                    <td class="mono">{{ p.pedido }}</td>
                    <td class="mono det">{{ p.casos.join(', ') }}</td>
                    <td>{{ p.ultimo }}
                      <div><button type="button" class="btn btn-tertiary" [disabled]="enviando()" (click)="descartarPedido(p)">Descartar pedido</button></div></td>
                  </tr>
                }
              </tbody>
            </table>
          </details>
        }

        @if (lacunas().length) {
          <h3>Lacunas de código pendentes</h3>
          <p class="rodape">
            O agente achou o repositório-base, mas não a regra buscada. Some daqui quando você marca como tratada ou quando os
            repositórios candidatos que faltavam são clonados e indexados (aí vale reanalisar).
          </p>
          <table class="tab">
            <thead><tr><th>O que faltou</th><th>Repositórios</th><th>Situação</th><th>Quando / agente</th><th>Caso</th></tr></thead>
            <tbody>
              @for (l of lacunas(); track l.id) {
                <tr>
                  <td>O agente achou o repositório-base ({{ l.analisado.join(', ') || 'não identificado' }}) mas não a regra: {{ l.trecho }}</td>
                  <td class="mono det">
                    @if (l.candidatos.length) {
                      Candidatos: {{ l.candidatos.join(', ') }}
                      @if (l.candidatosFaltando.length) { <br /><b>Faltam na VM: {{ l.candidatosFaltando.join(', ') }}</b> }
                    } @else { sem candidato identificado }
                  </td>
                  <td><span class="sit" [class]="'sit-' + (l.candidatosFaltando.length ? 'aguardando_clone' : 'nao_existe_no_github')">{{ l.situacaoTexto }}</span></td>
                  <td class="det">{{ hora(l.quando) }}<br />{{ l.agente }}</td>
                  <td class="mono">
                    {{ l.caso }}
                    <div>
                      <button type="button" class="btn btn-tertiary" (click)="copiarCaso(l.caso)">Copiar ID</button>
                      <button type="button" class="btn btn-tertiary" (click)="abrirCaso.emit(l.caso)">Ver no Monitor</button>
                      <button type="button" class="btn btn-secondary" [disabled]="enviando()" (click)="marcarTratada(l.id)">Marcar como tratada</button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }

        <h3>Repositórios (GitHub · clonados · indexados)</h3>
        <details class="legenda">
          <summary>O que significa cada situação?</summary>
          <table class="tab">
            <thead><tr><th>Situação</th><th>No GitHub</th><th>Na VM</th><th>Código da VM em dia</th><th>Indexado</th><th>O que fazer</th></tr></thead>
            <tbody>
              <tr><td><b>Não clonado</b></td><td>sim</td><td>não</td><td>—</td><td>—</td><td>"Clonar e indexar"</td></tr>
              <tr><td><b>Tem atualização no GitHub</b></td><td>sim</td><td>sim</td><td><b>não</b> (as áreas publicaram código novo)</td><td>sim, com o código antigo</td><td>"Baixar atualização do GitHub"</td></tr>
              <tr><td><b>Clonado, sem índice</b></td><td>sim</td><td>sim</td><td>sim</td><td>não</td><td>nada: o Hub indexa sozinho</td></tr>
              <tr><td><b>Índice desatualizado</b></td><td>sim</td><td>sim</td><td>sim</td><td>antigo</td><td>nada: o Hub reindexa sozinho</td></tr>
              <tr><td><b>Indexado</b></td><td>sim</td><td>sim</td><td>sim</td><td>sim</td><td>nada (em dia)</td></tr>
            </tbody>
          </table>
          <p class="rodape">"Baixar atualização" traz o código novo do GitHub para a VM (roda na sua conta, pela sua chave do GitHub). "Forçar reindexação" só refaz o índice do código que já está na VM: não traz nada novo.</p>
        </details>
        @if (!catalogo().length) {
          <p class="rodape">
            <button class="btn btn-tertiary" type="button" (click)="carregarCatalogo()" [disabled]="carregandoCat()">
              {{ carregandoCat() ? 'Carregando…' : 'Carregar a lista de repositórios' }}
            </button>
          </p>
        } @else {
          <div class="filtros">
            <select [value]="visao()" (change)="visao.set($any($event.target).value); limite.set(200)" aria-label="Visão">
              <option value="todos">Todos do GitHub ({{ cont().todos }})</option>
              <option value="clonados">Clonados ({{ cont().clonados }})</option>
              <option value="clonados_sem_indice">Clonados sem índice ({{ cont().clonadosSemIndice }})</option>
              <option value="indexados">Indexados ({{ cont().indexados }})</option>
              <option value="nao_clonados">Não clonados ({{ cont().naoClonados }})</option>
              <option value="desatualizados">Índice desatualizado ({{ cont().desatualizados }})</option>
              <option value="atualizados_github">Com atualização no GitHub ({{ cont().atualizadosGithub }})</option>
              <option value="pedidos">Com pedido do Hub ({{ cont().pedidos }})</option>
            </select>
            <input type="search" list="lista-equipes" class="f-equipe" placeholder="Equipe (digite parte do nome)"
                   [value]="fEquipe()" (input)="fEquipe.set($any($event.target).value); limite.set(200)" aria-label="Filtrar por equipe" />
            <datalist id="lista-equipes">
              @for (e of equipesSugeridas(); track e.nome) { <option [value]="e.nome">{{ e.n }} repo(s) nesta visão</option> }
            </datalist>
            <input type="search" placeholder="Buscar repositório ou descrição" [value]="fBusca()"
                   (input)="fBusca.set($any($event.target).value); limite.set(200)" aria-label="Buscar repositório" />
            <input type="search" list="lista-pastas" class="f-equipe" placeholder="Pasta (ex.: Folha X)"
                   [value]="fPasta()" (input)="fPasta.set($any($event.target).value); limite.set(200)" aria-label="Filtrar por pasta" />
            <datalist id="lista-pastas">
              @for (p of pastasCat(); track p.rel) { <option [value]="p.nome">{{ p.rotulo }}</option> }
            </datalist>
            <select [value]="fPastaExata()" (change)="fPastaExata.set($any($event.target).value); limite.set(200)" aria-label="Pasta atual">
              <option value="">Pasta atual: todas</option>
              @for (p of pastasCat(); track p.rel) { <option [value]="p.rel" [selected]="p.rel === fPastaExata()">{{ p.rotulo }} ({{ p.repos }} direto(s))</option> }
            </select>
            <label class="chk"><input type="checkbox" [checked]="agrupar()" (change)="agrupar.set($any($event.target).checked)" /> Agrupar por</label>
            <select [value]="agruparPor()" (change)="agruparPor.set($any($event.target).value)" aria-label="Tipo de agrupamento">
              <option value="equipe">Equipe</option>
              <option value="pasta">Pasta (Produto &gt; Módulo)</option>
            </select>
            <button class="btn btn-tertiary" type="button" (click)="carregarCatalogo()" [disabled]="carregandoCat()">Atualizar lista</button>
            @if (listaAtualizadaEm()) { <span class="det">lista atualizada às {{ listaAtualizadaEm() }}</span> }
          </div>
          <p class="rodape">
            {{ filtrados().length }} repositório(s).
            @if (geradoEquipesEm()) { Equipes lidas do GitHub em {{ hora(geradoEquipesEm()!) }}. }
          </p>

          @if (agrupar()) {
            @for (g of grupos(); track g.equipe) {
              <!-- "equipe" aqui e o nome do grupo (equipe do GitHub ou pasta, conforme "Agrupar por") -->

              <details class="grupo" [open]="abertas().has(g.equipe)" (toggle)="alternarEquipe(g.equipe, $any($event.target).open)">
                <summary><b>{{ g.equipe }}</b> <span class="rot">{{ g.repos.length }} repo(s) · {{ g.clonados }} clonado(s) · {{ g.indexados }} indexado(s)</span></summary>
                @if (abertas().has(g.equipe)) {
                  <table class="tab"><tbody>
                    @for (r of g.repos; track r.repo) {
                      <tr>
                        <td class="mono">{{ r.repo }}</td>
                        <td [title]="r.caminhoRel || ''">{{ r.clonado ? rotuloPasta(r.pasta || r.grupo) : '—' }}</td>
                        <td><span class="sit" [class]="'sit-' + situacaoRepo(r).classe">{{ situacaoRepo(r).texto }}</span></td>
                        <td class="det">{{ r.descricao }}</td>
                      </tr>
                    }
                  </tbody></table>
                }
              </details>
            }
          } @else {
            <p class="rodape">
              <button class="btn btn-tertiary" type="button" (click)="selecionarTodosFiltrados()" [disabled]="!filtrados().length">
                Selecionar todos os {{ filtrados().length }} desta visão
              </button>
            </p>
            @if (msg()) { <div class="aviso ok" role="status">{{ msg() }}</div> }
            @if (erro()) { <div class="aviso erro" role="alert">{{ erro() }}</div> }
            @if (marcados().size) {
              <div class="barra-acao" role="region" aria-label="Ações nos selecionados">
                @if (!confirmando()) {
                  <span><b>{{ marcados().size }}</b> selecionado(s):</span>
                  @if (sel().clonar.length) {
                    <button class="btn btn-primary" type="button" [disabled]="enviando()" (click)="pedirConfirmacao('clonar')">
                      Clonar e indexar ({{ sel().clonar.length }} não clonado(s))
                    </button>
                  }
                  @if (sel().atualizar.length) {
                    <button class="btn btn-primary" type="button" [disabled]="enviando()" (click)="pedirConfirmacao('atualizar')">
                      Baixar atualização do GitHub ({{ sel().atualizar.length }})
                    </button>
                  }
                  @if (sel().mover.length) {
                    <button class="btn btn-secondary" type="button" [disabled]="enviando()" (click)="pedirConfirmacao('mover')"
                            title="Move a pasta do repositório para outra pasta da estrutura (não copia nem apaga).">
                      Mover para pasta ({{ sel().mover.length }}){{ marcados().size > sel().mover.length ? ' · ' + (marcados().size - sel().mover.length) + ' não clonado(s) ignorado(s)' : '' }}
                    </button>
                  }
                  <button class="btn btn-tertiary" type="button" (click)="limparSelecao()">Limpar seleção</button>
                  @if (sel().reindexar.length) {
                    <button class="link-avancado" type="button" [disabled]="enviando()" (click)="pedirConfirmacao('reindexar')"
                            title="Raramente necessário: depois de baixar a atualização, o Hub já reindexa sozinho.">
                      avançado: forçar reindexação ({{ sel().reindexar.length }})
                    </button>
                  }
                } @else if (confirmando() === 'mover' && moverPasso() === 'destino') {
                  <div class="confirmar" role="dialog" aria-label="Escolher a pasta de destino">
                    <p><b>Mover {{ sel().mover.length }} repositório(s): escolha a pasta de destino</b></p>
                    <div class="acoes">
                      <select [value]="destinoMover()" (change)="destinoMover.set($any($event.target).value)" aria-label="Pasta de destino">
                        <option value="">Escolha a pasta de destino</option>
                        @for (p of pastasCat(); track p.rel) { <option [value]="p.rel" [selected]="p.rel === destinoMover()">{{ p.rotulo }} ({{ p.reposTotal }})</option> }
                      </select>
                      <button class="btn btn-primary" type="button" [disabled]="!destinoMover()" (click)="moverPasso.set('confirmar')">Continuar</button>
                      <button class="btn btn-tertiary" type="button" (click)="cancelarMover()">Cancelar</button>
                    </div>
                    @if (destinoMover()) {
                      <div class="acoes">
                        <input type="text" maxlength="60" class="f-nova" placeholder="Nome da nova pasta" [value]="novaPasta()"
                               (input)="novaPasta.set($any($event.target).value)" aria-label="Nome da nova pasta" />
                        <button class="btn btn-tertiary" type="button" [disabled]="enviando() || !novaPasta().trim()" (click)="criarNovaPasta()">
                          Nova pasta dentro de {{ rotuloPasta(destinoMover()) }}
                        </button>
                      </div>
                    }
                  </div>
                } @else if (confirmando() === 'mover') {
                  <div class="confirmar" role="alertdialog" aria-label="Confirmar movimentação">
                    <p><b>{{ textoConfirmacao().titulo }}</b></p>
                    <p class="det">{{ textoConfirmacao().detalhe }}</p>
                    @if (autoAtiva()) {
                      <p class="aviso erro" role="alert">
                        A indexação automática está ATIVA. Sem pausar, os repositórios movidos ficam sem índice no caminho novo e podem entrar na fila de indexação em até 15 min.
                      </p>
                      <label class="det">
                        <input type="checkbox" [checked]="pausarAntes()" [disabled]="enviando()" (change)="pausarAntes.set($any($event.target).checked)" />
                        Pausar a indexação automática antes de mover (reindexação fica para o final)
                      </label>
                    }
                    <div class="acoes">
                      <button class="btn btn-primary" type="button" [disabled]="enviando()" (click)="moverSelecionados()">
                        {{ enviando() ? 'Movendo…' : 'Confirmar' }}
                      </button>
                      <button class="btn btn-tertiary" type="button" [disabled]="enviando()" (click)="moverPasso.set('destino')">Voltar</button>
                      <button class="btn btn-tertiary" type="button" [disabled]="enviando()" (click)="cancelarMover()">Cancelar</button>
                    </div>
                  </div>
                } @else {
                  <div class="confirmar" role="alertdialog" aria-label="Confirmar ação">
                    <p><b>{{ textoConfirmacao().titulo }}</b></p>
                    <p class="det">{{ textoConfirmacao().detalhe }}</p>
                    <div class="acoes">
                      <button class="btn btn-primary" type="button" [disabled]="enviando()" (click)="confirmar()">
                        {{ enviando() ? 'Enviando…' : 'Confirmar' }}
                      </button>
                      <button class="btn btn-tertiary" type="button" [disabled]="enviando()" (click)="confirmando.set(null)">Cancelar</button>
                    </div>
                  </div>
                }
              </div>
            }
            @if (resultadoMover(); as rm) {
              <div class="resultado-mover" role="region" aria-label="Resultado da movimentação">
                <p><b>Resultado da movimentação</b>
                  <button class="btn btn-tertiary" type="button" (click)="resultadoMover.set(null)">Fechar</button></p>
                <table class="tab">
                  <thead><tr><th>Repositório</th><th>De</th><th>Para</th><th>Resultado</th></tr></thead>
                  <tbody>
                    @for (x of rm; track x.repo) {
                      <tr [class.err]="x.status === 'erro'">
                        <td class="mono">{{ x.repo }}</td>
                        <td class="det">{{ rotuloPasta(x.de) }}</td>
                        <td class="det">{{ rotuloPasta(x.para) }}</td>
                        <td>{{ x.status === 'ok' ? 'movido' : x.status === 'ignorado' ? 'já estava lá' : 'erro' }}@if (x.motivo) { : {{ x.motivo }} }</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            <table class="tab">
              <thead><tr>
                <th><input type="checkbox" aria-label="Selecionar os visíveis" [checked]="todosVisiveisMarcados()" (change)="marcarVisiveis($any($event.target).checked)" /></th>
                <th>Repositório</th><th>Equipe(s)</th><th>Pasta local</th><th>Situação</th><th>Descrição</th>
              </tr></thead>
              <tbody>
                @for (r of filtrados().slice(0, limite()); track r.repo) {
                  <tr [class.marcado]="marcados().has(r.repo)">
                    <td><input type="checkbox" [attr.aria-label]="'Selecionar ' + r.repo" [checked]="marcados().has(r.repo)" (change)="marcar(r.repo, $any($event.target).checked)" /></td>
                    <td class="mono">{{ r.repo }}</td>
                    <td class="det">{{ r.equipes.slice(0, 3).join(', ') }}{{ r.equipes.length > 3 ? ' +' + (r.equipes.length - 3) : '' }}</td>
                    <td>
                      @if (r.clonado) { <span [title]="r.caminhoRel">{{ rotuloPasta(r.pasta || r.grupo) }}</span> }
                      @else if (marcados().has(r.repo)) {
                        <select [value]="pastaDe(r)" (change)="escolherPasta(r.repo, $any($event.target).value)" [attr.aria-label]="'Pasta para clonar ' + r.repo">
                          @for (p of pastasCat(); track p.rel) { <option [value]="p.rel" [selected]="p.rel === pastaDe(r)">{{ p.rotulo }} ({{ p.reposTotal }})</option> }
                        </select>
                      } @else { <span class="det">sugerida: {{ rotuloPasta(r.pastaSugerida || r.grupoSugerido) }}</span> }
                    </td>
                    <td><span class="sit" [class]="'sit-' + situacaoRepo(r).classe">{{ situacaoRepo(r).texto }}</span></td>
                    <td class="det">{{ r.descricao }}</td>
                  </tr>
                }
              </tbody>
            </table>
            @if (filtrados().length > limite()) {
              <p class="rodape"><button class="btn btn-tertiary" type="button" (click)="limite.set(limite() + 200)">Mostrar mais ({{ filtrados().length - limite() }} restantes)</button></p>
            }
          }
        }

        <h3>Últimos repositórios processados</h3>
        @if (st.ultimos?.length) {
          <table class="tab">
            <thead><tr><th>Quando</th><th>Repositório</th><th>Pasta</th><th>Resultado</th><th>Tempo</th><th>Detalhe</th></tr></thead>
            <tbody>
              @for (u of st.ultimos; track u.repo + u.quando) {
                <tr [class.err]="u.status === 'erro'">
                  <td>{{ hora(u.quando) }}</td>
                  <td class="mono">{{ u.repo }}</td>
                  <td>{{ rotuloPasta(u.pasta || u.grupo) }}</td>
                  <td>{{ u.status === 'ok' ? '✔ indexado' : '✖ falhou' }}</td>
                  <td>{{ u.seg }}s</td>
                  <td class="det">{{ u.detalhe }}</td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <p class="vazio">Nenhum repositório processado nesta rodada ainda.</p>
        }
        <p class="rodape">Pasta do índice no servidor: <span class="mono">{{ st.pastaIndice }}</span> · atualiza a cada 10s</p>
      } @else {
        <p class="vazio">Carregando...</p>
      }
    </section>
  `,
  styles: [`
    .indice { display: flex; flex-direction: column; gap: 14px; }
    .cab { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
    h2 { margin: 0; font-size: 18px; }
    h3 { margin: 6px 0 0; font-size: 13px; text-transform: uppercase; letter-spacing: .4px; color: var(--gray-70); }
    .sub { margin: 4px 0 0; color: var(--gray-70); font-size: 13px; max-width: 640px; }
    .acoes { display: flex; gap: 8px; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .card { background: var(--gray-0); border: 1px solid var(--gray-20); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
    .card strong { font-size: 20px; color: var(--gray-90); }
    .card strong.vivo { color: var(--green); }
    .card strong.pausa { color: #d4a017; font-size: 16px; }
    .card.alerta { text-align: left; cursor: pointer; font: inherit; border-left: 4px solid #d4a017; }
    .card.alerta strong { color: #d4a017; }
    .card.alerta.ok { border-left-color: var(--green); }
    .card.alerta.ok strong { color: var(--green); }
    .card.alerta:hover { background: var(--gray-5); }
    .erro-txt { color: var(--red); }
    .sit { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--gray-20); color: var(--gray-90); }
    .sit-indexado { background: color-mix(in srgb, var(--green) 20%, transparent); color: var(--green); }
    .sit-indexando, .sit-clonado_aguardando_indice { background: color-mix(in srgb, var(--primary) 20%, transparent); color: var(--primary); }
    .sit-aguardando_clone { background: color-mix(in srgb, #d4a017 22%, transparent); color: #d4a017; }
    .sit-nao_existe_no_github { background: color-mix(in srgb, var(--red) 18%, transparent); color: var(--red); }
    .sit-nao_clonado { background: var(--gray-20); color: var(--gray-70); }
    .filtros { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .filtros select, .filtros input[type=search] {
      background: var(--gray-0); color: var(--gray-100); border: 1px solid var(--gray-30);
      border-radius: 6px; padding: 5px 8px; font-size: 12.5px;
    }
    .filtros input[type=search] { min-width: 240px; flex: 1; }
    .filtros input.f-equipe { min-width: 220px; flex: 0 1 280px; }
    .chk { display: inline-flex; gap: 6px; align-items: center; font-size: 12.5px; color: var(--gray-90); }
    .grupo { border: 1px solid var(--gray-20); border-radius: 8px; padding: 6px 10px; background: var(--gray-0); }
    .grupo summary { cursor: pointer; display: flex; gap: 10px; align-items: baseline; color: var(--gray-100); }
    .grupo + .grupo { margin-top: 6px; }
    .barra-acao { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 10px;
      border: 1px solid var(--primary); border-radius: 8px; background: color-mix(in srgb, var(--primary) 8%, transparent); }
    .tab tr.marcado td { background: color-mix(in srgb, var(--primary) 7%, transparent); }
    .link-avancado { background: none; border: none; color: var(--gray-60); font-size: 12px; text-decoration: underline; cursor: pointer; margin-left: auto; }
    .link-avancado:hover { color: var(--primary); }
    .legenda { border: 1px solid var(--gray-20); border-radius: 8px; padding: 6px 10px; background: var(--gray-0); }
    .legenda summary { cursor: pointer; color: var(--primary); font-size: 13px; }
    .confirmar { display: flex; flex-direction: column; gap: 6px; width: 100%; }
    .confirmar p { margin: 0; color: var(--gray-100); }
    .confirmar .acoes { display: flex; gap: 8px; }
    .tab select { background: var(--gray-0); color: var(--gray-100); border: 1px solid var(--gray-30); border-radius: 6px; padding: 3px 6px; font-size: 12px; }
    .rot { font-size: 12px; color: var(--gray-70); }
    .barra { height: 8px; background: var(--gray-20); border-radius: 999px; overflow: hidden; }
    .barra span { display: block; height: 100%; background: var(--primary); transition: width .4s; }
    .resumo { margin: 0; color: var(--gray-80); }
    .tab { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .tab th, .tab td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--gray-20); vertical-align: top; }
    .tab tr.err td { color: var(--red); }
    .det { color: var(--gray-70); word-break: break-word; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .aviso { padding: 8px 12px; border-radius: 8px; font-size: 13px; }
    .aviso.erro { background: color-mix(in srgb, var(--red) 12%, transparent); color: var(--red); }
    .aviso.ok { background: color-mix(in srgb, var(--green) 12%, transparent); color: var(--green); }
    .vazio, .rodape { color: var(--gray-60); font-size: 12.5px; margin: 0; }
    .sugestoes { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; }
    .sug { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .confirmar select, .confirmar input.f-nova { background: var(--gray-0); color: var(--gray-100); border: 1px solid var(--gray-30); border-radius: 6px; padding: 5px 8px; font-size: 12.5px; }
    .resultado-mover { border: 1px solid var(--gray-20); border-radius: 8px; padding: 8px 10px; background: var(--gray-0); }
    .resultado-mover p { margin: 0 0 6px; display: flex; justify-content: space-between; align-items: center; color: var(--gray-100); }
  `],
})
export class Indice implements OnInit, OnDestroy {
  private api = inject(HubApiService);

  /** Segredo de admin recebido do console (mesmo do monitor). */
  @Input() segredo = '';

  s = signal<any | null>(null);
  erro = signal<string | null>(null);
  msg = signal<string | null>(null);
  ocupado = signal(false);
  rodando = signal(false);
  pct = signal(0);
  pedidos = signal<any[]>([]);
  /** Nomes inexistentes e sem sugestao: so informativo, nao contam como pendencia. */
  informativos = signal<any[]>([]);
  /** Lacunas de codigo pendentes (agente achou o repo-base mas nao a regra). */
  lacunas = signal<any[]>([]);
  /** "Ver no Monitor": o console admin troca de aba e abre o caso. */
  @Output() abrirCaso = new EventEmitter<string>();
  private timer?: ReturnType<typeof setInterval>;
  private ciclos = 0;

  // ---------------- Catalogo de repositorios (GitHub + clonado + indexado) ----------------
  catalogo = signal<any[]>([]);
  geradoEquipesEm = signal<string | null>(null);
  carregandoCat = signal(false);
  visao = signal<'todos' | 'clonados' | 'clonados_sem_indice' | 'indexados' | 'nao_clonados' | 'desatualizados' | 'atualizados_github' | 'pedidos'>('todos');

  /** Cartao de alerta: abre a lista ja filtrada (carrega o catalogo se preciso). */
  verLista(v: 'clonados_sem_indice' | 'desatualizados' | 'atualizados_github'): void {
    this.visao.set(v);
    this.agrupar.set(false);
    this.limite.set(200);
    if (!this.catalogo().length) this.carregarCatalogo();
  }
  fEquipe = signal('');
  fBusca = signal('');
  fPasta = signal('');
  /** Pasta atual EXATA do repo (rel). Vazio = todas. */
  fPastaExata = signal('');
  agrupar = signal(false);
  agruparPor = signal<'equipe' | 'pasta'>('equipe');
  confirmandoAuto = signal(false);
  limite = signal(200);
  abertas = signal<Set<string>>(new Set());

  cont = computed(() => {
    const c = this.catalogo();
    return {
      todos: c.length,
      clonados: c.filter((r) => r.clonado).length,
      clonadosSemIndice: c.filter((r) => r.clonado && !r.indexadoEm).length,
      indexados: c.filter((r) => r.indexadoEm).length,
      naoClonados: c.filter((r) => !r.clonado).length,
      desatualizados: c.filter((r) => r.desatualizado).length,
      atualizadosGithub: c.filter((r) => r.atrasadoNoGitHub).length,
      pedidos: c.filter((r) => r.pedido).length,
    };
  });

  /** Regra da visao escolhida no 1o filtro (Nao clonados, Clonados, ...). */
  private naVisao(r: any, v: string): boolean {
    if (v === 'clonados' && !r.clonado) return false;
    if (v === 'clonados_sem_indice' && !(r.clonado && !r.indexadoEm)) return false;
    if (v === 'indexados' && !r.indexadoEm) return false;
    if (v === 'nao_clonados' && r.clonado) return false;
    if (v === 'desatualizados' && !r.desatualizado) return false;
    if (v === 'atualizados_github' && !r.atrasadoNoGitHub) return false;
    if (v === 'pedidos' && !r.pedido) return false;
    return true;
  }

  /**
   * Equipes que TEM repositorio na visao atual (e na busca por texto), com a quantidade.
   * Responde ao 1o filtro: em "Nao clonados", equipe ja toda clonada nao aparece (pedido do Evan 10/11).
   */
  equipes = computed(() => {
    const v = this.visao();
    const b = normalizar(this.fBusca());
    const qtd = new Map<string, number>();
    for (const r of this.catalogo()) {
      if (!this.naVisao(r, v)) continue;
      if (b && !normalizar(`${r.repo} ${r.descricao}`).includes(b)) continue;
      for (const e of r.equipes as string[]) qtd.set(e, (qtd.get(e) ?? 0) + 1);
    }
    return [...qtd.entries()]
      .map(([nome, n]) => ({ nome, n }))
      .sort((a, b2) => b2.n - a.n || a.nome.localeCompare(b2.nome));
  });

  /** Sugestoes do campo de equipe: so as que contem o que ja foi digitado (max 50). */
  equipesSugeridas = computed(() => {
    const t = normalizar(this.fEquipe());
    return (t ? this.equipes().filter((e) => normalizar(e.nome).includes(t)) : this.equipes()).slice(0, 50);
  });

  filtrados = computed(() => {
    const v = this.visao();
    const eq = normalizar(this.fEquipe());
    const b = normalizar(this.fBusca());
    const fp = normalizar(this.fPasta());
    const fpe = this.fPastaExata();
    return this.catalogo().filter((r) => {
      if (!this.naVisao(r, v)) return false;
      if (fpe && (r.pasta || '') !== fpe) return false;
      // Busca aproximada (como ILIKE '%texto%'): ignora maiusculas e acentos.
      if (eq && !(r.equipes as string[]).some((e) => normalizar(e).includes(eq))) return false;
      if (b && !normalizar(`${r.repo} ${r.descricao}`).includes(b)) return false;
      // Pasta: casa o caminho real do clone (produto/modulo/...); nao clonado nao tem pasta.
      if (fp && !normalizar(r.pasta || '').includes(fp)) return false;
      return true;
    });
  });

  /** Agrupamento por equipe (repo em varias equipes aparece em cada uma; sem equipe = "Sem equipe"). */
  grupos = computed(() => {
    const m = new Map<string, any[]>();
    const porPasta = this.agruparPor() === 'pasta';
    for (const r of this.filtrados()) {
      const eqs: string[] = porPasta
        ? [r.clonado ? this.rotuloPasta(r.pasta || r.grupo) : '(não clonado)']
        : r.equipes.length ? r.equipes : ['(sem equipe)'];
      for (const e of eqs) {
        if (!porPasta && this.fEquipe() && !normalizar(e).includes(normalizar(this.fEquipe()))) continue;
        const l = m.get(e) ?? [];
        l.push(r);
        m.set(e, l);
      }
    }
    return [...m.entries()]
      .map(([equipe, repos]) => ({
        equipe,
        repos,
        clonados: repos.filter((r) => r.clonado).length,
        indexados: repos.filter((r) => r.indexadoEm).length,
      }))
      .sort((a, b) => a.equipe.localeCompare(b.equipe));
  });

  alternarEquipe(equipe: string, aberta: boolean): void {
    const s = new Set(this.abertas());
    if (aberta) s.add(equipe);
    else s.delete(equipe);
    this.abertas.set(s);
  }

  // ---------------- Selecao e pedidos (clonar / atualizar / reindexar) ----------------
  marcados = signal<Set<string>>(new Set());
  /** Todas as pastas de estrutura (produto > modulo > ...), na ordem da arvore, vindas do servidor. */
  pastasCat = signal<PastaEstrutura[]>([]);
  private pastaEscolhida = signal<Record<string, string>>({});
  enviando = signal(false);

  limparSelecao(): void {
    this.marcados.set(new Set());
  }

  marcar(repo: string, sim: boolean): void {
    const s = new Set(this.marcados());
    if (sim) s.add(repo);
    else s.delete(repo);
    this.marcados.set(s);
  }

  todosVisiveisMarcados = computed(() => {
    const vis = this.filtrados().slice(0, this.limite());
    return vis.length > 0 && vis.every((r) => this.marcados().has(r.repo));
  });

  marcarVisiveis(sim: boolean): void {
    const s = new Set(this.marcados());
    for (const r of this.filtrados().slice(0, this.limite())) {
      if (sim) s.add(r.repo);
      else s.delete(r.repo);
    }
    this.marcados.set(s);
  }

  /** Pasta (rel) de destino do clone: a escolhida na lista ou a sugerida pelo Hub (so se existir na arvore). */
  pastaDe(r: any): string {
    const existe = (rel: string) => this.pastasCat().some((p) => p.rel === rel);
    const esc = this.pastaEscolhida()[r.repo];
    if (esc && existe(esc)) return esc;
    const sug = r.pastaSugerida || r.grupoSugerido;
    return existe(sug) ? sug : (this.pastasCat()[0]?.rel ?? '');
  }

  /** Pasta de destino de uma sugestao "Voce quis dizer" (repo ainda sem linha propria na tela). */
  pastaSug(repo: string): string {
    const linha = this.catalogo().find((r) => normalizar(r.repo) === normalizar(repo));
    return this.pastaDe(linha ?? { repo });
  }

  escolherPasta(repo: string, rel: string): void {
    this.pastaEscolhida.set({ ...this.pastaEscolhida(), [repo]: rel });
  }

  /** "Gestao de pessoas HCM X/Folha X" -> "Gestao de pessoas HCM X > Folha X". */
  rotuloPasta(rel: string | null | undefined): string {
    return (rel || '').split('/').join(' > ');
  }

  alternarAuto(pausar: boolean): void {
    this.ocupado.set(true);
    const motivo = pausar ? 'Pausada pela tela do Índice' : undefined;
    this.api.indiceAutoAlternar(this.segredo, pausar, motivo).subscribe({
      next: (r) => {
        this.ocupado.set(false);
        this.confirmandoAuto.set(false);
        this.msg.set(r.pausada ? 'Indexação automática pausada.' : 'Indexação automática retomada (volta no próximo ciclo de 15 min).');
        this.carregar();
      },
      error: (e) => {
        this.ocupado.set(false);
        this.confirmandoAuto.set(false);
        this.erro.set(e?.error?.erro || 'Não consegui alterar a indexação automática.');
      },
    });
  }

  /** Separa os selecionados pelo que da para fazer com cada um. */
  sel = computed(() => {
    const porNome = new Map(this.catalogo().map((r) => [r.repo, r]));
    const linhas = [...this.marcados()].map((n) => porNome.get(n)).filter(Boolean);
    return {
      clonar: linhas.filter((r) => !r.clonado && !r.arquivado),
      atualizar: linhas.filter((r) => r.clonado),
      reindexar: linhas.filter((r) => r.clonado),
      mover: linhas.filter((r) => r.clonado),
    };
  });

  /** Acao aguardando confirmacao na propria barra (substitui a janela do navegador). */
  confirmando = signal<'clonar' | 'atualizar' | 'reindexar' | 'mover' | null>(null);

  // ---------------- Mover para pasta ----------------
  moverPasso = signal<'destino' | 'confirmar'>('destino');
  destinoMover = signal('');
  novaPasta = signal('');
  resultadoMover = signal<ResultadoMover[] | null>(null);
  /** Marcado por padrao: pausa a indexacao automatica antes do mover (so se ela estiver ativa). */
  pausarAntes = signal(true);
  autoAtiva = computed(() => this.s()?.indexacaoAuto?.pausada === false);

  pedirConfirmacao(acao: 'clonar' | 'atualizar' | 'reindexar' | 'mover'): void {
    this.msg.set(null);
    this.erro.set(null);
    if (acao === 'mover') {
      this.moverPasso.set('destino');
      this.destinoMover.set('');
      this.novaPasta.set('');
      this.pausarAntes.set(true);
    }
    this.confirmando.set(acao);
  }

  cancelarMover(): void {
    this.confirmando.set(null);
    this.moverPasso.set('destino');
  }

  /** Cria a subpasta dentro do destino escolhido e ja a seleciona como destino. */
  criarNovaPasta(): void {
    const pai = this.destinoMover();
    const nome = this.novaPasta().trim();
    if (!pai || !nome) return;
    this.enviando.set(true);
    this.erro.set(null);
    this.api.indiceNovaPasta(this.segredo, pai, nome).subscribe({
      next: (r) => {
        this.api.indiceEstrutura(this.segredo).subscribe({
          next: (e) => {
            this.enviando.set(false);
            this.pastasCat.set(e.pastas || []);
            this.destinoMover.set(r.rel);
            this.novaPasta.set('');
            this.msg.set(`Pasta criada: ${this.rotuloPasta(r.rel)}.`);
          },
          error: () => {
            this.enviando.set(false);
            this.erro.set('A pasta foi criada, mas não consegui recarregar a lista. Use "Atualizar lista".');
          },
        });
      },
      error: (e) => {
        this.enviando.set(false);
        this.erro.set(e?.error?.erro || 'Não consegui criar a pasta.');
      },
    });
  }

  moverSelecionados(): void {
    const alvo = this.sel().mover;
    const destino = this.destinoMover();
    if (!alvo.length || !destino) return;
    this.enviando.set(true);
    this.erro.set(null);
    if (this.autoAtiva() && this.pausarAntes()) {
      // Pausa ANTES de mover. Se a pausa falhar, nada e movido.
      this.api.indiceAutoAlternar(this.segredo, true, 'Reorganizacao de pastas - reindexar no final').subscribe({
        next: () => this.executarMover(alvo, destino),
        error: (e) => {
          this.enviando.set(false);
          this.erro.set((e?.error?.erro || 'Não consegui pausar a indexação automática.') + ' Nada foi movido.');
        },
      });
      return;
    }
    this.executarMover(alvo, destino);
  }

  private executarMover(alvo: any[], destino: string): void {
    this.api.indiceMover(this.segredo, alvo.map((r: any) => r.repo), destino).subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.confirmando.set(null);
        this.moverPasso.set('destino');
        this.resultadoMover.set(r.resultados);
        this.msg.set(`${r.movidos} movido(s), ${r.erros} com erro, ${r.ignorados} já estavam lá. ${r.aviso}`);
        const ok = new Set(r.resultados.filter((x) => x.status === 'ok').map((x) => x.repo.toLowerCase()));
        this.marcados.set(new Set([...this.marcados()].filter((n) => !ok.has(n.toLowerCase()))));
        this.carregarCatalogo();
        this.carregar(); // atualiza o estado da indexacao automatica (pode ter sido pausada antes do mover)
        this.api.indiceEstrutura(this.segredo).subscribe({ next: (e) => this.pastasCat.set(e.pastas || []), error: () => {} });
      },
      error: (e) => {
        this.enviando.set(false);
        this.confirmando.set(null);
        this.moverPasso.set('destino');
        this.erro.set(e?.error?.erro || 'Não consegui mover os repositórios.');
      },
    });
  }

  /** O que vai acontecer, em linguagem simples, antes de confirmar. */
  textoConfirmacao = computed(() => {
    const a = this.confirmando();
    const n = a ? this.sel()[a].length : 0;
    if (a === 'mover') {
      return {
        titulo: `Mover ${n} repositorio(s) para ${this.rotuloPasta(this.destinoMover())}? O indice desses repos so volta na reindexacao final.`,
        detalhe: 'Nada é copiado nem apagado: a pasta é apenas renomeada/movida. Se algum repositório estiver aberto em editor ou terminal, feche antes.',
      };
    }
    if (a === 'clonar') {
      const grupos = [...new Set(this.sel().clonar.map((r: any) => this.rotuloPasta(this.pastaDe(r))))].join('; ');
      return {
        titulo: `Clonar ${n} repositório(s) e indexar`,
        detalhe: `A tarefa da sua conta começa AGORA a baixar os repositórios do GitHub para a VM (pasta: ${grupos}); precisa que você esteja logado na VM. Cada um é indexado pelo Hub assim que termina (se a indexação automática estiver ativa). Acompanhe no quadro "Downloads pela sua conta" e na coluna Situação.`,
      };
    }
    if (a === 'atualizar') {
      return {
        titulo: `Baixar a atualização do GitHub de ${n} repositório(s)`,
        detalhe: `A tarefa da sua conta começa AGORA a baixar o código novo (git pull); precisa que você esteja logado na VM. Leva ~10 s por repositório (${n} ≈ ${Math.max(1, Math.round((n * 10) / 60))} min). Nada local é descartado: repositório com alteração local é pulado e aparece como erro. Cada um é reindexado pelo Hub assim que termina.`,
      };
    }
    return {
      titulo: `Forçar a reindexação de ${n} repositório(s)`,
      detalhe:
        'O Hub refaz o índice agora, na frente da fila (cerca de 15 s a 4 min por repositório). Raramente necessário: depois de baixar uma atualização, o Hub já reindexa sozinho.' +
        (this.s()?.indexacaoAuto?.pausada
          ? ' A indexação automática está PAUSADA (reorganização de pastas): esta reindexação manual roda mesmo assim, e o índice antigo dos repositórios que mudaram de pasta continua órfão até a reindexação final.'
          : ''),
    };
  });

  confirmar(): void {
    const a = this.confirmando();
    if (a === 'mover') this.moverSelecionados();
    else if (a) this.solicitar(a);
  }

  /** Marca TODOS os repos da visao atual (nao so as linhas visiveis na pagina). */
  selecionarTodosFiltrados(): void {
    this.marcados.set(new Set(this.filtrados().map((r) => r.repo)));
  }

  solicitar(acao: 'clonar' | 'atualizar' | 'reindexar'): void {
    // Lista ja filtrada pelo tipo: 'mover' tem fluxo proprio (moverSelecionados).
    const alvo = this.sel()[acao];
    if (!alvo.length) return;
    this.enviando.set(true);
    const itens = alvo.map((r: any) => ({ acao, repo: r.repo, pasta: acao === 'clonar' ? this.pastaDe(r) : undefined }));
    this.api.indiceSolicitar(this.segredo, itens).subscribe({
      next: (res) => {
        this.enviando.set(false);
        this.confirmando.set(null);
        this.msg.set('✔ ' + res.mensagem + (res.aviso ? ` ${res.aviso}` : '') + (res.recusados?.length ? ` Recusados: ${res.recusados.join('; ')}` : ''));
        this.marcados.set(new Set());
        this.carregarCatalogo();
      },
      error: (e) => {
        this.enviando.set(false);
        this.confirmando.set(null);
        this.erro.set(e?.error?.erro || 'Não consegui registrar o pedido.');
      },
    });
  }

  situacaoRepo(r: any): { texto: string; classe: string } {
    const p = r.pedido;
    if (p && p.status === 'ok' && p.pendenteDuplicado) return { texto: 'Atualizado (pedido repetido ainda na fila)', classe: 'indexado' };
    if (p && p.status === 'solicitado') return { texto: `${p.acao === 'clonar' ? 'Clone' : 'Atualização'} solicitado(a) — aguardando sua tarefa`, classe: 'aguardando_clone' };
    if (p && p.status === 'erro' && Date.now() - new Date(p.quando || 0).getTime() < 86_400_000) return { texto: `Pedido falhou: ${p.detalhe || ''}`, classe: 'nao_existe_no_github' };
    if (r.naFila) return { texto: 'Na fila de indexação', classe: 'indexando' };
    if (r.atrasadoNoGitHub) return { texto: 'Tem atualização no GitHub para baixar', classe: 'aguardando_clone' };
    if (r.desatualizado) return { texto: 'Indexado (desatualizado)', classe: 'aguardando_clone' };
    if (r.indexadoEm) return { texto: 'Indexado', classe: 'indexado' };
    if (r.clonado) return { texto: 'Clonado, sem índice', classe: 'clonado_aguardando_indice' };
    if (r.arquivado) return { texto: 'Arquivado no GitHub', classe: 'nao_existe_no_github' };
    return { texto: 'Não clonado', classe: 'nao_clonado' };
  }

  /** Hora da ultima carga da lista (mostrada ao lado de "Atualizar lista"). */
  listaAtualizadaEm = signal<string | null>(null);
  private assinaturaLista = '';
  private ultimaCargaListaMs = 0;
  private cargaListaEmCurso = false;

  /**
   * Lista ja aberta: recarrega sozinha (em silencio) quando o progresso dos downloads muda
   * (resultado novo / pendentes / atualizacoes no GitHub / fila), no maximo 1 vez a cada 30 s.
   * Lista nunca aberta continua sob demanda.
   */
  private recarregarListaSeMudou(st: any): void {
    const assinatura = [st?.downloads?.ultimoResultadoEm, st?.downloads?.pendentes, st?.alertas?.atualizadosNoGitHub, st?.naFila].join('|');
    const mudou = assinatura !== this.assinaturaLista;
    this.assinaturaLista = assinatura;
    if (!mudou || !this.catalogo().length || this.cargaListaEmCurso) return;
    if (Date.now() - this.ultimaCargaListaMs < 30_000) {
      this.assinaturaLista = ''; // tenta de novo no proximo ciclo (a mudanca nao se perde)
      return;
    }
    this.carregarCatalogo(true);
  }

  carregarCatalogo(silencioso = false): void {
    if (!silencioso) this.carregandoCat.set(true);
    this.cargaListaEmCurso = true;
    this.api.indiceCatalogo(this.segredo).subscribe({
      next: (r) => {
        this.catalogo.set(r.linhas || []);
        this.geradoEquipesEm.set(r.geradoEquipesEm);
        if (r.pastas?.length) this.pastasCat.set(r.pastas);
        this.ultimaCargaListaMs = Date.now();
        this.listaAtualizadaEm.set(new Date().toLocaleTimeString('pt-BR'));
        this.cargaListaEmCurso = false;
        this.carregandoCat.set(false);
      },
      error: () => {
        if (!silencioso) this.erro.set('Não consegui carregar a lista de repositórios.');
        this.cargaListaEmCurso = false;
        this.carregandoCat.set(false);
      },
    });
  }

  nomesErros(lista: { repo: string }[] | undefined): string {
    return (lista || []).map((e) => e.repo).join(', ');
  }

  rotuloSituacao(s: string): string {
    switch (s) {
      case 'indexado': return 'Indexado';
      case 'indexando': return 'Na fila de indexação';
      case 'clonado_aguardando_indice': return 'Clonado, aguardando índice';
      case 'aguardando_clone': return 'Aguardando clone';
      case 'nao_existe_no_github': return 'Não existe no GitHub';
      default: return s;
    }
  }

  private carregarPedidos(): void {
    this.api.indicePedidos(this.segredo).subscribe({
      next: (r) => {
        this.pedidos.set(r.pedidos || []);
        this.informativos.set(r.informativos || []);
        this.lacunas.set(r.lacunas || []);
      },
      error: () => { /* status ja mostra o erro de acesso */ },
    });
  }

  /** Descarta o pedido (so acrescenta registro; o log de eventos nunca e alterado). */
  descartarPedido(p: any): void {
    if (!window.confirm(`Descartar o pedido “${p.pedido}”?\nIsso só acrescenta um registro (nada é apagado). Se o agente pedir esse nome de novo e ele existir ou tiver sugestão, o pedido reaparece.`)) return;
    this.api.indicePedidoDescartar(this.segredo, p.pedido, 'Descartado pela tela.').subscribe({
      next: () => {
        this.pedidos.update((l) => l.filter((x) => x.pedido !== p.pedido));
        this.informativos.update((l) => l.filter((x) => x.pedido !== p.pedido));
        this.msg.set(`Pedido “${p.pedido}” descartado.`);
        setTimeout(() => this.msg.set(null), 3000);
        this.carregar();
      },
      error: (e) => this.erro.set(e?.error?.erro || 'Não consegui descartar o pedido.'),
    });
  }

  /** "Você quis dizer": clona a sugestao pelo fluxo de sempre (pasta sugerida pelo Hub) e encerra o pedido original. */
  clonarSugestao(p: any, repo: string): void {
    const pasta = this.pastaSug(repo);
    if (!pasta) { this.erro.set('A lista de pastas ainda não carregou. Tente de novo em instantes.'); return; }
    if (!window.confirm(`Clonar e indexar “${repo}” na pasta “${this.rotuloPasta(pasta)}”?\nA tarefa da sua conta baixa o repositório do GitHub (precisa estar logado na VM) e o Hub indexa em seguida. O pedido “${p.pedido}” sai desta lista.`)) return;
    this.enviando.set(true);
    this.api.indiceSolicitar(this.segredo, [{ acao: 'clonar', repo, pasta }]).subscribe({
      next: (res) => {
        this.enviando.set(false);
        if (res.recusados?.length) {
          this.erro.set(`Não foi possível: ${res.recusados.join('; ')}`);
          return;
        }
        this.msg.set('✔ ' + res.mensagem);
        this.api.indicePedidoDescartar(this.segredo, p.pedido, `Clonou a sugestao ${repo}.`).subscribe({
          next: () => this.carregar(),
          error: () => this.carregar(),
        });
      },
      error: (e) => {
        this.enviando.set(false);
        this.erro.set(e?.error?.erro || 'Não consegui registrar o pedido de clone.');
      },
    });
  }

  /** Copia o ID do caso (copiarTexto tem fallback para HTTP; nunca navigator.clipboard). */
  async copiarCaso(id: string): Promise<void> {
    const ok = await copiarTexto(id);
    this.msg.set(ok ? `ID ${id} copiado. Cole na busca do Monitor.` : 'Não consegui copiar o ID.');
    setTimeout(() => this.msg.set(null), 3000);
  }

  /** Marca a lacuna como tratada (so acrescenta registro no log; nada e apagado). */
  marcarTratada(id: string): void {
    if (!window.confirm(`Marcar a lacuna do caso ${id} como tratada?\nIsso só acrescenta um registro no log (nada é apagado).`)) return;
    this.api.indiceLacunaTratar(this.segredo, id).subscribe({
      next: () => {
        this.lacunas.update((l) => l.filter((x) => x.id !== id));
        this.msg.set(`Lacuna do caso ${id} marcada como tratada.`);
        setTimeout(() => this.msg.set(null), 3000);
        this.carregarPedidos();
      },
      error: () => this.erro.set('Não consegui marcar a lacuna como tratada.'),
    });
  }

  ngOnInit(): void {
    this.carregar();
    // Arvore de pastas (seletor de destino do clone e "Voce quis dizer"), sem depender do catalogo.
    if (this.segredo) {
      this.api.indiceEstrutura(this.segredo).subscribe({
        next: (e) => this.pastasCat.set(e.pastas || []),
        error: () => { /* o catalogo tambem traz as pastas */ },
      });
    }
    this.timer = setInterval(() => this.carregar(), 10_000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  carregar(): void {
    if (!this.segredo) return;
    // Pedidos mudam pouco: atualiza a cada 30s (1 em cada 3 ciclos de 10s).
    if (this.ciclos++ % 3 === 0) this.carregarPedidos();
    this.api.indiceStatus(this.segredo).subscribe({
      next: (st) => {
        this.s.set(st);
        this.rodando.set(!!st.rodando);
        this.pct.set(st.reposNoDisco ? Math.round((st.reposComIndice / st.reposNoDisco) * 100) : 0);
        this.erro.set(null);
        this.recarregarListaSeMudou(st);
      },
      error: (e) => this.erro.set(e?.status === 401 ? 'Segredo de admin inválido.' : 'Não consegui ler o status do índice.'),
    });
  }

  indexar(): void {
    this.ocupado.set(true);
    this.msg.set(null);
    this.api.indiceReindexar(this.segredo, {}).subscribe({
      next: (r) => {
        this.msg.set(r?.mensagem || 'Indexação iniciada.');
        this.ocupado.set(false);
        this.carregar();
      },
      error: (e) => {
        this.erro.set(e?.error?.erro || 'Não consegui iniciar a indexação.');
        this.ocupado.set(false);
      },
    });
  }

  parar(): void {
    this.ocupado.set(true);
    this.api.indiceParar(this.segredo).subscribe({
      next: (r) => {
        this.msg.set(r?.mensagem || 'Pedido de parada enviado.');
        this.ocupado.set(false);
        this.carregar();
      },
      error: () => {
        this.erro.set('Não consegui pedir a parada.');
        this.ocupado.set(false);
      },
    });
  }

  hora(iso?: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR');
  }
}
