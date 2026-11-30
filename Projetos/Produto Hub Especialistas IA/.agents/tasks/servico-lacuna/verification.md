# Verificação: template de Serviço (Parte A) + alerta de lacuna de código (Parte B)

Sem crédito de IA. Serviço NÃO foi reiniciado (nenhum `Restart-Service`). `review.json` não existia: implementação do zero.

## 1. Build do backend
`npx tsc -p tsconfig.json` em `app\api`: exit 0 (rodado após cada bloco e de novo após as últimas edições).

## 2. Build do front
`npm run build` em `app\web`: exit 0. Único aviso: budget do `chat.scss` (esperado).

## 3. Testes locais sem IA (script temporário `app\api\tmp\teste-sem-ia.mjs`, APAGADO depois, junto com `tmp\logs-teste`)
Usa `dist\` compilado e `LOG_DIR` temporário. Resultado: **16 testes OK, 0 falhas**.

Parte A (domínio e prompt):
- Serviço completo: score 100, status `adequado`, 0 pendências, ambiente/passos/severidade/simulação zerados, print forçado para `evidencias`.
- Serviço incompleto: obrigatórias na ordem `cliente, origemProblema, servicoSolicitado`; categorias de impacto vazias e evidências = não obrigatórias; "O que falta" sem itens de simulação/passos/severidade.
- Sem nenhum impacto: pendência obrigatória `impacto`. `impacto` vindo como objeto vira as 4 categorias.
- Incidente e Documentação inalterados (campos de Serviço vazios; pendências de simulação continuam).
- Prompt do Serviço: 2803 chars contra 7537 do Incidente; sem `"simulacao"`, sem exemplos, sem TODO/"em validacao", sem Ambiente/Contorno/Tenant interno.

Parte B (item 6 do plano):
- Texto do caso Moods: detecta (origem `padrao`), `analisado=[snr-hcm-moods-batch-backend]`, candidatos e candidatosFaltando = action-plan, sender e dpsi-config; trecho 1 linha, sem caminho local nem `vscode:`.
- Resposta totalmente confirmada (3 variações, incluindo "Lacunas: Nenhuma" e "Não confirmado: nenhum"): NÃO detecta.
- "Não foi possível confirmar na documentação oficial" (sem termo de código): NÃO detecta.
- Resposta com `REPO_NAO_ENCONTRADO`: NÃO detecta (tratada como hoje, sem duplicar).
- Linha `LACUNA_CODIGO`: origem `marca`; `removerLinhaLacuna` remove só a linha, é idempotente e não altera texto sem a linha; candidato `desconhecido` não gera candidatos.
- Escopo: `criador-tarefas`, extração de logs (etapa 1) e doc sem repo citado: não detecta; doc que cita `snr-*`: detecta.
- Resiliência a `undefined/null/número/objeto/vazio`: sem exceção. Segredo (`senha: ...`) e `C:\Users\...` nunca vão ao trecho.
- Ciclo: grava `lacuna_codigo` -> lista; auto-resolução quando os faltantes ficam prontos; sem faltante só some com `lacuna_tratada`; `tratar` é idempotente, rejeita id inexistente/`../x`; arquivo `lacunas.jsonl` guarda as 3 linhas (append-only).
- Prompt: `LACUNA_CODIGO` presente no bloco de código; ausente na curadoria (JSON) e no bloco de documentação.

## 4. NÃO verificado (declarado)
- Texto copiado/HTML do Serviço (`template-tarefa.ts`) e as telas (aba Índice, selo, Monitor, formulário do Serviço): só compilam; não há teste de UI no projeto. Validação visual fica com o Evan.
- Rotas HTTP (`/indice/pedidos`, `/indice/lacunas/:id/tratar`, `/indice/status`) e a ligação no adaptador (`registrarLacunaCodigo`) só foram checadas por compilação e pelo teste das funções puras; não subi a API isolada nem chamei IA.
- Qualidade real do modelo ao escrever a linha `LACUNA_CODIGO` e ao preencher o JSON do Serviço: depende de execução real.
- Varredura retroativa: não implementada (nenhum log grava o texto da resposta, só `chars`).

## 5. Arquivos alterados
API: `domain/tarefa.ts`, `services/prompt-tarefa.ts`, `routes.ts`, `services/guardrails.ts` (+3 linhas), `services/lacuna-codigo.ts` (novo), `adapters/kiro-cli-adapter.ts`, `indexacao.ts`, `monitor.ts`.
Web: `core/models.ts`, `core/hub-api.service.ts`, `pages/tarefa/{template-tarefa.ts,tarefa.ts,tarefa.html}`, `pages/indice/indice.ts`, `pages/monitor/monitor.ts`, `pages/admin-usuarios/admin-usuarios.{ts,html}`, `app.ts`, `app.html`.
Docs: `Agentes/Criador Tarefas/criador-tarefas.md`, `.kiro/steering/hub-kiro-cli-e-logs.md` (seção 35 ajustada, nova 36).
Não tocados: `.env`, Investigador de Logs, teto de 180 s, indexação.

## 6. Para aplicar (quando o Evan pedir)
`parar` fila -> esperar `rodando=false` -> `Restart-Service HubAPI` -> validar `/api/health`. O front já está compilado (nginx serve `dist\web\browser`).
