# Verificacao - Criador de Tarefas no template novo (12/11/2026)

Iteracao: 1a (nao existia review.json). Nenhum servico reiniciado, nenhuma analise com IA disparada, `.env` nao lido.

## O que rodou e resultado

| # | Comando (em `P = ...\Produto Hub Especialistas IA`) | Resultado |
|---|---|---|
| a | `cd app\api; npx tsc -p tsconfig.json` (antes tambem `--noEmit` apos itens 1-4) | exit 0, sem erros |
| b | `cd app\web; npm run build` (ng build) | exit 0, "Application bundle generation complete"; unico aviso: budget do `chat.scss` (esperado) |
| c | `cd app\api; npx tsx tmp\teste-criador-template.ts` (script temporario, sem IA/API/.env) | exit 0, **17 verificacoes OK** |

## O que o script (c) conferiu

- `normalizarTipo`: incidente, erro, servico, documentacao, incidente_duvida, lixo, undefined.
- `validarTarefa`: incidente completo => nota 100, adequado, 0 pendencias; JSON vazio => obrigatorias (artefato, impacto, passos, resultadoEsperado, resultadoObtido, ambiente, cliente, simulacao.realizada) + nao obrigatorias (severidade, etc.), 10 a 15 itens em "O que falta"; so pendencias nao obrigatorias => continua "adequado"; formato ANTIGO (resultadoAtual, contexto, simulacao.conclusao, secao resultadoAtual) migrado; simulacao `nao` exige motivo; Documentacao zera campos de incidente e so cobra artefato + descricao.
- Credencial mascarada (`••••••`), "Nao informado" vira vazio, "Vou publicar..." removido.
- Imagem com secao invalida => `evidencias`; numero inexistente descartado; Documentacao => `resultadoObtido` (ou `artefatos`).
- Template (texto e HTML) para `incidente`, `erro`, `servico` e `documentacao`:
  - ordem EXATA dos titulos do template (indices crescentes) nos dois formatos;
  - cada titulo `[######### ... #########]` em `<p><strong>`; sem `<h*>`, sem `##` de Markdown;
  - sem emoji (`\p{Extended_Pictographic}`), sem "IMAGEM", sem "OCR" (legenda "(lido por OCR)" removida);
  - `<img>` dentro da secao certa (erro em Resultado obtido, F12 em ARTEFATOS; Documentacao em DESCRICAO DO PROBLEMA);
  - `<script>` escapado; "Tipo" e "-Aberto por" presentes; campos vazios => `(pendente)`;
  - Cliente `NOME /codigo/` sem CNPJ (em "-Tenant do cliente: tenant (Cliente: NOME /codigo/)");
  - `( ) / (X)` de Ambiente e Frequencia; "Outro: texto"; Integracao vazia => "Nao se aplica.";
  - Servico = mesmo esqueleto de Incidente, so muda `Tipo: Serviço`;
  - Documentacao: opcionais vazias (NOVA DOC, SOLUCAO, ORIGEM) omitidas.
- Prompt (`montarPromptTarefa`) para os 4 tipos: contrato novo, regras 12, 13 e 14 presentes, sem `resultadoAtual`/`usuarioPerfil`, campos `contorno`, `tenantInterno` e `Modulo` injetados.
  Tamanho: incidente 7393 (antes 6875, +7,5%), erro 7383, servico 7389, documentacao 7178 (antes 6642, +8,1%). Dentro do limite de +10%.

## Amostra (texto simples, Incidente completo)

Gerada pelo script e conferida: cabecalho `[######### USE QUANDO FOR INCIDENTE/ERRO ##########]`, `Tipo: Incidente` e as 9 secoes na ordem do template, cada campo como `-Rotulo: valor`, passos como `1. 2. 3.`.

## Nao verificado

- Colagem real no Azure (HTML com titulos em negrito e prints): depende do Evan.
- Execucao ponta a ponta com IA (modelo pode devolver JSON fora do contrato; ha migracao dos nomes antigos, mas nao foi exercitado com resposta real).
- Aparencia da tela (toggle, aviso de Servico): so compilou; nao foi aberta no navegador.
- Back NAO reiniciado: o `dist` foi regenerado pelo `tsc`, mas o servico HubAPI segue com o codigo antigo ate o restart (item 10 do plano, depende de aval do Evan).

## Arquivos temporarios

`app\api\tmp\medir-prompt.ts`, `app\api\tmp\teste-criador-template.ts` e `app\api\tmp\saida-teste.txt`: removidos apos a verificacao (a pasta `tmp` e o conteudo anterior, `backup-agentes-*`, `imagens`, `tesseract-cache`, nao foram tocados).
