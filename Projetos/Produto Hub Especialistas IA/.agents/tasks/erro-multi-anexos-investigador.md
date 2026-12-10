# Erro do Rodrigo Lessa no Investigador de Logs (vários anexos + contexto) - 02/12/2026

## Resposta resumida

Causa mais provável (alta confiança, mas não provada por log): **o código novo de múltiplos anexos foi alterado e buildado em 01/12, mas o serviço HubAPI não foi reiniciado depois do build.** O processo em execução ainda roda o código antigo.

- Processo `node` (id 2236) e `nssm` (id 4968) iniciaram em **01/12/2026 10:36**.
- Fontes alterados depois da partida: `upload.ts` e `anexos.ts` às 11:59, `routes.ts` às 14:03.
- `dist\routes.js` e `dist\services\upload.js` foram gerados às **17:52**, também depois.
- O Node carrega os módulos só na partida, então o processo vivo não tem o `criarUpload` novo.

O front (`web\dist`, 17:30) já foi servido pelo nginx e envia o campo `anexos`. O back antigo, que provavelmente não aceita esse campo, tende a rejeitar o upload antes de qualquer log de caso.

**Não provado:** o conteúdo exato do código antigo (não há git nem backup do `dist` anterior) e o status/mensagem que o Rodrigo viu na tela.

## Evidências

1. **Nenhum caso de `investigador-logs` hoje (02/12) nos logs.** O `eventos.log` até 13:10 e os `logs\casos\*.jsonl` mais recentes (11:19) não têm `agente=investigador-logs` nem `status=erro`/`recusado`.
   - O único caso do Rodrigo (`rodrigo.lessa@senior.com.br`, usuário `0940dcce`) é `ed66db48`, às 11:06. Foi `consulta-codigo`, com 8 imagens, e **concluiu** (2,05 créditos).
   - Uma falha de upload acontece no middleware multer, antes do handler. O evento `requisicao` só é gravado dentro do handler (`routes.ts` por volta da linha 590, `log({status:'requisicao', ... anexos: resumoAnexosLog})`). Por isso o erro não deixa rastro.
   - A busca por `anexos=` no `eventos.log` não retornou nada. Nenhum caso gravou a contagem de anexos, o que indica que o código novo ainda não rodou em produção.
2. **Cronologia** (horários locais, formato mm/dd): ver tabela abaixo.

   | Item | Data/hora |
   |---|---|
   | HubAPI/node iniciado | 12/01 10:36 |
   | `upload.ts` / `anexos.ts` (fonte) | 12/01 11:59 |
   | `chat.ts` (fonte) | 12/01 12:54 |
   | `routes.ts` (fonte) | 12/01 14:03 |
   | `web\dist\...\index.html` | 12/01 17:30 |
   | `dist\routes.js` / `dist\services\upload.js` | 12/01 17:52 |

3. **O código novo, lido nos fontes, está coerente com o front:**
   - `app\api\src\services\upload.ts`: `criarUpload(campos)` usa `multer.fields` com `anexos` (máx. 10, `ANEXOS_MAX_ARQUIVOS`), `imagens` (máx. 10), `ticket` (1). O teto de `files` é 10+10+4.
   - `routes.ts:344` define `uploadAgente = criarUpload(['ticket','anexos','imagens'])`. `routes.ts:506` aplica esse middleware em `POST /conversa/:id/mensagem`, a rota do chat do investigador.
   - `hub-api.service.ts:172-176` (`enviarMensagemChat`) envia `ticket`, `imagens` (um por arquivo) e `anexos` (um por arquivo). Os nomes de campo batem com o back novo.
   - `chat.ts:321-327` usa `separarAnexos`. O primeiro pdf/txt/md vira `ticket`, imagens vão para `imagens` e o restante vai para `anexos`. Com 2 ou mais arquivos de tipos diversos, quase sempre há pelo menos um em `anexos`.
   - `dist\services\upload.js:74-77` já contém o `maxCount` novo. Ou seja, o build tem a mudança e o processo vivo não.
4. **Por que 1 arquivo funciona e vários falham:** com o back antigo, um único anexo ou imagem cai em `ticket` ou `imagens`, campos que o multer antigo aceita (o caso `ed66db48` com 8 imagens passou). Mais de um arquivo não-imagem faz o front mandar `anexos`, que o multer antigo recusa como campo inesperado (`LIMIT_UNEXPECTED_FILE`). Isso é inferência: o código antigo não está mais disponível para leitura.
5. **Outras causas descartadas ou menos prováveis no código atual:**
   - Limites: o front corta em 20 anexos (`chat.ts:244`, `slice(0,20)`), enquanto o back aceita 10 anexos + 10 imagens. Mais de 10 arquivos não-imagem dão 400 com a mensagem "Quantidade de arquivos acima do permitido... máximo de 10 anexos e 10 imagens". Isso é um desalinhamento secundário.
   - Campos obrigatórios da etapa 1 do investigador (Kibana, Período, Primitiva): `routes.ts` por volta da linha 535 devolve 400 com `montarErroObrigatorios`. Esse erro também não grava log de caso. Se o Rodrigo preencheu só o contexto e os anexos, esse seria o erro. O front já valida e mostra alerta (`chat.ts:277`), então só falharia com tela desatualizada.
   - Fila: `FILA_UMA_POR_USUARIO` pode devolver 409 se o Rodrigo já tinha uma análise em andamento (`fila_entrou` às 11:06 e `ed66db48` concluiu às 11:10). Sem log hoje de 409.
   - `BODY_LIMIT=1mb` só afeta JSON, não multipart. `RATE_LIMIT_ANALISE=20` não chegou perto.
6. **Teto de tempo:** nenhum timeout (180/300 s) aparece para o investigador hoje.

## O que não deu para comprovar

- O erro exato que o Rodrigo viu (status HTTP e texto). Falhas no middleware multer e validações 400 não gravam no `eventos.log`.
- O código antigo do `upload`/`routes` em execução (sem git nem backup do dist anterior).
- Se o `service-err-*.log` de hoje tem a stack. Não existe arquivo `service-err-202612*` no `logs`.
- Se o serviço `HubAPI` tem outro processo filho que seja o realmente ativo. Os dados (nssm 4968 + node 2236, ambos de 01/12 10:36) indicam que não.

## Correção recomendada (não aplicada)

1. **Reiniciar o HubAPI** para carregar o `dist` de 17:52. Pela rotina do projeto:
   1. Conferir `Get-Process kiro-cli` (não derrubar análise em andamento).
   2. `POST /api/indice/parar` e esperar `rodando=false`. A verificação automática retoma a fila sozinha em cerca de 2 minutos.
   3. `Restart-Service HubAPI`.
   4. Validar `/api/health` e testar com `scripts\hub-admin.ps1 -Acao teste-fila`.
2. **Confirmar** com o Rodrigo se o erro some após o restart. Reenviar no investigador com 2+ anexos e contexto.
3. **Melhoria de diagnóstico (opcional, pequena):** no `catch` de erro do middleware em `upload.ts` (bloco `if (err)`), gravar um evento `upload_recusado` com `{usuario, rota, codigo multer, campo}` (sem conteúdo). Hoje a recusa do upload não aparece no Monitor.
   ```diff
   // app/api/src/services/upload.ts, dentro de (err) => { if (err) {
   +   try { log({ caso: '-', status: 'upload_recusado', rota: req.originalUrl, codigo: (err as any)?.code ?? 'outro', campo: (err as any)?.field ?? '' }); } catch {}
       return res.status(400).json({ erro: msg });
   ```
4. **Alinhar limites:** o front corta em 20 anexos e o back aceita 10 + 10. Ou baixar o `slice(0, 20)` em `chat.ts:244` para o limite do back, ou subir `ANEXOS_MAX_ARQUIVOS` no `.env`. Decisão do Evan.
5. **Lição para o processo:** depois de `tsc`, o HubAPI precisa de restart (steering seção 20). A mudança do front (`ng build`) já estava no ar e falava com um back antigo.
