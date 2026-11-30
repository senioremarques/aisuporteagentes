# Versionamento do Workspace do Hub de Agentes no GitHub

Documento de registro da sessão de versionamento realizada em novembro de 2026.
Descreve o que foi feito, o que foi alterado na máquina, as decisões tomadas, os problemas encontrados e as pendências.

> Este documento não contém senhas, tokens, chaves privadas nem valores do `.env`.

---

## 1. Objetivo

Versionar no GitHub todo o projeto do Hub de Agentes (contexto e regras da LLM, orquestrador, agentes, casos, Hub web e MCPs), **sem** enviar os repositórios clonados da organização e **sem** enviar o arquivo `.env`.

## 2. Resultado final

| Item | Situação |
|---|---|
| Repositório de destino | `git@github-pessoal:senioremarques/aisuporteagentes.git` (apelido SSH `github-pessoal`) |
| Branch | `main`, sincronizada com `origin/main` |
| Último commit enviado | `06cd627` |
| Arquivos versionados | 344 |
| Autor dos commits | `Evan Marques <senior.emarques@gmail.com>` (configuração local, apenas neste repositório) |
| Repositórios clonados | Fora do Git |
| `app\api\.env` | Fora do Git |
| Acesso à organização (`git pull` dos clones) | Não foi alterado |

## 3. Estrutura e raiz do Git

A raiz do repositório é a pasta **`C:\Users\Evan.Marques\Desktop\Workspace`**.

Foi escolhida a raiz `Workspace`, e não `Projetos`, porque a pasta `Workspace\.kiro` guarda as regras do projeto (`steering\` e `permissoes\permissions.yaml`).

```text
Workspace/
├── .git/                         (criado nesta sessão)
├── .gitignore                    (criado nesta sessão)
├── .kiro/
│   ├── permissoes/               permissions.yaml, PERMISSOES-KIRO.md
│   └── steering/                 6 arquivos de regras
└── Projetos/
    ├── .kiro/                    agents/ (JSONs dos agentes) e steering/
    ├── .ignore                   exclusões de busca do ripgrep
    ├── mcp-codebase/             install.ps1
    ├── mcp-logs-kiro/            código do MCP de logs (Python)
    ├── Produto Hub Especialistas IA/
    │   ├── app/api               backend (TypeScript)
    │   ├── app/web               frontend (Angular)
    │   ├── Agentes/, docs/, benchmark/, backlog/, scripts/, mockups/, metricas/
    │   └── Material-Analise/
    ├── Repositorios/             clones da organização (FORA do Git), exceto scripts/
    └── ValidacaoBat/scripts/     scripts de clonagem e organização
```

## 4. O que foi criado ou alterado na máquina

| Item | Caminho | Ação |
|---|---|---|
| Repositório Git | `Workspace\.git` | Criado com `git init` (branch `main`) |
| Arquivo de exclusões | `Workspace\.gitignore` | Criado e ajustado ao longo da sessão (conteúdo final na seção 5) |
| `.gitignore` no lugar errado | `Projetos\.gitignore` | Removido (havia sido criado fora da raiz) |
| Regra do ripgrep | `Projetos\Repositorios\.ignore` | Acrescentada a regra `!*` no topo e `*.lock` no fim |
| Permissões SSH | `%USERPROFILE%\.ssh\config` e `id_ed25519` | Removido o acesso herdado de `SENIOR\alexandre.rocha` |
| Backup das permissões SSH | `%TEMP%\ssh-acl-backup.txt` | Criado antes da alteração |
| Chave SSH pessoal | `%USERPROFILE%\.ssh\id_ed25519_pessoal` e `.pub` | Criada |
| Apelido SSH | `%USERPROFILE%\.ssh\config` | Acrescentado `Host github-pessoal` |
| Identidade Git local | `Workspace\.git\config` | `user.name` e `user.email` definidos com `--local` |
| Remoto | `Workspace\.git\config` | `origin` configurado para `github-pessoal` |

**Nada foi apagado dos arquivos do projeto.** Os arquivos retirados do rastreamento do Git continuam no disco.

## 5. Conteúdo final do `.gitignore` (raiz `Workspace`)

```gitignore
# =====================================================
# .gitignore - raiz do repositório: Workspace/
# =====================================================

# --- 1. Repositórios clonados (já versionados no GitHub da empresa) ---
# Ignora tudo em Repositorios, exceto a pasta scripts
/Projetos/Repositorios/*
!/Projetos/Repositorios/scripts/

# --- 2. Credenciais ---
# Cobre Projetos/Produto Hub Especialistas IA/app/api/.env
.env

# --- 3. Gerados / recriáveis ---
node_modules/
dist/
.angular/
__pycache__/
/Projetos/Produto Hub Especialistas IA/app/api/tmp/

# --- 4. Sistema e editor ---
.vscode/
.DS_Store
Thumbs.db
desktop.ini
*.tmp

# --- Logs reais do Kibana (podem ter dado de cliente) ---
/Projetos/mcp-logs-kiro/logs_legacy.json

# --- Configuracao local da IDE ---
.idea/

# --- Logs de execucao dos scripts (gerados pelo Hub) ---
/Projetos/Repositorios/scripts/logs/
```

O arquivo `Projetos\Produto Hub Especialistas IA\app\api\.gitignore` já existia e também ignora o `.env`.

## 6. O que está dentro e fora do Git

| Dentro do Git | Fora do Git |
|---|---|
| `.kiro\` da raiz (steering e permissões) | `Projetos\Repositorios\*` (clones da organização) |
| `Projetos\.kiro\` (agentes e steering) | `app\api\.env` |
| Código do Hub (`app\api`, `app\web`) | `mcp-logs-kiro\logs_legacy.json` |
| `Agentes\`, `docs\`, `benchmark\`, `backlog\`, `scripts\`, `mockups\`, `metricas\` | `node_modules\`, `dist\`, `.angular\`, `__pycache__\` |
| `Material-Analise\` | `app\api\tmp\` |
| `mcp-codebase\` e `mcp-logs-kiro\` (código e `config.json`) | `.idea\` |
| `ValidacaoBat\scripts\` | `Projetos\Repositorios\scripts\logs\` |
| `Projetos\Repositorios\scripts\` (scripts de clonagem e atualização) | |
| `app\api\.env.example` | |

`app\api\data` não entrou no commit (0 arquivos).

## 7. Histórico de commits

| Commit | Descrição | Observação |
|---|---|---|
| `a7df78a` | Primeiro commit local, 389 arquivos | Refeito com `--amend` (sem push) |
| `810f9f4` | Retirada do `logs_legacy.json`, 388 arquivos | Refeito com `--amend` (sem push) |
| `523fbff` | Commit inicial, 398 arquivos | **Primeiro push** |
| `06cd627` | `chore: ignora logs de execucao dos scripts do Hub`, 344 arquivos | **Segundo push**, sem `--force` |

Os commits locais foram refeitos antes do primeiro push, por isso o histórico no GitHub tem apenas `523fbff` e `06cd627`.

## 8. Identidade Git e chaves SSH

### Identidade
- **Neste repositório (local):** `Evan Marques <senior.emarques@gmail.com>`. Esse e-mail é usado só para versionar o projeto de IA.
- **Global da máquina (não alterado):** e-mail corporativo. É ele que os clones da organização continuam usando.

### Chaves SSH

| Chave | Apelido (`Host`) | Conta no GitHub | Uso |
|---|---|---|---|
| `id_ed25519` | `github.com` | Conta corporativa da organização | `git pull` dos repositórios da organização |
| `id_ed25519_pessoal` | `github-pessoal` | `senioremarques` | Somente este projeto |

Como o `Host github.com` usa a chave corporativa, o remoto deste projeto usa o apelido `github-pessoal`. Assim cada conta usa a sua chave e não há conflito.

### Permissões corrigidas
O SSH do Windows recusava o arquivo `config` porque `SENIOR\alexandre.rocha` tinha controle total herdado da pasta `.ssh` sobre `config` e `id_ed25519`. A herança foi removida desses dois arquivos, e ficou apenas `SENIOR\Evan.Marques`. A chave pessoal foi criada já com essa restrição.

## 9. Verificações de segurança realizadas

| Verificação | Resultado |
|---|---|
| Existência de repositórios Git aninhados | Cerca de 300 clones em `Repositorios`, todos mantidos fora do Git |
| Arquivos maiores que 50 MB fora de `Repositorios` | Nenhum |
| Segredos reais do `.env` (`KIRO_API_KEY`, `ADMIN_SECRET`) dentro dos arquivos do commit | Nenhuma ocorrência |
| Linhas com `token`, `senha`, `secret` atribuídos a valores (12 arquivos, 27 linhas) | Código normal (leitura de variável, parâmetros, geração em tempo de execução) |
| CPF, CNPJ e JWT em `Material-Analise\Arquivos de analise`, `scripts\logs` e `logs_legacy.json` | Nenhum |
| E-mails externos nesses arquivos | Domínios de exemplo (`empresa.com`, `minhaemp.senior`, etc.) e `github.com` |
| `logs_legacy.json` | Resposta real do Elasticsearch, retirada do commit |
| Logs `pedidos-hub-*` | Só registram gerenciamento de repositórios (campos `id`, `acao`, `repo`, `grupo`, `status`) |

**Limite dessas verificações:** foram feitas por padrões e pela estrutura dos arquivos. Elas não detectam nome de cliente ou texto livre.

## 10. Correção da busca do ripgrep (Hub e agentes)

**Problema:** ao criar o Git na raiz `Workspace`, o `.gitignore` passou a ocultar `Repositorios` para o `rg` (ripgrep) usado pelo Hub e pelo `grep_search` do Kiro. A busca enxergava 1 `README.md` em vez de 1390.

**Correção:** o ripgrep dá prioridade ao `.ignore` sobre o `.gitignore`. Foi acrescentada a regra `!*` no topo de `Projetos\Repositorios\.ignore`, e `*.lock` no fim, para manter a exclusão que antes vinha de `Projetos\.ignore`.

**Teste final (sem `-g`, como o Hub chama):**
- 392.150 arquivos visíveis em `Repositorios`.
- `.jar`, `.lock`, `package-lock.json`, `node_modules`, `dist`, `target` e `.git`: 0.
- `.java`: 193.200, `.ts`: 37.679, `.md`: 9.744.
- 123 arquivos `.png` continuam visíveis, mesmo com exclusão no `.ignore`. Não afeta a busca de código.

**Atenção:** esse `.ignore` fica dentro de `Repositorios`, que o Git da raiz ignora. A correção **vale só nesta máquina** e não vai para o GitHub.

## 11. Problemas encontrados e como foram resolvidos

| Problema | Causa | Solução |
|---|---|---|
| Git na raiz errada | O plano inicial usava `Projetos` como raiz e deixaria de fora `Workspace\.kiro` | Raiz definida como `Workspace` |
| `.gitignore` salvo em `Projetos\` | O arquivo foi criado no editor em outra pasta | Removido e recriado na raiz por comando |
| 1.206 arquivos a versionar, com clones | O `.gitignore` salvo no lugar errado não valia na raiz | Corrigido, caiu para 319 |
| `rg` enxergando 1 arquivo | `.gitignore` da raiz ocultando `Repositorios` | Regra `!*` no `.ignore` (seção 10) |
| Erros `:Round`, `:Matches`, `:OutputEncoding` | Comandos PowerShell com o caractere `[` omitido na colagem | Reescritos sem chamadas estáticas; o erro silencioso fez uma varredura parecer concluída |
| `ssh` recusando o `config` | Conta de outro usuário com acesso herdado | Herança removida (seção 8) |
| `ssh -T` respondendo como conta corporativa | A chave `id_ed25519` pertence à conta da organização | Criada chave pessoal e apelido `github-pessoal` |
| Commit com 15 arquivos novos inesperados | `.idea` e logs novos do Hub | `.idea/` ignorado, logs conferidos antes do commit |

## 12. Como recriar o ambiente em outra máquina

1. Instalar o Git e criar uma chave SSH para a conta que vai clonar.
2. Clonar o projeto:
   ```powershell
   git clone git@github-pessoal:senioremarques/aisuporteagentes.git Workspace
   ```
   O apelido `github-pessoal` precisa existir no `.ssh\config` da nova máquina.
3. Criar `Projetos\Produto Hub Especialistas IA\app\api\.env` a partir do `.env.example`, preenchendo os valores.
4. Recriar `Projetos\mcp-logs-kiro\.kiro\settings\mcp.json` com os caminhos da nova máquina. O arquivo atual usa caminhos fixos de outra pasta (`...\Workstation\...`).
5. Trazer os repositórios da organização com `Projetos\Repositorios\scripts\clonar-repos-github.ps1` ou `Projetos\ValidacaoBat\scripts\clonar-repos-github.ps1`.
6. Recriar o `Projetos\Repositorios\.ignore` com a regra `!*` no topo (seção 10), se o ripgrep for usado nessa máquina.
7. Instalar as dependências (`npm install` em `app\api` e `app\web`). A pasta `scripts\logs` é recriada pelos scripts.

## 13. Pendências

| Item | Detalhe |
|---|---|
| Confirmar que o repositório é **Private** | Verificar o selo no GitHub; não foi confirmado nesta sessão |
| Política da Senior | Confirmar se o material interno (steering, permissões, código do Hub) pode ficar em conta pessoal |
| Arquivos não verificados por dentro | `Material-Analise` (22 `.docx` e 1 `.pdf`), `benchmark\resultados\` (saídas de agentes) e `ValidacaoBat\scripts\_antigos-hcm.txt` (293 ocorrências de padrão de e-mail, não inspecionadas) |
| Histórico de logs | Os 54 arquivos de `scripts\logs` enviados no primeiro push continuam no histórico do GitHub, mesmo ignorados agora |
| Chave `id_ed25519` | Havia acesso de `SENIOR\alexandre.rocha` à chave privada. Se a causa não for conhecida, gerar uma chave nova para a conta corporativa (cadastrar, testar e só então trocar o `Host github.com` e remover a antiga) |
| Este documento | Se for salvo em `.kiro\`, ele aparece como arquivo novo e precisa de um novo commit |

## 14. Comandos úteis de verificação

Executar na raiz `Workspace`:

```powershell
git status -sb                                   # situação em relação ao GitHub
git log --oneline -5                             # últimos commits
git remote -v                                    # destino configurado
git ls-files | Measure-Object                    # quantidade de arquivos versionados
git check-ignore -v <caminho>                    # qual regra ignora um caminho
ssh -T git@github-pessoal                        # deve responder com a conta pessoal
ssh -T git@github.com                            # deve responder com a conta corporativa
```

## 15. Como desfazer

| O que desfazer | Como |
|---|---|
| Remover o Git da raiz | Apagar a pasta oculta `Workspace\.git`. Os arquivos do projeto não são afetados. Os clones em `Repositorios` têm `.git` próprios e não são afetados |
| Voltar as permissões do SSH | `icacls "$env:USERPROFILE\.ssh" /restore "$env:TEMP\ssh-acl-backup.txt"` |
| Remover a chave pessoal | Apagar `id_ed25519_pessoal` e `.pub`, remover o bloco `Host github-pessoal` do `config` e excluir a chave em **Settings > SSH and GPG keys** da conta `senioremarques` |
| Voltar a regra do ripgrep | Remover do `Repositorios\.ignore` as 3 linhas iniciais (`# ...`, `# ...`, `!*`) e o `*.lock` do final |
