# Atualizador de Repositórios Git — Senior HCM

Script para atualizar automaticamente todos os repositórios Git da plataforma Senior HCM com um único clique.

---

## Como Executar

**Duplo clique em `atualizar-repositorios.bat`**

O script irá:
1. Verificar e iniciar o SSH Agent automaticamente
2. Contar todos os repositórios Git encontrados
3. Atualizar cada um exibindo o progresso `[X/TOTAL]`
4. Exibir um resumo completo ao final

> ⚠️ **Alterações locais não commitadas serão descartadas.** Faça commit antes de executar se tiver trabalho em andamento.

---

## Arquivos

| Arquivo | Descrição |
|---------|-----------|
| `atualizar-repositorios.bat` | ⭐ Entrada principal — duplo clique para executar |
| `atualizar-repositorios.ps1` | Script PowerShell com toda a lógica |
| `README.md` | Este arquivo |
| `AGENTS.md` | Documentação de arquitetura do workspace |

---

## Saída do Script

Durante a execução, cada repositório é exibido com seu contador e status:

```
[12/87] hcm-vacation-backend ... OK
  -> Ja estava atualizado (master)

[13/87] hcm-offboarding-request-frontend ... ATUALIZADO
  -> Branch: master

[14/87] hcm-carreira-sucessao-frontend ... PULADO (remote vazio)
```

### Status possíveis

| Status | Cor | Significado |
|--------|-----|-------------|
| `OK` | Verde | Já estava atualizado |
| `ATUALIZADO` | Verde | Baixou commits novos |
| `PULADO` | Magenta | Alterações locais ou remote vazio |
| `CORRIGINDO...` | Amarelo | Auto-corrigindo problema detectado |
| `CORRIGIDO E ATUALIZADO` | Verde | Problema corrigido automaticamente |
| `ERRO` | Vermelho | Falha — veja detalhes abaixo |

---

## Correções Automáticas

O script tenta corrigir automaticamente:

| Problema | Detecção | Ação |
|----------|----------|------|
| Branch renomeado no remote | `no such ref was fetched` | Faz checkout para o branch padrão |
| Remote vazio (repo novo) | `ls-remote` vazio | Classifica como "Pulado" sem erro |
| Refs corrompidas (fetch parcial) | `does not point to a valid object` | Remove refs inválidas e re-fetch |
| Caminhos inválidos no Windows | `error: invalid path` | Configura `sparse-checkout` automático |

---

## Erros que Requerem Ação Manual

### Chave SSH expirando

```
remote: INFO: Your SSH key is expiring soon. Please generate a new key.
```

Gere uma nova chave e cadastre no GitLab:
```powershell
ssh-keygen -t ed25519 -C "seu.email@senior.com.br"
Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub | Set-Clipboard
```
Acesse: https://git.senior.com.br/-/profile/keys

---

### Branch local aponta para branch inexistente no remote

```
Error: Branch 'master' não existe no remote.
```

Acesse o repositório e troque para o branch correto:
```powershell
cd "caminho\para\repositorio"
git fetch --all
git checkout main   # ou o branch correto
```

---

### Repositório com caminhos inválidos no Windows (Flutter/Dart)

```
error: invalid path '.pub/hosted/...'
```

Se a correção automática não funcionar, use WSL ou reclone:
```powershell
cd "pasta-pai-do-repositorio"
Remove-Item -Recurse -Force "nome-do-repositorio"
git clone git@git.senior.com.br:grupo/nome-do-repositorio.git
```

---

### Autenticação HTTPS expirada

```
remote: HTTP Basic: Access denied
```

Converta o remote de HTTPS para SSH:
```powershell
cd "caminho\para\repositorio"
git remote set-url origin git@git.senior.com.br:grupo/repositorio.git
git pull
```

---

## Configuração SSH

O script configura o SSH automaticamente. Se precisar fazer manualmente:

```powershell
# 1. Gerar chave (se não tiver)
ssh-keygen -t ed25519 -C "seu.email@senior.com.br"

# 2. Iniciar o SSH Agent
Set-Service ssh-agent -StartupType Automatic
Start-Service ssh-agent
ssh-add $env:USERPROFILE\.ssh\id_ed25519

# 3. Cadastrar no GitLab
Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub | Set-Clipboard
# Acesse: https://git.senior.com.br/-/profile/keys

# 4. Testar
ssh -T git@git.senior.com.br
# Esperado: "Welcome to GitLab, @seu-usuario!"
```

---

## Parâmetros Avançados (PowerShell)

```powershell
# Modo padrão - força atualização descartando alterações locais
.\atualizar-repositorios.ps1 -ForcarAtualizacao

# Modo interativo - pergunta antes de descartar alterações
.\atualizar-repositorios.ps1 -Interativo

# Especificar pasta raiz manualmente
.\atualizar-repositorios.ps1 -ForcarAtualizacao -CaminhoProjetos "D:\OutraPasta"
```
