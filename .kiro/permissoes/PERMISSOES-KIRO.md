# Permissões do Kiro nesta área de trabalho (leitura e busca sem aprovação)

Criado em 13/11/2026 a pedido do Evan. Objetivo: parar de aparecer a caixa "Your approval is required" para
ações que **só leem ou buscam**, sem liberar ações que alteram o sistema.

## 1. Por que existia a caixa mesmo com o guardrail

- (Histórico) Havia um guardrail `transparencia-acoes.md` que fazia a LLM anunciar cada ação. Foi **removido em
  01/12/2026** porque gastava créditos à toa. A aprovação continua sendo feita pela camada de permissões do Kiro.
- A **caixa de aprovação** é do próprio Kiro (camada de permissões da ferramenta). O guardrail não a desliga.
  Sem regra, o Kiro libera sozinho apenas leitura de arquivos do workspace e alguns comandos git; comando
  PowerShell, web_search/web_fetch e leituras fora do workspace pedem aprovação.
- Agravante: todo comando da LLM começa com a string explicativa `'[LEITURA] O que: ...'` (regra da seção 7 do
  guardrail). As regras do Kiro casam pelo **início** do comando, então regras como `Get-ChildItem *` nunca casavam.

Documentação oficial: https://kiro.dev/docs/ide/whats-new-v1/permissions/

## 2. Onde ficam os arquivos

| Arquivo | Quem lê | Para quê |
|---|---|---|
| `C:\Users\Evan.Marques\.kiro\workspace-roots\f348c277d0e94d92\permissions.yaml` | **O Kiro** (escopo desta área de trabalho: `c:\Users\Evan.Marques\Desktop\Workspace`) | Regras em vigor |
| `Workspace\.kiro\permissoes\permissions.yaml` | Ninguém (cópia-fonte) | Revisar/editar com calma; depois copiar para o arquivo acima |
| `C:\Users\Evan.Marques\.kiro\settings\permissions.yaml` | O Kiro (escopo do **usuário**, todas as áreas de trabalho) | Não alterado. Já existia com: `fs_read C:/` (allow) e `shell Select-String *` (allow) |

O hash `f348c277d0e94d92` é o que o Kiro associou a esta pasta (confirmado no `.trust-migration.json` ao lado).
Se a área de trabalho mudar de pasta, o hash muda e as regras precisam ser recriadas.

## 3. O que as regras fazem (revisão 2)

> Revisão 1 (13/11/2026) **não funcionou**: liberava pelo rótulo `'?LEITURA?*`. Dois motivos (doc oficial
> https://kiro.dev/docs/permissions/): (a) em regras de shell só existe o curinga `*` (`?` e `[..]` não valem);
> (b) o Kiro divide comandos compostos em `;`, `&&`, `||`, `|` e **cada parte** precisa casar com uma regra.
> Revisão 2 libera pelo **nome do comando de leitura**.

| Regra | Efeito |
|---|---|
| shell `'*` = **allow** | A etiqueta explicativa obrigatória (`'[LEITURA] O que: ...'`) vira uma parte isolada do comando; é só texto. |
| shell `Get-ChildItem*`, `Get-Content*`, `Get-Item*`, `Test-Path*`, `Select-String*`, `Select/Where/ForEach/Sort/Group/Measure-Object*`, `Format-*`, `ConvertFrom/To-Json*`, `Get-Date*`, `Get-Process*`, `Get-Service*`, `Get-NetTCPConnection*`, `Get-ItemProperty*`, `$* = Get-*` = **allow** | Comandos do PowerShell que só consultam. |
| shell `git status/log/diff/rev-parse/branch/ls-remote*` = **allow** | Git só leitura. |
| shell `.\scripts\hub-admin.ps1 -Acao status/estrutura/consumo/pedidos/taxonomia/indice-novo/downloads*` = **allow** | Só as ações de consulta do script do Hub (rodando a partir da pasta `Produto Hub Especialistas IA`). `restart`, `parar-fila`, `teste-*` continuam pedindo. |
| web_search / web_fetch `*` = **allow** | Pesquisa e leitura de páginas de documentação sem perguntar. |
| shell contendo `Remove-Item`, `Move/Rename/Copy/New-Item`, `Set-Content`, `Out-File`, `Add-Content`, `WriteAll`, ` > `, `>>`, `Invoke-Expression`/`iex`, `Start-Process`, `.env`, `schtasks`, `ScheduledTask`, `icacls`, `Set-Acl`, `reg add/delete`, `Set-ItemProperty`, `Restart/Stop/Start-Service`, `Stop-Process`, `git push/reset/clean/checkout`, `pip/npm install` = **ask** | **Trava**: mesmo dentro de um comando de leitura (ex.: `ForEach-Object { Remove-Item ... }`), a parte volta a pedir aprovação (`ask` vence `allow`; o `*` casa com o texto inteiro da parte). |
| fs_read `**/.env` = **deny** | A LLM nunca lê o `.env` do Hub (segredos). O `hub-admin.ps1` continua lendo por dentro. |
| (já existia) shell `Invoke-RestMethod *` e `"& *"` = allow | Mantidas. **Atenção**: `"& *"` libera executar QUALQUER script sem perguntar (ex.: `& .\script.ps1`). Avaliar se quer manter. |

Continuam pedindo aprovação: qualquer comando sem o rótulo `[LEITURA]`/`[BUSCA]` (BUILD, RESTART, TESTE, COMANDO
que altera), edições de arquivo fora do workspace e ações de SO.

## 4. Riscos aceitos (decisão do Evan, 13/11/2026)

- A liberação é por **nome de comando de leitura**. `ForEach-Object`/`Where-Object` aceitam blocos de código; um
  bloco que altere algo só é barrado se contiver um termo da lista `ask` (cobre as ações perigosas conhecidas, mas
  não é exaustiva).
- Menos cliques = menos conferência humana das leituras. As leituras continuam visíveis no chat (string do comando).
- `ask` sobre `" > "` e `Out-File` também passa a pedir aprovação em comandos de leitura que gravam saída em arquivo
  temporário — isso é intencional.

## 5. Como ajustar ou desfazer

- **Ajustar**: editar `Workspace\.kiro\permissoes\permissions.yaml`, copiar o conteúdo inteiro para
  `C:\Users\Evan.Marques\.kiro\workspace-roots\f348c277d0e94d92\permissions.yaml` (UTF-8). O Kiro relê sozinho;
  se não refletir, recarregar a janela (Ctrl+Shift+P → "Developer: Reload Window").
- **Desfazer tudo**: deixar o arquivo do Kiro só com o bloco original:
  ```yaml
  rules:
    - capability: shell
      effect: allow
      match:
        - Invoke-RestMethod *
        - "& *"
  ```
- **Testar**: pedir à LLM um comando `[LEITURA]` qualquer (ex.: `Get-Date`). Se aparecer a caixa, alguma parte do
  comando não tem regra `allow` (ver a parte destacada na caixa) ou caiu numa trava `ask`.
- **Limite conhecido**: partes como `"texto $(...)"` (string com subexpressão) ou comandos não listados continuam
  pedindo aprovação; a LLM deve preferir os comandos da lista. Leituras pelas ferramentas de arquivo do Kiro
  (não terminal) dentro do workspace já não pedem.
