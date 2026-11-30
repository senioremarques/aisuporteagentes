# Scripts de Repositórios — Senior (GitHub)

Automação para **clonar, atualizar e buscar** os repositórios da organização
`senior-sistemas` no **GitHub Enterprise**, usados como base de contexto local
(suporte / IA).

> **Somente leitura.** Todos os scripts usam apenas `clone`, `fetch` e `pull`.
> Nunca fazem `push`, `commit` ou qualquer escrita no GitHub. O usuário é de
> suporte (acesso read-only), e o próprio GitHub recusa escrita.

---

## Pré-requisitos

- **Git** no PATH (`git --version`)
- **GitHub CLI** (`gh`) — instalado em `C:\Program Files\GitHub CLI\gh.exe`
- **Chave SSH** `~/.ssh/id_ed25519` (e-mail corporativo) cadastrada no GitHub
  como *Authentication Key* e autorizada via **SSO** na org `senior-sistemas`
- Autenticação do `gh`: `gh auth login --hostname github.com --git-protocol ssh --web`

Testar a conexão:
```powershell
ssh -T git@github.com
# Esperado: "Hi Evan-Marques_SeniorSA! You've successfully authenticated..."
```

---

## Arquivos

| Arquivo | Função |
|---|---|
| `clonar-repos-github.ps1` | ⭐ Clona/atualiza em massa os repos de produto (filtro de domínio). |
| `atualizar-repos-github.bat` | Wrapper chamado pela tarefa agendada do Windows. |
| `buscar-repos.ps1` | Busca repos por palavra-chave no catálogo e (opcional) clona. |
| `corrigir-tarefa-agendada.ps1` | Reaponta a tarefa agendada p/ o novo `.bat` (requer admin / UAC). |
| `github-repos-cache.json` | Catálogo de todos os repos acessíveis (nome, descrição, sshUrl). |
| `github-repos-sizes.json` | Tamanho de cada repo (p/ estimar disco). |
| `_selecao-clone.txt` | Última lista de repos selecionados pelo filtro (dry-run). |

---

## Uso

### 1. Atualizar o catálogo de repositórios
Sempre que quiser refletir repos novos criados na org:
```powershell
& "C:\Program Files\GitHub CLI\gh.exe" repo list senior-sistemas --limit 5000 `
  --json name,description,sshUrl,isArchived,updatedAt > github-repos-cache.json
```

### 2. Clonar / atualizar em massa (base de produtos)
```powershell
# Ver o que SERIA baixado (nao baixa nada):
.\clonar-repos-github.ps1 -DryRun

# Clonar/atualizar de verdade (clone raso --depth 1, padrao):
.\clonar-repos-github.ps1

# Clone completo (com historico) — ocupa ~2x mais disco:
.\clonar-repos-github.ps1 -ComHistorico
```
Destino padrão: `..\Repositorios-GitHub\`. Repos já existentes são
**atualizados** (`fetch` + `reset --hard` para o estado remoto); novos são
**clonados**. Erros vão para um `clone-log-*.txt`.

**Filtro de escopo:** o script mantém os domínios de Gestão de Pessoas,
Plataforma Senior X, Senior Flow, XT, Acesso/Ponto, etc., e descarta ERP,
Agro, CRM, WMS/TMS, fretes/logística e indústria. Ajuste as listas
`$DominiosDescartar`, `$TermosDescartar` e `$ForcarManter` no topo do script.

### 3. Buscar repositórios por palavra-chave
```powershell
.\buscar-repos.ps1 ponto                     # lista repos com "ponto" no nome
.\buscar-repos.ps1 folha payroll             # qualquer um dos termos (OR)
.\buscar-repos.ps1 gestao-ponto -ETodos      # exige todos os termos (AND)
.\buscar-repos.ps1 carreira -IncluirDescricao   # busca tambem na descricao
.\buscar-repos.ps1 desempenho -Clonar        # ja baixa o que encontrar
```

---

## Atualização automática (tarefa agendada)

A tarefa do Windows **"Atualizar repositórios"** roda `atualizar-repos-github.bat`
(que chama `clonar-repos-github.ps1`) semanalmente.

> **Atenção:** reconfigurar a tarefa exige **administrador**. Se a tarefa ainda
> apontar para o script antigo, rode uma vez (duplo clique → *Executar com
> PowerShell* → aceitar UAC):
> ```
> corrigir-tarefa-agendada.ps1
> ```

---

## Solução de problemas

**`ssh -T git@github.com` falha com "Permission denied"**
Chave não cadastrada ou SSO não autorizado. Confira em
*GitHub → Settings → SSH and GPG keys* e clique em *Configure SSO → Authorize*
para a org `senior-sistemas`.

**`gh` não autenticado**
```powershell
& "C:\Program Files\GitHub CLI\gh.exe" auth login --hostname github.com --git-protocol ssh --web
```
No fluxo, escolha **Skip** ao ser perguntado sobre subir a chave SSH (ela já
está cadastrada), e autorize a org no navegador.

**"Repository not found" em um repo específico**
Seu usuário não tem acesso àquele repositório (controlado por team no GitHub).
Solicite inclusão no team `-read` correspondente.
