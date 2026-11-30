# Botões "Atualizar" do Monitor de execuções — investigação (somente leitura)

## Resposta resumida

Os botões **funcionam** (handler ligado, API responde 200 — confirmado pelo F12 do Evan). O problema é que **o clique não produz nenhuma mudança visível**, por três motivos de código/UX:

1. **A linha do tempo do caso selecionado nunca é recarregada pelo botão.** `recarregar()` só busca `/monitor/dados` (lista + contadores). Os eventos do caso aberto (`eventos()`) só são atualizados por `abrir()`. Durante a reindexação o caso em foco é `indexacao`, cheio de `indexacao_ok`: a lista à direita fica parada.
2. **A lista/cartões não mudam de aparência durante a reindexação.** O caso `indexacao` nunca termina para o monitor (`STATUS_FIM` não inclui `indexacao_fim`), então fica "em andamento" sempre. A tabela só mostra caso/agente/status/modelo/tempo/créditos/início, nenhum campo muda a cada evento. Resposta nova = tela idêntica.
3. **Zero feedback**: sem "atualizado às HH:MM:SS", sem spinner, e `error: () => {}` engole falhas.

Não é: guard/401 (200 confirmado), ChangeDetection (app usa zone.js + signals, sem OnPush), lentidão do backend (logs pequenos), nem ETag/304 (o navegador trata o 304 de forma transparente e o Angular cria objeto novo a cada resposta).

Os dois botões chamam **o mesmo método** em lugares diferentes, mas fazem coisas diferentes (ver abaixo).

## Evidências

### (1) Handlers
- Barra de abas: `app/web/src/app/pages/admin-usuarios/admin-usuarios.html` linha 29 `(click)="recarregar()"` → `admin-usuarios.ts` `recarregar()` (linha ~73) → `carregarVisao()` → `GET /api/admin/visao`. **Não toca no monitor.** Na aba Monitor ele recarrega só a visão de Resumo/Usuários/Uso, invisível ali. Efetivamente é um botão sem efeito nessa aba.
- Cartões: `pages/monitor/monitor.html` linha 26 `(click)="recarregar()"` → `monitor.ts` `recarregar()` (linha 92) → `monitorDados()` → `GET /api/monitor/dados`; atualiza `contadores` e `casos` (signals). Ligação correta, método existe.
- Os dois são **redundantes na aba Monitor** e o da barra não é do monitor.

### (2) API / guard
- `monitor.ts` (api) `segredoConfere` (linha ~124) é independente do `ehAdmin` de `auth.ts`; a mudança do guard em `auth.ts` não afeta o monitor. Monitor montado em `server.ts` linha 66, antes do `criarRouter`.
- Confirmado pelo Evan: 200 OK, ~12 KB, rate limit com folga.
- `monitor.ts` front, `recarregar()` linha 92-101: `error: () => {}` engole erros sem feedback.

### (3) Por que a tela não muda
- `monitor.ts` front, `recarregar()` não chama `abrir(this.selecionado())`. Só o SSE faz isso (linha ~121), e a regex `status=(concluido|erro|timeout|recusado_ocupado|recebido|enviando_ao_agente|requisicao|pistas_codigo)` **não inclui `indexacao_ok`/`indexacao_*`** (gravados em `api/src/indexacao.ts` linhas 255, 274, 288). Logo, a linha do tempo de `indexacao` nunca se atualiza sozinha nem pelo botão.
- `api/src/monitor.ts`: `STATUS_FIM = {concluido, erro, recusado_ocupado}`; `indexacao_fim` não conta, então `indexacao` fica eternamente "em_andamento" e o contador não muda.
- Performance descartada: `app/api/logs/eventos.log` 0,17 MB; maior `casos/*.jsonl` 0,03 MB; 137 casos. A leitura síncrona (`readFileSync`) é barata hoje. (Risco futuro: o SSE relê o `eventos.log` inteiro a cada 1,5 s e a cada `watch`; vale tornar incremental se o arquivo crescer.)
- Change detection: `app.config.ts` usa `provideZoneChangeDetection`, `angular.json` tem polyfill `zone.js`, nenhum `changeDetection: OnPush` no projeto, estado todo em `signal`. Não é problema de redesenho.
- Sobre a "busca/filtro" que o Evan citou: **não existe campo de busca/filtro no `monitor.html`** (lido por inteiro). Ou é o campo/clique em outro lugar, ou o próprio clique numa linha (`abrir()`), que recarrega a linha do tempo, e isso é exatamente o que o botão Atualizar não faz. Isso reforça a causa 1. Não consegui confirmar qual controle ele usou.
- Menor: `entrar()` cria `setInterval` a cada chamada sem limpar o anterior (vaza timer se reentrar); polling de 8 s e SSE só recarregam dados novos (não sobrescrevem com estado antigo).

### Não verificado
- Não executei o front no navegador. Para confirmar: F12 > Network, clicar numa linha do caso `indexacao` (aparece `GET /api/monitor/caso/indexacao`), esperar novos `indexacao_ok` e clicar **Atualizar**: deve aparecer só `/monitor/dados`, nenhuma chamada a `/monitor/caso/indexacao`.

## Correção proposta (NÃO aplicada)

`app/web/src/app/pages/monitor/monitor.ts`:

```diff
+  /** Hora da ultima atualizacao bem-sucedida (feedback visual). */
+  atualizadoEm = signal<Date | null>(null);
+  carregando = signal(false);
+  erroAtualizar = signal<string | null>(null);
...
   recarregar(): void {
+    this.carregando.set(true);
+    this.erroAtualizar.set(null);
     this.api.monitorDados(this.segredo()).subscribe({
       next: (d) => {
         this.contadores.set(d.contadores);
         this.casos.set(d.casos);
+        this.atualizadoEm.set(new Date());
+        this.carregando.set(false);
+        const sel = this.selecionado();
+        if (sel) this.abrir(sel); // recarrega tambem a linha do tempo aberta
       },
-      error: () => {},
+      error: (e) => {
+        this.carregando.set(false);
+        this.erroAtualizar.set(e?.status === 401 ? 'Segredo invalido.' : 'Falha ao atualizar.');
+      },
     });
   }
```
No `entrar()`: `if (this.timer) clearInterval(this.timer);` antes do `setInterval`. Na regex do SSE, incluir `indexacao_\w+` (ou `indexacao`) para a linha do tempo da indexação atualizar ao vivo (cuidado: muitos eventos geram muitos GETs; usar debounce de ~1 s).

`monitor.html` (botão dos cartões):
```diff
-    <button class="btn-sec" (click)="recarregar()">Atualizar</button>
+    <button class="btn-sec" (click)="recarregar()" [disabled]="carregando()">{{ carregando() ? 'Atualizando…' : 'Atualizar' }}</button>
+    @if (atualizadoEm(); as t) { <span class="peq">Atualizado às {{ t.toLocaleTimeString('pt-BR') }}</span> }
+    @if (erroAtualizar()) { <span class="erro">{{ erroAtualizar() }}</span> }
```

`admin-usuarios.html` linha 29: esconder o botão da barra quando `aba() === 'monitor'` (`@if (aba() !== 'monitor') { ... }`), eliminando o botão redundante.

Opcional (backend `api/src/monitor.ts`): adicionar `indexacao_fim` a `STATUS_FIM` para o caso `indexacao` sair de "em andamento" ao terminar; e no front mostrar `c.eventos` e `c.ultimoTs` (já retornados em `ResumoCaso`) na tabela para o refresh ficar visível.

## Passos manuais
Após aplicar: `ng build` em `app/web` (nginx serve `dist/web/browser`). Mudança só no front: **não** precisa reiniciar o HubAPI. Se mexer em `api/src/monitor.ts`: `npm run build` + `Restart-Service HubAPI` (e **só depois** que a reindexação terminar, pois reiniciar interrompe `indexacao.ts`).
