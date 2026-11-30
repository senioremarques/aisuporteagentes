# 🔧 Guia: Atualizar Repositórios com Tratamento de Conflitos

## 📌 Problema Identificado

Seu script original não tratava **merge conflicts** automaticamente. Quando há mudanças conflitantes entre branches locais e remotas, o `git pull` falha e o script reporta erro genérico.

**Exemplo do erro:**
```
Auto-merging CHANGELOG.md
CONFLICT (content): Merge conflict in CHANGELOG.md
Automatic merge failed; fix conflicts and then commit the result.
```

---

## ✅ Solução 1: Ação Imediata (para hcm-integracao)

Execute no PowerShell **como admin** dentro do repositório em conflito:

```powershell
# Navegue até o repo
cd "C:\Users\evan.marques\Desktop\Workstation\Projetos\Projetos Plataforma SeniorX\hcm-integracao"

# Escolha UMA das opções:

# OPÇÃO A: Usar versão REMOTA (GitLab) - descarta mudanças locais
git merge --abort
git pull --strategy-option theirs
echo "✓ Conflito resolvido usando versão remota"

# OU

# OPÇÃO B: Usar versão LOCAL - mantém mudanças locais
git merge --abort
git pull --strategy-option ours
echo "✓ Conflito resolvido usando versão local"

# OU

# OPÇÃO C: Ver o que mudou
git diff --name-only --diff-filter=U
```

---

## 🚀 Solução 2: Script Melhorado (atualizar-repositorios-v2.ps1)

Este novo script resolve automaticamente merge conflicts com 3 estratégias:

### **Uso Básico:**

```powershell
# Resolve conflitos automaticamente (versão remota - padrão)
cd "C:\Users\evan.marques\Desktop\Workstation\Projetos\Projetos Plataforma SeniorX\scripts"
.\atualizar-repositorios-v2.ps1 -ResolverConflitos
```

### **Opções Avançadas:**

```powershell
# Estratégia: Usar versão REMOTA (GitLab) para todos os conflitos
.\atualizar-repositorios-v2.ps1 -ResolverConflitos -EstrategiaConflito remote

# Estratégia: Usar versão LOCAL para todos os conflitos
.\atualizar-repositorios-v2.ps1 -ResolverConflitos -EstrategiaConflito local

# Estratégia: Abortar merge e não atualizar repos com conflitos
.\atualizar-repositorios-v2.ps1 -ResolverConflitos -EstrategiaConflito abort

# Forçar atualização (reset hard) E resolver conflitos
.\atualizar-repositorios-v2.ps1 -ForcarAtualizacao -ResolverConflitos
```

---

## 📊 Estratégias Explicadas

| Estratégia | Comando | Uso | Resultado |
|-----------|---------|-----|-----------|
| **remote** | `git pull -X theirs` | ✅ Padrão recomendado | Usa versão do GitLab (descarta local) |
| **local** | `git pull -X ours` | Quando mudanças locais são importantes | Mantém versão local |
| **abort** | `git merge --abort` | Resolver manualmente depois | Cancela o pull, mantém estado anterior |

---

## 🔍 Entendendo a Saída do Script

```
✓ Repositório com sucesso:
  • meu-repo OK (atualizado)

✓ Repositório com conflito RESOLVIDO:
  • hcm-integracao CONFLITO (merge conflicts)
    [Detectado] Merge conflict detectado
    [Tentando] Resolvendo com estratégia: remote
    [Sucesso] Conflito resolvido e merge concluído!
  • hcm-integracao RESOLVIDO ✓

⚠ Repositório com conflito NÃO resolvido:
  • hcm-integracao CONFLITO (merge conflicts)
    Use: -ResolverConflitos para tentar resolução automática
```

---

## 🛠️ Comparação: Script Original vs V2

### Original
- ❌ Não trata merge conflicts
- ❌ Falha com erro genérico
- ⚠️ Requer intervenção manual

### V2
- ✅ Detecta merge conflicts automaticamente
- ✅ Resolve com 3 estratégias diferentes
- ✅ Continua atualizando outros repos
- ✅ Relatório claro do que foi resolvido

---

## 🆘 Se Ainda Houver Problemas

### Repositório com muitos conflitos não resolvidos:

```powershell
cd seu-repo-com-conflito

# Ver quais arquivos têm conflitos
git diff --name-only --diff-filter=U

# Ver o conflito específico
git diff seu-arquivo.java

# Resolver MANUALMENTE:
# 1. Abra o arquivo
# 2. Procure por: <<<<<<< HEAD ... ======= ... >>>>>>> origin/branch
# 3. Escolha qual versão manter
# 4. Remova os marcadores

# Depois confirme a resolução:
git add .
git commit -m "Conflito resolvido"
```

### Remote vazio (hcm-carreira-sucessao-frontend):

Este repositório foi criado no GitLab mas nunca recebeu commits. Opções:

```powershell
# Opção 1: Clonar novamente (se souber a URL)
git clone https://git.senior.com.br/gestao-pessoas/hcm-carreira-sucessao-frontend

# Opção 2: Criar branch inicial
cd hcm-carreira-sucessao-frontend
git checkout --orphan main
git add .
git commit -m "Commit inicial"
git push -u origin main

# Opção 3: Deletar e ignorar por enquanto
# (Repositório vazio não prejudica outros)
```

---

## 💡 Dicas

1. **Backup antes de usar `-ForcarAtualizacao`**: Essa opção usa `git reset --hard`, descarta mudanças locais
2. **Verifique git config**: Alguns conflitos podem ser causados por configuração de line endings
   ```powershell
   git config --list | grep -i core.safecrlf
   ```
3. **Merge strategy conflicts**: Se o problema persistir, pode ser necessário:
   ```powershell
   git merge --abort
   git pull --no-edit --strategy-option patience
   ```

---

## 📝 Próximos Passos

1. ✅ Execute a solução imediata para **hcm-integracao**
2. ✅ Teste o script v2 com `-ResolverConflitos`
3. ✅ Se funcionar, substitua o script original
4. ✅ Agende atualização regular: `Task Scheduler` + script v2

---

**Criado em:** 2026-07-10  
**Versão:** 2.0  
**Status:** Pronto para uso
