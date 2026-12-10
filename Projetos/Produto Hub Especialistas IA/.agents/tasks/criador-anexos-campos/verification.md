# Verificação: Criador de Tarefas, anexos em todos os agentes e campos do template

## Builds (rodados no fim)
- `app\api`: `tsc -p tsconfig.json` (o que o `npm run build` executa) terminou com exit 0. O `npm run build` direto travou no terminal desta sessão (sem saída por 5 min). Rodei o `tsc` do projeto via node e deu certo.
- `app\web`: `npx ng build` exit 0. Só avisos de orçamento de CSS (`tarefa.scss` 117 bytes acima; `chat.scss` já estava acima do limite).
- `app\api\tmp` só tem `backup-agentes-20261111`, `imagens` (vazia) e `tesseract-cache`. Não há script descartável nem `.tmp/.bak/.orig` no projeto.

## O que foi feito
1. **Campo Prints removido do Criador.** Era a seção "4. Prints" (obrigatória) de `tarefa.html`. Saiu da tela, da validação (`faltando`, `OBRIGATORIOS_INCIDENTE`, `podeGerar`) e do back (`faltandoEntradaIncidente`, `/tarefa/gerar`). Imagens ainda entram pelo PDF do ticket e pelo campo de anexos.
2. **Mais anexos em todos os agentes** (criador, curadoria, agente, chat/investigador).
   - Campo único `anexos` (até 10 arquivos) em todas as rotas. Tipos: txt, md, csv, log, json, har, pdf, docx, xlsx, png, jpg. `.doc`/`.xls` antigos e outros formatos são recusados com 400 em português.
   - Back novo: `services/upload.ts`, `services/anexos.ts`, `services/zip-leve.ts`. Extração sem IA e sem crédito. Texto truncado por anexo e no total, com marcador visível, e credenciais mascaradas. O `.har` passa por `lerHar` (sem headers, cookies ou valores).
   - Front novo: `shared/anexos-caso` (substitui `imagens-caso`, removido). O chat deixou de descartar em silêncio os anexos além do primeiro.
3. **Campos do template no Criador.** Foram adicionados os campos que o template exige e a tela não oferecia, para Incidente/Erro, Serviço e Documentação. Entre eles: artefato, passos, resultado esperado/obtido, severidade, frequência, navegador, simulação (realizada Sim/Não, motivo), origem do problema, serviço solicitado e impacto por categoria. Eles chegam à IA como "campos informados pelo analista" e completam o rascunho quando a IA deixa vazio.

## Decisões
- "Campo print no final" = seção 4 "Prints". O bloco de prints inline do texto copiado não foi mexido.
- O checkbox "Enviar imagens ao agente (leitura visual)" saiu **só do Criador**. Segue nas telas agente e curadoria. No Criador fica só o OCR local.
- Obrigatório = o que o template marca como "(Obrigatório)". O resto é opcional e, se vazio, aparece em "O que falta". Passos e resultados seguem opcionais na tela, porque a IA os extrai do ticket.
- Dependência nova: **nenhuma**. docx e xlsx são lidos por leitor de ZIP próprio (`node:zlib`) com defesa contra zip-bomb. Se ele se mostrar frágil, o plano previa `jszip` como alternativa.

## Dúvidas abertas
- **Severidade:** o template não lista os valores válidos. A tela usa texto livre curto, sem opções inventadas.
- **Módulo em Serviço:** a tela pede Módulo, mas o template de Serviço não tem. Não removi sem confirmação.
- **Template original de Serviço:** não existe em `Agentes\Criador Tarefas\referencia\`. A estrutura veio da seção 35 do steering e do código. Vale o Evan conferir com o template oficial.

## Apontamentos do review (todos de baixa gravidade, veredito APPROVED)
- Em continuação de conversa (inclusive etapa 2 do investigador) os anexos novos são lidos mas não entram na análise, e a tela não avisa.
- Em Documentação o `.har` ainda entra no prompt, embora a tela o esconda. Não confirmei que isso foi corrigido.
- Memória: multer em memória, até 60 MB por requisição. Com 5 execuções simultâneas o pico pode chegar a cerca de 300 MB. Se pesar, baixar `ANEXOS_MAX_MB_TOTAL` para 40 no `.env`.
- O working tree mistura mudanças fora deste pedido (indexação, catálogo, `.kiro`, outras tasks). Separar ao commitar.

## NÃO testado ao vivo
- Sem deploy e sem IA. Nenhuma análise real foi feita.
- Não foi verificado se o modelo usa bem os anexos e os campos informados.
- Não foi testado no navegador o Ctrl+V de print, o envio de docx/xlsx/har reais, nem o fluxo assíncrono da fila com anexos.
- Não foi feito commit.

## Para aplicar (Evan)
Nada disto está no ar. É preciso build + restart do HubAPI pela rotina da seção 20:
1. `npm run build` em `app\api` e `npx ng build` em `app\web` (o front não para nada).
2. `scripts\hub-admin.ps1 -Acao parar-fila` e esperar `rodando=false`.
3. Conferir `Get-Process kiro-cli`, depois `Restart-Service HubAPI` e validar `/api/health`. A verificação automática retoma a fila em cerca de 2 min.
4. Teste sem IA: `scripts\hub-admin.ps1 -Acao teste-fila` (202, depois 400 "Anexe o ticket").
