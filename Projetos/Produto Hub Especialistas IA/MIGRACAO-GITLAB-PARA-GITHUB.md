# Migração dos fontes: GitLab → GitHub

Documento da migração do código-fonte consultado pelo Hub de Especialistas IA, do
antigo GitLab interno (`git.senior.com.br`) para o GitHub (org `senior-sistemas`).
Feito na VM Teste422.

## Por quê

Os repositórios antigos na VM eram cópias/clones do GitLab interno, desatualizados e
sem um fluxo de atualização confiável. A empresa passou a usar o GitHub como origem,
então repovoamos os fontes clonando direto da org `senior-sistemas` (perfil
somente-leitura), com um escopo filtrado para o que o suporte de HCM consulta.

## Acesso (chave SSH dedicada à VM)

- **Git**: 2.56 em `C:\Program Files\Git`.
- **GitHub CLI**: `gh` 2.103 em `C:\Program Files\GitHub CLI\gh.exe` (chamar por caminho completo; não está no PATH).
- **Chave SSH**: foi gerada uma chave NOVA, dedicada a esta VM (não reaproveitada de outra máquina).
  - Local: `C:\Users\Evan.Marques\.ssh\id_ed25519` (+ `.pub`).
  - Tipo: ed25519. Fingerprint: `SHA256:RFS/kNEBaakK+RUXtRK0prDhhkDCMqMeOW4LYDnqVQA`.
  - Cadastrada no GitHub (Settings → SSH keys) e com **SSO autorizado** para a org `senior-sistemas`.
  - `~/.ssh/config`: host github.com → IdentityFile id_ed25519.
- **gh auth**: logado como usuário somente-leitura, protocolo ssh, scopes read:org + repo.
- Validação: `ssh -T git@github.com` responde OK.

> Importante: o perfil é **somente-leitura**. O script de clone nunca faz push/commit — só
> `git clone` (repo novo) ou `git fetch` + `git reset --hard` (atualização).

## Escopo clonado: 444 repositórios (de 2.826 da org)

De 2.826 repositórios da org, clonamos **444** — o recorte que o suporte de HCM realmente
consulta. Os demais (ERP, Agro, CRM, WMS/TMS, careers, conectores externos etc.) ficam de fora.

A org usa namespace **plano** (`github.com/senior-sistemas/snr-<...>`), com prefixo `snr-` em
todos os repos. A organização por produto é feita na VM, em 5 pastas sob `Projetos\Repositorios`:

| Pasta (produto)                 | Repos | Conteúdo |
|---------------------------------|------:|----------|
| Gestao de pessoas HCM X         |  205  | HCM moderno: ponto, contratos, eSocial, cadastros, benefícios, remuneração, desempenho, offboarding, moods, admissão, ATS/talentos, Analytics HCM e SST |
| Gestao de pessoas HCM Folha X   |   54  | Folha de pagamento (payroll) + analytics da folha |
| Gestao de pessoas HCM XT        |   15  | Módulos XT do HCM + tecnologia do ambiente XT (senior-xt-*, xt-*, bi-senior-xt, g5-soap-client) |
| Integrador HCM                  |   34  | Sincronização G5↔G7 (legacy-*-extractor, integracao, replication-*) |
| Plataforma Senior X             |  136  | Plataforma/tecnologia: platform-*, auth/keycloak/identity, design-system, observability, Flow (BPM/GED/SIGN/Connect/SeniorFlow), Analytics da plataforma/Data Studio/Datalake base, BI Senior X |
| **Total**                       |**444**| |

### Critério de classificação (repo → pasta)

Regras de prioridade (primeiro match vence), no script `Repositorios\scripts\clonar-repos-github.ps1`:

1. **HCM XT**: `snr-hcm-xt*`, `snr-hcmxt-*` + tecnologia XT transversal (`snr-senior-xt-*`, `snr-xt-*`, `snr-bi-senior-xt`, `snr-g5-soap-client`).
2. **Integrador HCM**: `snr-hcm-legacy-*`, `snr-hcm-integracao`, `snr-hcm-replication-*`.
3. **Folha X**: `snr-hcm-payroll-*`, `snr-analytics-payroll-*`.
4. **HCM X**: demais `snr-hcm-*` + `snr-analytics-hcm*` + `snr-analytics-sst*`.
5. **Plataforma Senior X**: `snr-platform-*`, auth/keycloak/identity, tecnologia base, Flow (bpm/ged/sign/connect/seniorflow), analytics da plataforma, BI Senior X.

Fora do escopo: ERP/ERPX, Agro, CRM, WMS/TMS/YMS, careers, agentx, astro, conectores de órgãos externos (IBGE, BACEN, Receita etc.).

## Dois problemas resolvidos na migração

### 1. "Filename too long" nos clones Java
Repos Java têm estruturas de pasta profundas; somadas ao caminho do workspace, estouravam o
limite de 260 caracteres do Windows. **Correção**:
- `git config --global core.longpaths true`
- Registro `HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem\LongPathsEnabled = 1`

### 2. Acentos no caminho quebravam o codebase-memory
O `codebase-memory-mcp` **não indexa nem busca em caminhos com acento**. As pastas originais
tinham acento (`Repositórios`, `Gestão de pessoas HCM X`), e a indexação falhava em todas elas.
**Correção**: renomear a pasta-pai e as subpastas para versões **sem acento**:
- `Repositórios` → `Repositorios`
- `Gestão de pessoas HCM X/Folha X/XT` → `Gestao de pessoas HCM X/Folha X/XT`

> Regra permanente: manter os caminhos dos fontes SEM acento, senão o índice quebra.

## Indexação (codebase-memory)

- Script: `Produto Hub Especialistas IA\scripts\indexar-repositorios.ps1 -Raiz <Repositorios> -Modo fast`.
- Varre a raiz, descobre repos (por `.git`/`pom.xml`/`package.json`), pula os já indexados e
  indexa o resto. Ao fim, regenera o catálogo compacto que os agentes leem.
- Modo `fast`: ~30s por repo; gera grafo de símbolos (classes, métodos, relações) por repositório.
- Índice fica em `~/.cache/codebase-memory-mcp`.

## Ajustes no Hub para a nova estrutura

- `app/api/src/services/pistas-codigo.ts` — `raizFontes()` agora resolve `KIRO_CWD/Repositorios`
  (era `Projetos Plataforma SeniorX`).
- `app/api/.env` — adicionado `FONTES_DIR` apontando para `...\Projetos\Repositorios` (sem acento).
- `app/api/src/services/guardrails.ts` — saiu do "modo ponte" (índice vazio): voltou a priorizar
  o índice (`search_graph`/`get_code_snippet`) e removeu referências ao legado inexistente
  (`gestao-pessoas-fontes`). Novos rótulos usam os repos `snr-*` e as 5 pastas de produto.
- `Agentes/escopo-produtos.md` — reescrito para a estrutura de 5 pastas e repos `snr-*`.
- `scripts/gerar-catalogo-projetos.ps1` — raiz `Repositorios/`; seção "NÚCLEO HCM" (snr-hcm-backend)
  no lugar do antigo "LEGADO HCM".

## Como atualizar os fontes no futuro

Rodar, na VM:
```powershell
cd "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios\scripts"
.\clonar-repos-github.ps1              # atualiza tudo (fetch + reset --hard)
.\clonar-repos-github.ps1 -DryRun      # só mostra a classificação, sem clonar
.\clonar-repos-github.ps1 -Produto hcmx  # só uma pasta (apelidos: hcmx, folha, xt, integrador, plataforma)
```
Depois reindexar:
```powershell
cd "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Produto Hub Especialistas IA\scripts"
.\indexar-repositorios.ps1 -Raiz "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios" -Modo fast
```
