# Falhas dos casos 3a41c344, 21855e6f, 2b86af63, 7cae72cd, 24064047, 11f52543 (03/12/2026)

## Resumo

Todos os 6 casos são do agente `consulta-codigo` (card unificado `consulta-rotina-produto`, chat) e todos terminaram
em **timeout de 180 s** (`KIRO_TIMEOUT`). Nenhum foi erro de MCP, de anexo ou de permissão. Há duas causas:

- **Causa A (bug do Hub, corrigida): `project=` mal montado.** Casos 24064047, 7cae72cd e 2b86af63.
- **Causa B (orçamento de tempo, mitigada por prompt): a partida já consome cerca de 1 minuto.** Casos 3a41c344, 21855e6f
  e também A. Depois da partida, o agente pesquisa por mais 6 a 9 rodadas e é cortado enquanto escreve a resposta.
- 11f52543: caso já analisado em `caso-11f52543.md`. A partida levou 139 s, e a causa dessa demora **precisa verificação**.

## Causa por caso

| Caso | Usuária | Partida (enviando → 1º pensando) | Ferramentas | Desfecho / última ação | Causa |
|---|---|---|---|---|---|
| 24064047 | soares.ana | 47 s (+11 s OCR, +27 s pistas antes) | 14 | timeout escrevendo (2725 chars) | **A**: 3 `search_graph` com `project=...Painel-de-gestaosnr-hcm-backend` falharam em 30, 41 e 56 s. Depois, B |
| 7cae72cd | soares.ana | 52 s (+27 s pistas) | 16 | timeout pensando | **A**: 3 `search_graph` falharam em 18, 31 e 46 s. Depois, B |
| 2b86af63 | soares.ana | 63 s (+28 s pistas) | 13 | timeout | **A**: 2 falharam em 18 e 30 s, mais 1 com `project=x` (14 s) e `List Directory` em pasta inexistente `Gestao-de-pessoas-HCM-X-Painel-de-gestao` |
| 3a41c344 | luiza.dias | 57 s (+16 s pistas) | 18 | timeout escrevendo (5342 chars + 3876 de pensamento) | **B**: todas as ferramentas com 1 s ou menos, 9 rodadas, e a escrita começou aos 162 s |
| 21855e6f | luiza.dias | 55 s (+13 s pistas) | 22 | timeout escrevendo (6313 chars) | **B**: 22 chamadas (orçamento de 12 ignorado), 10 rodadas, e a escrita começou aos 156 s |
| 11f52543 | evan.marques | 139 s (+28 s pistas) | 6 | timeout | Partida anormal (139 s contra ~50 s nos demais). Ver `caso-11f52543.md`. **Precisa verificação** (logs internos do kiro-cli ilegíveis com a conta do Evan) |

Os horários de cada caso estão nos logs `app/api/logs/casos/<id>.jsonl`.

### Causa A: prefixo do `project=` sem o "-" final

- Nos casos 24064047, 7cae72cd e 2b86af63, o texto citava o "Painel de gestão". O `repos-alvo.ts` então listava a pasta
  citada como `project=<prefixo da pasta><repo>`.
- O prefixo vem de `nomeProjeto()` (`estrutura-repos.ts`), que **remove o "-" final** (`.replace(/-+$/, '')`). A linha
  saía assim: `project=C-Users-...-Painel-de-gestao<repo>`.
- O modelo copiou ao pé da letra e chamou `project=...-Painel-de-gestaosnr-hcm-backend`, que não existe. Cada uma dessas
  buscas falhou depois de 14 a 56 s (paralelas, mas cerca de 30 a 56 s de relógio perdidos por caso). Na rodada seguinte,
  ele acertou sozinho (`...Painel-de-gestao-snr-hcm-backend`, 0,5 a 7 s).
- **Correção** (`app/api/src/services/repos-alvo.ts`): a linha da pasta citada agora sai com o separador explícito e um
  exemplo pronto. Saída real, testada sem IA com `node` sobre o `dist` e o texto "Painel de gestao ... Painel RH":
  `(project=C-Users-...-Painel-de-gestao-<repo>, ex.: project=C-Users-...-Painel-de-gestao-snr-analytics-backend): snr-analytics-backend, ...`

### Causa B: tempo de partida e rodadas demais

- Nos 5 casos com partida normal, os 180 s se dividem assim: cerca de 50 s até o 1º evento do modelo (partida do kiro-cli,
  MCP codebase-memory com `--require-mcp-startup` e 1ª ida ao modelo), mais 6 a 10 rodadas de ferramenta a 10-13 s cada,
  mais 20 a 40 s de escrita. Ou seja, não cabe.
- O prompt dizia "teto de 3 minutos" e "no máximo 12 chamadas" (`MAX_CHAMADAS_FERRAMENTA=12`), mas não avisava que a partida
  já come cerca de 1 minuto, e só limitava chamadas. O 21855e6f fez 22 chamadas. Por isso o teto de 180 s **não foi aumentado**
  (decisão do Evan).
- **Mitigação** (`app/api/src/services/guardrails.ts`, `orcamento()`, usado por todos os agentes de texto e pela curadoria):
  o texto agora avisa que a partida consome cerca de 1 minuto e que sobram cerca de 2 minutos. O limite rígido passou a ser
  "ao chegar em N-2 chamadas **OU na 6ª rodada de ferramentas**, pare e escreva (a escrita leva 20 a 40 s)". O prompt
  cresceu 2 linhas.
- Não está provado que o modelo obedece. Ele já ignorou o limite de chamadas no 21855e6f. Uma parada **forçada em código**
  (encerrar após N rodadas) mudaria o comportamento do sistema e não foi feita, porque é decisão do produto. Ver "Não
  verificado".

### Observações secundárias (não corrigidas, sem impacto no timeout)

- O evento `erro` de todos os casos mostra `agente=consulta-rotina-produto` (id do card), e não `consulta-codigo`. Isso é
  cosmético e já foi apontado em `caso-11f52543.md`.
- `pistas_codigo` leva 13 a 28 s **antes** do envio ao agente. Esse tempo não conta nos 180 s do kiro-cli, mas o usuário
  espera por ele.

## O que mudou

1. `app/api/src/services/repos-alvo.ts`: a linha "Pasta citada no caso" usa `<prefixo>-<repo>` e traz um exemplo real de
   `project=`.
2. `app/api/src/services/guardrails.ts` (`orcamento()`): aviso do tempo de partida e limite de 6 rodadas.
3. `C:\Users\Evan.Marques\Desktop\Workspace\.kiro\steering\hub-kiro-cli-e-logs.md`: nova seção 42.

Nenhum JSON de agente, `.env`, tarefa agendada, serviço ou permissão foi alterado.

## Evidência de build e testes

- `npm run build` (= `tsc -p tsconfig.json`) em `app/api`: **exit 0**, sem erros (saída só com o cabeçalho do script).
- Teste sem IA: um script `node` temporário importou `dist/services/repos-alvo.js` e chamou `montarReposAlvo(...)`. A linha
  da pasta saiu com `-<repo>` e o exemplo, como mostrado acima. O script temporário foi apagado.
- Front: não foi alterado, então o `ng build` não foi necessário.
- Commit: **não feito**. O repositório git (raiz `Workspace`) tem muitas alterações pendentes de outras pessoas, algumas já
  em stage, e os dois arquivos alterados também tinham mudanças anteriores às minhas. Um commit misturaria esse trabalho.

## Não verificado (precisa verificação)

- **Eficácia do prompt da Causa B**: só uma análise real mostra se o modelo para na 6ª rodada e termina em menos de 180 s.
  Sugestão: repetir a pergunta do 3a41c344 ou do 21855e6f depois do restart e olhar no monitor a quantidade de rodadas e o
  `concluido`.
- **Se o modelo usa o exemplo de `project=`**: só uma análise real com "Painel de gestão" no texto confirma. É preciso
  conferir que nenhum `search_graph` "falhou em 15+ s".
- **Partida de 139 s do 11f52543**: não reproduzida. Os logs internos do kiro-cli (`systemprofile\.kiro\logs`) não foram
  lidos com a conta atual.
- **Partida de ~50 s em todos os casos** (fora o OCR e as pistas): é o maior consumo fixo, e não foi atacado. Hipótese não
  comprovada: subida do codebase-memory com `--require-mcp-startup` (~18-50 s, seção 18 do steering). Se, depois desta
  mudança, ainda houver timeouts escrevendo a resposta, as opções a decidir são: parada forçada por rodadas em código,
  aquecer/partilhar o MCP ou reduzir o `pistas_codigo`.

## Reinício

O back mudou, então é **necessário reiniciar o HubAPI** para valer. Rotina da seção 20: `POST /api/indice/parar` → esperar
`rodando=false` → `Get-Process kiro-cli` vazio → `Restart-Service HubAPI` → `/api/health`. O reinício **não foi feito**
(fica para o orquestrador ou o Evan).
