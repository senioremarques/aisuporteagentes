# Análise Técnica: Autenticação, Usuário G5/G7 e Domínios Alternativos — Senior X HCM

**Autor:** Evan Marques  
**Data:** 29/06/2026  
**Repositórios analisados:**
- `authentication-backend` — Serviço de autenticação G7
- `user-backend` — Serviço de usuários G7
- `senior-identity` / `senior-identity-keycloak` — IdP Keycloak
- `tenant-service` — Gerenciamento de tenants e configurações
- `ldap-backend` — Serviço LDAP
- `hcm-integracao` — Integrador HCM legado (G5 ↔ G7)
- `integration-backend` — Backend de integração HCM

---

## Sumário

1. [Tipos de Autenticação na Plataforma Senior X](#1-tipos-de-autenticação)
2. [Impacto dos Tipos de Autenticação nos Produtos HCM](#2-impacto-nos-produtos-hcm)
3. [Usuário Integrado G5 (SGU) — Vínculos e Necessidades](#3-usuário-integrado-g5-sgu)
4. [Domínios Alternativos](#4-domínios-alternativos)
5. [Tipos de Autenticação no Integrador HCM](#5-autenticação-no-integrador-hcm)
6. [Migração de Usuário G5 para Outro Tipo de Autenticação](#6-migração-de-tipo-de-autenticação)
7. [Mapa Geral: Usuário entre G5 e G7 e Tipos de Autenticação](#7-mapa-geral)
8. [Repositórios Necessários x Disponíveis](#8-repositórios-necessários)

---

## 1. Tipos de Autenticação

A plataforma Senior X suporta **quatro tipos de autenticação** configuráveis por tenant. A definição é feita no **tenant-service** via `configureTenantAuthenticationSettings` e fica armazenada no model `authType`.

### 1.1 Enumeração `authType` (tenant-service e authentication-backend)

| Tipo | Descrição |
|------|-----------|
| **G7** | Autenticação nativa da plataforma Senior X. Usuário e senha são mantidos inteiramente na base G7 (plataforma cloud). |
| **G5** | Autenticação via SGU (Sistema de Gestão de Usuários) do G5. Os usuários G5 são replicados para a G7 e autenticam usando a senha cadastrada no SGU. |
| **LDAP** | Autenticação via servidor LDAP (ex: Active Directory). Os usuários do LDAP são replicados para a base G7 e autenticam via LDAP. |
| **SAML** | Autenticação via SAML 2.0 (Single Sign-On). Os usuários são criados na G7 sob demanda, no primeiro login via IdP externo. Suporta ADFS como IdP. |

> **Nota:** Existe também `LDAP_AUTH_ONLY` (deprecated), onde os usuários **não** eram replicados para a G7 — apenas autenticavam via LDAP. Não é mais usado em novos tenants.

### 1.2 Modos de Autenticação (`authMode`) — Perspectiva do authentication-backend

| Modo | Descrição |
|------|-----------|
| `LEGACY` | Autenticação legada (G7/G5/LDAP com WSO2 como API Manager) |
| `SENIOR_IDENTITY` | Autenticação via Senior Identity (Keycloak) — modo moderno |
| `SAML` | Autenticação SAML via WSO2 (legado) |
| `SAML_SENIOR_IDENTITY` | Autenticação SAML via Senior Identity (Keycloak) — modo moderno |

### 1.3 Fluxo de Login por Tipo

```
Usuário informa username@domínio + senha
           │
           ▼
authentication-backend recebe requisição
           │
           ▼
  getTenantByDomain(domínio) ──> TenantCache com authenticationTypes
           │
           ▼
  Resolve domínio alias (se aplicável) ──> domínio original do tenant
           │
           ▼
  Busca UserEntity na base local (base G7)
           │
       ┌───┴────────────────────────────────┐
       │                                    │
   user.authenticationType == G5      user.authenticationType == LDAP
       │                                    │
       ▼                                    ▼
 Senha informada é                  Valida credenciais
 criptografada com                  diretamente no
 algoritmo G5 e                     servidor LDAP
 comparada com o hash               externo
 gravado no usuário G7
       │                                    │
       └───────────┬────────────────────────┘
                   │
         user.authenticationType == SAML
                   │
                   ▼
         Bloqueia login via senha
         (SAML users só autenticam via code)
         EXCEÇÃO: admin com flag
         authentication.saml.allow.admin.with.g7
                   │
                   ▼
         SAML → redirect para IdP externo (WSO2 / Keycloak)
         └─> ADFS, Azure AD, Okta, etc.
                   │
                   ▼
         loginWithCode(code) → retorna access_token + refresh_token
```

### 1.4 Autenticação SAML / ADFS — Detalhamento

O SAML é implementado usando o protocolo **SAML 2.0**. A plataforma funciona como **Service Provider (SP)** e o cliente configura um **Identity Provider (IdP)** externo.

**Configurações SAML (record SAMLSettings no tenant-service):**
- `identityProviderEntityId` — ID da entidade do IdP
- `serviceProviderEntityId` — ID da entidade SP (Senior X)
- `loginURL` — URL do IdP para iniciar autenticação
- `logoffURL` — URL do IdP para logout
- `redirectURL` — URL de callback para o SP
- `userNameClaim` — Claim que define o username
- `emailClaim`, `nameClaim` — Claims de e-mail e nome
- `identityProviderPublicCertificate` — Certificado PEM do IdP
- `idpType` — `OTHERS` (padrão) ou **`ADFS`** (Active Directory Federation Services)
- `blockSamlUserCreation` — Bloqueia criação automática de novos usuários via SAML
- `idpActive` — Indica se o SAML é provido via Senior Identity (Keycloak)

**ADFS como IdP SAML:**  
O ADFS é o **Microsoft Active Directory Federation Services**, que age como IdP SAML. Quando `idpType = ADFS`, a plataforma aplica **configurações específicas de compatibilidade** com o protocolo do ADFS (que pode ter comportamentos distintos do SAML padrão). A integração funciona da mesma forma que qualquer SAML, mas com adaptações técnicas para compatibilidade.

### 1.5 Autenticação com MFA (Multi-Fator)

A plataforma suporta MFA com OTP (One-Time Password via Google Authenticator):
- Configurável por tenant e por usuário
- Disponível para tipos G7 e G5
- Após o primeiro `login()`, se MFA habilitado, retorna `mfaInfo.temporaryToken`
- O segundo passo é `loginMFA(temporaryToken, validationCode)` → retorna o access_token final

---

## 2. Impacto nos Produtos HCM

O tipo de autenticação do tenant afeta diretamente **como os colaboradores acessam os produtos HCM** (Painel de Gestão, Admissão Digital, Gestão do Ponto, ATS, etc.).

### 2.1 Impacto Geral por Tipo

| Aspecto | G7 | G5 | LDAP | SAML |
|---------|----|----|------|------|
| Criação de usuário | Manual ou via API | Pelo Integrador HCM (automático) | Via sincronização LDAP | Automático no 1º login |
| Fonte da senha | Plataforma G7 | SGU (G5) | Servidor LDAP | Sem senha (SSO) |
| Troca de senha self-service | ✅ Sim | ⚠️ Depende de `canChangePasswordG5` | ❌ Não (pelo G7) | ❌ Não (gerenciado pelo IdP) |
| Reset de senha | ✅ Sim | ✅ Sim (com flag ativa) | ❌ Não | ❌ Não |
| Personificação | ✅ | ✅ | ✅ | ✅ (com limitações) |
| Autoatendimento HCM | ✅ | ✅ | ✅ | ✅ |

### 2.2 Vínculo Usuário ↔ Colaborador no HCM (UserAccount)

Para que um colaborador **acesse os produtos HCM** (ex: visualizar contracheque, solicitar férias, aprovar documentos), é necessário que exista um registro na tabela `UserAccount` do HCM, vinculando:

```
Usuário Plataforma Senior X (user-backend)
        │
        └──> UserAccount (HCM integration-backend)
                │
                └──> Person/Employee (HCM backend)
```

Sem esse vínculo, o usuário consegue **logar na plataforma**, mas **não acessa as telas do HCM** (Painel de Gestão, Férias, etc.).

**Como é criado o vínculo:**
- **Usuário G5**: O Integrador HCM cria automaticamente o `UserAccount` ao sincronizar o colaborador do G5.
- **Usuário SAML/LDAP/G7**: O vínculo precisa ser criado via `createExternalUserAccount` (integration-backend) ou pelo processo de admissão digital.

### 2.3 Admissão Digital

O produto de Admissão Digital cria usuários diretamente na plataforma G7 com tipo **G7**. O colaborador recebe credenciais próprias da plataforma Senior X.

### 2.4 Gestão do Ponto / Folha de Pagamento

Esses produtos dependem do `UserAccount` para associar o colaborador ao usuário de plataforma. Com tipo G5, a integração é automática. Com outros tipos, exige configuração manual.

### 2.5 Portal do Colaborador (autoatendimento)

O acesso ao portal do colaborador funciona com qualquer tipo de autenticação, desde que:
1. O usuário exista na plataforma Senior X
2. Exista um `UserAccount` vinculando usuário ↔ colaborador

---

## 3. Usuário Integrado G5 (SGU)

### 3.1 O que é o SGU

O **SGU (Sistema de Gestão de Usuários)** é o módulo do G5 (Gestão de Pessoas on-premise Senior) responsável por gerenciar usuários, grupos e permissões no sistema legado. As tabelas principais são:

| Tabela G5 | Descrição |
|-----------|-----------|
| `R034USU` | Cadastro de usuários |
| `R999USU` | Dados binários do usuário (senha criptografada) |
| `R900CPL` | Complemento de pessoas |
| `R034MDL` | Módulos do usuário (flag de acesso ao HCM) |
| `R900PDT` | Pessoas/grupos |
| `R033PES` | Pessoa física |

### 3.2 Fluxo de Sincronização G5 → G7 (Usuários)

```
G5 / SGU (R034USU, R999USU, R034MDL)
         │
         │ Triggers nas tabelas
         ▼
    RTC_PENDENCIES (tabela de pendências)
         │
         │ Integrador HCM (hcm-integracao) polling
         ▼
    SyncUserAccount.prepareData()
         │
         │ PersonMapper.buildUserAccountResource(payload)
         ▼
    UserAccountCreateDTO
    ├── username (codusu → username@domínio)
    ├── personId (vinculo com colaborador HCM)
    ├── userData.dat1/dat2 (dados binários G5 da senha)
    ├── userData.perid/datseq (chave G5)
    └── tenantId
         │
         ▼
    integration-backend → HCM painel-gestao backend
    (cria/atualiza UserAccount + replica usuário na plataforma G7)
         │
         ▼
    user-backend → Usuário criado com authenticationType = G5
    Senha: hash G5 armazenado em base64 (criptografia proprietária G5)
```

### 3.3 Requisitos e Necessidades para Usuário G5

1. **Tipo de autenticação do tenant deve incluir G5**: Configurar via `configureTenantAuthenticationSettings` com `authenticationTypes: [G5]`
2. **Integrador Registrado**: Apenas o integrador HCM registrado pode sincronizar usuários G5 (`changeRegisteredIntegrator`)
3. **Flag R034MDL**: O colaborador precisa ter a flag de acesso ao módulo HCM ativa na tabela `R034MDL`; caso contrário, o fluxo bloqueia a integração
4. **Domínio do usuário G5**: O username integrado do G5 é `codusu@domínio_do_tenant`
5. **Multi-domínio**: Se o tenant tem múltiplos domínios habilitados, o `@` pode aparecer no username G5 — o campo `PLATFORM_MULTIDOMAIN_ENABLED` controla esse comportamento
6. **Senha G5**: A senha é criptografada pelo algoritmo proprietário G5 (G5BinaryHelper) e armazenada como base64 no campo password do usuário G7

### 3.4 Validações Críticas

- **IDs com sufixo `_DELETE_`**: IDs deletados no G5 geram sufixo `_DELETE_2026-03-16...` → causa `NumberFormatException` se não tratado. O integrador precisa validar o formato antes de processar.
- **Data "nula" G5**: Campos de data "nulos" no G5 são gravados como `31/12/1900` → devem ser convertidos para `null` via `G5DateUtils`.
- **Usuário Grupo**: Usuários com ID de grupo (bit `GROUP_MASK` ativo) são ignorados no fluxo de usuários (SyncUserAccount.isGroup())

### 3.5 Sincronização de Credenciais (refreshG5UserCredentials)

O sinal `refreshG5UserCredentials` (user-backend) permite atualizar as credenciais G5 de um ou todos os usuários de um tenant. Usado quando a senha no SGU é alterada e precisa ser refletida no G7.

---

## 4. Domínios Alternativos

### 4.1 Conceito

A plataforma Senior X permite que cada tenant tenha **domínios alternativos** (`altDomains`) além do domínio principal. Isso permite que usuários realizem login usando um domínio diferente do domínio principal do tenant.

**Exemplo:**
```
Tenant principal:   hcm.senior.com.br
Domínio alternativo: empresa.com.br

Login:  joao@empresa.com.br  ──→  Resolvido como  joao@hcm.senior.com.br
```

### 4.2 Tipos de Domínio

| Tipo | Campo | Descrição |
|------|-------|-----------|
| **Domínio Principal** | `tenantDomain` | Domínio definitivo do tenant (ex: `hcm.senior.com.br`) |
| **Domínios Alternativos** | `altDomains` | Lista de domínios que mapeiam para o tenant (ex: `empresa.com.br`) |
| **Alias de Domínio** | `domainAlias` | Alias único de domínio para o tenant (um por tenant, ex: `empresa.com.br`) |
| **Alias de Tenant** | `tenantAlias` | Alias para o nome do tenant |

### 4.3 Como Configurar Domínios Alternativos

**Criação do Tenant:**
```json
POST platform/tenant/createTenant
{
  "tenantName": "minhaemp",
  "tenantDomain": "minhaemp.senior.com.br",
  "altDomains": ["empresa.com.br", "minhaemp.com.br"]
}
```

**Atualização de Configurações Gerais (apenas master):**
```json
POST platform/tenant/configureTenantGeneralSettings
{
  "tenantDomain": "minhaemp.senior.com.br",
  "altDomains": ["empresa.com.br"]
}
```
> ⚠️ **Importante:** O campo `altDomains` em `configureTenantGeneralSettings` **só é considerado quando chamado por usuário de tenant master**.

**Configuração de Alias (domainAlias):**
```json
POST platform/tenant/configureTenantAliasSettings
{
  "tenantDomain": "minhaemp.senior.com.br",
  "domainAlias": "empresa.com.br",
  "tenantAlias": "minhaemp"
}
```

**Remoção do alias:**
```json
POST platform/tenant/removeTenantAliasSettings
{
  "tenantDomain": "minhaemp.senior.com.br"
}
```

### 4.4 Comportamento de Resolução do Domínio no Login

Quando um usuário realiza login com um domínio alternativo:

```java
// TenantAliasUtils.java
public String getOriginalUsername(TenantCache tenant, String usernameWithDomain) {
    if (usernameWithDomain != null && isAlias(tenant, usernameWithDomain)) {
        return usernameWithDomain.replace(tenant.getDomainAlias(), tenant.getTenantDomain());
    }
    return usernameWithDomain;
}
```

**Fluxo:**
```
1. Usuário informa: joao@empresa.com.br
2. getTenantByDomain("empresa.com.br") → encontra tenant minhaemp.senior.com.br
3. isAlias(tenant, "joao@empresa.com.br") → TRUE (empresa.com.br == domainAlias)
4. originalUser = "joao@empresa.com.br".replace("empresa.com.br", "minhaemp.senior.com.br")
              = "joao@minhaemp.senior.com.br"
5. Busca UserEntity com username = "joao@minhaemp.senior.com.br" (domínio ORIGINAL)
6. Autenticação acontece com o domínio ORIGINAL internamente
7. Token gerado com username do domínio ORIGINAL
```

> **Conclusão crítica:** Internamente, o sistema **sempre usa o domínio principal do tenant** para identificar o usuário. O domínio alternativo é apenas uma forma de entrada — é transparente ao usuário final mas resolvido imediatamente no início do processo de login.

### 4.5 Comportamento dos altDomains vs domainAlias

| Aspecto | `altDomains` | `domainAlias` |
|---------|-------------|---------------|
| Quantidade | Múltiplos | Um único |
| Usado para | Roteamento de requisições / resolução de tenant | Substituição de domínio no username durante login |
| Evento | `tenantAltDomainsChanged` | Sem evento específico |
| Sincroniza com IdP | Sim (`syncAliasDomainWithIdp`) | N/A |

### 4.6 Impacto nos Usuários G5 com Domínio Alternativo

Quando um tenant com usuários G5 tem `domainAlias` configurado:

- O username do usuário na base G7 é armazenado com o **domínio principal** (`minhaemp.senior.com.br`)
- O login pode ser feito com o domínio alternativo (`empresa.com.br`)
- A resolução acontece no `TenantAliasUtils.getOriginalUsername()` antes de qualquer busca na base

> **Cenário de erro comum:** Se o integrador G5 sincronizou o usuário com o domínio alternativo (em vez do principal), o login com o domínio principal vai falhar com "usuário não encontrado". O campo `PLATFORM_MULTIDOMAIN_ENABLED` no integrador controla como o username é formado.

---

## 5. Autenticação no Integrador HCM

### 5.1 Visão Geral

O Integrador HCM (hcm-integracao) é uma aplicação **Java on-premise** que roda no ambiente do cliente e sincroniza dados do G5 para o G7. Para autenticar na plataforma Senior X (G7), o integrador usa **Application Key** (loginWithKey), não um usuário humano.

> O integrador não usa `login(username, password)` — usa `loginWithKey(accessKey, secret, tenantName)` com uma Application criada no application-management da plataforma.

### 5.2 Comportamento por Tipo de Autenticação do Tenant

#### 5.2.1 Tipo G5

Quando o tenant está configurado com `authType = G5`:

```
G5 (SGU) → Integrador HCM → G7
```

**O que acontece:**
- O Integrador lê usuários da `R034USU`, `R999USU`, `R034MDL`, `R900CPL`
- Constrói `UserAccountCreateDTO` com os dados binários da senha (`dat1`/`dat2`)
- Envia para o `integration-backend` do HCM, que:
  1. Cria/atualiza o `UserAccount` vinculando colaborador ↔ usuário
  2. Cria/atualiza o usuário na base G7 com `authenticationType = G5`
  3. Armazena a senha G5 (criptografada em base64 com algoritmo proprietário G5)
- Na próxima sincronização, se a senha G5 mudar, o usuário é atualizado na G7

**Requisito:** O tenant **deve ter** `authType G5` nas configurações de autenticação.

**Senha G5:**
- O algoritmo `G5BinaryHelper.encryptUserPassword(username, password)` criptografa a senha informada
- O hash é comparado com o que foi replicado do SGU
- Se o usuário alterar a senha no G7 (`canChangePasswordG5 = true`), a senha G7 tem precedência **até** a próxima sincronização do SGU

#### 5.2.2 Tipo SAML

Quando o tenant está configurado com `authType = SAML`:

**Criação de usuário:**
- O integrador **não cria usuários diretamente** com tipo SAML
- Usuários SAML são criados no **primeiro login** (on-demand) via `configureSAMLUser(accessToken)` no user-backend
- O integrador ainda pode criar `UserAccount` via `createExternalUserAccount`, mas o usuário da plataforma precisa já existir (criado pelo primeiro login SAML)

**Fluxo de autenticação SAML:**
```
1. Usuário acessa plataforma Senior X
2. authentication-backend detecta tenant com SAML
3. Redireciona para URL de login do IdP (ADFS/Azure AD/etc.)
4. IdP autentica o usuário com as credenciais corporativas
5. IdP retorna SAML Response com assertions (claims)
6. authentication-backend valida o SAML Response
7. Se usuário não existe na G7 e blockSamlUserCreation = false → cria usuário com tipo SAML
8. Login completo → retorna access_token
```

**Impacto no HCM Integrador:**
- Com SAML, o integrador precisa de uma estratégia diferente para associar os colaboradores G5 aos usuários da plataforma
- O vínculo `UserAccount` pode ser criado via `createExternalUserAccount` usando o username SAML do colaborador
- **Condição crítica:** O username usado no SAML (via claim) precisa corresponder ao username cadastrado no SGU para que o integrador faça a correspondência

#### 5.2.3 Tipo ADFS

O ADFS é implementado como um subtipo de SAML:

```
idpType = ADFS (dentro de SAMLSettings)
authType do tenant = SAML
```

**Comportamento específico do ADFS:**
- A plataforma aplica configurações de compatibilidade adicionais para o protocolo ADFS
- As claims do ADFS podem ter formatos diferentes (ex: `http://schemas.xmlsoap.org/ws/2005/05/identity/claims/upn` para username)
- O campo `userNameClaim` em `SAMLSettings` deve ser configurado com a claim correta do ADFS
- `assertionSigning`, `authenticationRequestSigning` podem precisar de ajuste

**Do ponto de vista do integrador HCM com ADFS:**
- Idêntico ao SAML — o integrador não diferencia SAML de ADFS
- A autenticação do usuário final é gerenciada inteiramente pelo ADFS/Active Directory
- O integrador ainda é responsável por criar o `UserAccount` vinculando colaboradores G5 com os usuários SAML/ADFS

#### 5.2.4 Tipo LDAP

Quando o tenant está configurado com `authType = LDAP`:

**Fluxo:**
```
1. Servidor LDAP configurado em configureTenantLDAPSettings
2. Sincronização: synchronizeLDAPUsers() replica usuários LDAP para base G7
   - Usuários criados com authenticationType = LDAP
   - Senha "fake" na G7 (senha real está no LDAP)
3. Login: ldapAuthentication.getTokenByUserAndPassword()
   - Valida credenciais diretamente no servidor LDAP externo
   - Token G7 gerado após validação LDAP bem-sucedida
```

**Impacto no HCM Integrador:**
- Com LDAP, o integrador HCM ainda sincroniza colaboradores/usuários
- O username G5 (SGU) precisa coincidir com o username LDAP para o vínculo funcionar
- O `UserAccount` pode ser criado normalmente pelo integrador se o usuário LDAP já existir na G7

---

## 6. Migração de Tipo de Autenticação

### 6.1 Migrar de G5 para G7 (Nativo)

Este é o cenário mais comum quando o cliente abandona o G5 on-premise e passa a gerenciar usuários inteiramente no G7.

**Processo técnico:**

**Passo 1 — Garantir que os usuários tenham senha G7**
```
Os usuários G5 têm apenas a senha G5 (hash proprietário).
Para autenticar como G7, precisam de uma senha G7 nativa.
Opção A: Forçar troca de senha no próximo login (changePassword = true)
Opção B: Gerar e enviar link de redefinição de senha (requestPasswordChange)
```

**Passo 2 — Alterar tipo de autenticação dos usuários**
```json
// Sinal: platform/user/alterAuthenticationTypeAllUsers
{
  "currentAuthenticationType": "G5",
  "newAuthenticationType": "G7"
}
// OU para lista específica:
// platform/user/listUsersAlterTypeAuthentication
{
  "currentAuthenticationType": "G5",
  "newAuthenticationType": "G7",
  "users": ["joao@minhaemp.senior.com.br", ...]
}
```

**Passo 3 — Atualizar configuração do tenant**
```json
POST platform/tenant/configureTenantAuthenticationSettings
{
  "tenantDomain": "minhaemp.senior.com.br",
  "authenticationTypes": ["G7"]
}
```

**Passo 4 — Parar o Integrador HCM (opcional)**
- Se não for mais usar o G5, o integrador pode ser desativado
- Os `UserAccount` criados anteriormente continuam válidos

> ⚠️ **Atenção:** Usuários G5 que não trocaram a senha ficarão sem acesso após a mudança para G7, pois o hash G5 não é compatível com autenticação G7. É crucial garantir que todos os usuários trocaram ou receberam uma senha G7 antes da migração.

### 6.2 Migrar de G5 para SAML

**Passo 1 — Configurar SAML no tenant**
```json
POST platform/tenant/configureTenantSAMLSettings
{
  "tenantDomain": "minhaemp.senior.com.br",
  "samlSettings": {
    "identityProviderEntityId": "...",
    "loginURL": "https://adfs.empresa.com.br/...",
    "redirectURL": "...",
    "idpType": "ADFS",
    "userNameClaim": "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/upn"
  }
}
```

**Passo 2 — Alterar tipo de autenticação para SAML**
```json
{
  "currentAuthenticationType": "G5",
  "newAuthenticationType": "SAML"
}
```

**Passo 3 — Primeiro login dos usuários via SAML**
- Usuários acessam a plataforma e são redirecionados para o IdP
- Se `blockSamlUserCreation = false`: usuários são criados automaticamente na G7
- O `UserAccount` precisa ser re-vinculado se o username SAML difere do G5

**Passo 4 — Re-associar UserAccounts (se necessário)**
- Se o username SAML ≠ username G5, usar `createExternalUserAccount` para criar novos vínculos
- Remover vínculos antigos com `deleteExternalUserAccount`

### 6.3 Migrar de G5 para LDAP

Processo similar ao SAML:
1. Configurar LDAP via `configureTenantLDAPSettings`
2. Sincronizar usuários LDAP via `synchronizeLDAPUsers`
3. Alterar tipo de autenticação via `alterAuthenticationTypeAllUsers`
4. Configurar tenant com `authenticationTypes: [LDAP]`

### 6.4 Considerações Importantes na Migração

| Risco | Descrição | Mitigação |
|-------|-----------|-----------|
| Usuários sem acesso | Usuários G5 sem senha G7 após migração | Forçar reset de senha antes |
| Vínculos UserAccount quebrados | Username diferente no novo auth provider | Recriar UserAccounts com novos usernames |
| Integrador ainda ativo | Integrador G5 pode reverter alterações | Desativar integrador ou remover fluxo de usuários |
| Usuários admin sem acesso | Admin SAML sem permissão G7 | Habilitar `authentication.saml.allow.admin.with.g7` |

---

## 7. Mapa Geral

### 7.1 Diagrama Geral de Usuários G5 ↔ G7

```
┌────────────────────────────────────────────────────────────────────────────┐
│                          AMBIENTE G5 (On-Premise)                          │
│                                                                            │
│  SGU (Sistema de Gestão de Usuários)                                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │ R034USU  │  │ R999USU  │  │ R034MDL  │  │ R900CPL  │  │ R033PES  │    │
│  │ Usuários │  │ Bin/Senha│  │ Módulos  │  │ Compl.   │  │ Pessoas  │    │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────┘  └──────────┘    │
│       │              │              │                                       │
│       └──────────────┴──────────────┘                                     │
│                          │ Triggers                                        │
│                    ┌─────▼──────┐                                         │
│                    │RTC_PENDENCIES│                                        │
│                    └─────┬──────┘                                         │
└──────────────────────────│─────────────────────────────────────────────────┘
                           │ Polling (hcm-integracao)
                           ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                     INTEGRADOR HCM (On-Premise)                            │
│                                                                            │
│  SyncUserAccount / UserAccountFlow                                         │
│  ├── PersonMapper.buildUserAccountResource(payload)                        │
│  ├── Validação de username (sem '/', sem espaços)                          │
│  ├── Verificação de flag R034MDL (módulo HCM)                             │
│  └── Criptografia da senha G5 (G5BinaryHelper)                            │
│                          │                                                 │
│           loginWithKey(accessKey, secret, tenantId)                        │
│                          │                                                 │
└──────────────────────────│─────────────────────────────────────────────────┘
                           │ HTTPS (integration-backend API)
                           ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                        PLATAFORMA SENIOR X (G7 - Cloud)                    │
│                                                                            │
│  ┌───────────────────────────────────────────────────────────────────┐    │
│  │                    integration-backend (HCM)                       │    │
│  │  integrationBatch / UserAccountBatch                               │    │
│  │  ├── Cria/atualiza UserAccount (vínculo user ↔ colaborador)        │    │
│  │  └── Chama user-backend para criar/atualizar usuário               │    │
│  └───────────────────────┬───────────────────────────────────────────┘    │
│                           │                                                │
│  ┌────────────────────────▼──────────────────────────────────────────┐    │
│  │                    user-backend                                    │    │
│  │  Usuário criado com authenticationType = G5                        │    │
│  │  Password = hash G5 em base64                                      │    │
│  │  Username = codusu@domínio_principal_tenant                        │    │
│  └───────────────────────┬───────────────────────────────────────────┘    │
│                           │                                                │
│  ┌────────────────────────▼──────────────────────────────────────────┐    │
│  │                 authentication-backend                             │    │
│  │  Login G5:                                                         │    │
│  │  1. Resolve domínio (alias → principal se necessário)              │    │
│  │  2. Busca UserEntity (authenticationType = G5)                     │    │
│  │  3. Criptografa senha informada com G5BinaryHelper                 │    │
│  │  4. Compara com hash armazenado                                    │    │
│  │  5. Se OK → gera access_token + refresh_token                      │    │
│  └───────────────────────────────────────────────────────────────────┘    │
│                                                                            │
│  tenant-service: authenticationTypes = [G5]                                │
│  TenantCache: domainAlias, altDomains, canChangePasswordG5                 │
└────────────────────────────────────────────────────────────────────────────┘
```

### 7.2 Mapa de Tipos de Autenticação e Comportamentos

```
TIPO        SENHA     ORIGEM        CRIAÇÃO       INTEGRADOR   SAML IdP
────────    ──────    ──────        ───────       ──────────   ────────
G7          G7        Plataforma    Manual/API    ❌ Não        ❌
G5          G5/SGU    on-premise    Integrador    ✅ Sim        ❌
LDAP        LDAP AD   Servidor AD   LDAP Sync     ⚠️ Externo   ❌
SAML        IdP       IdP externo   1º Login      ⚠️ Externo   ✅ (ADFS/Azure)
```

### 7.3 Diagrama de Decisão de Autenticação

```
Usuário informa username@domínio + senha (ou code SAML)
           │
    ┌──────▼──────┐
    │  Resolução  │── domínio é alias? → substituir pelo domínio principal
    │  de Domínio │── domínio é altDomain? → encontrar tenant correto
    └──────┬──────┘
           │
    ┌──────▼──────────────────────────┐
    │ Verificar authenticationType    │
    │ do usuário na base G7           │
    └──────┬──────────────────────────┘
           │
    ┌──────▼──────┐    ┌─────────────┐    ┌───────────┐    ┌──────────────┐
    │     G7      │    │     G5      │    │   LDAP    │    │    SAML      │
    │  Valida pwd │    │ Criptografa │    │ Valida no │    │ Bloqueia pwd │
    │  na base G7 │    │ com alg. G5 │    │ servidor  │    │ Redireciona  │
    │             │    │ Compara hash│    │ LDAP ext. │    │ para IdP     │
    └──────┬──────┘    └──────┬──────┘    └─────┬─────┘    └──────┬───────┘
           │                  │                  │                 │
           └──────────────────┴──────────────────┴─────────────────┘
                                       │
                              ┌────────▼────────┐
                              │  Gera JWT Token │
                              │  access_token + │
                              │  refresh_token  │
                              └─────────────────┘
```

---

## 8. Repositórios Necessários

### 8.1 Repositórios Presentes no Workspace

Os repositórios abaixo foram analisados e estão presentes:

| Repositório | Localização | Status |
|-------------|-------------|--------|
| `authentication-backend` | Autenticacao e Identidade | ✅ Presente |
| `user-backend` | Autenticacao e Identidade | ✅ Presente |
| `senior-identity` | Autenticacao e Identidade | ✅ Presente |
| `senior-identity-keycloak` | Autenticacao e Identidade | ✅ Presente |
| `ldap-backend` | Autenticacao e Identidade | ✅ Presente |
| `tenant-service` | Plataforma Core | ✅ Presente |
| `hcm-integracao` | Integrador HCM | ✅ Presente |
| `integration-backend` | Integrador HCM | ✅ Presente |
| `hcm-legacy-integration-manager-backend` | Integrador HCM | ✅ Presente |

### 8.2 Repositórios de Suporte

| Repositório | Localização | Status | Relevância |
|-------------|-------------|--------|------------|
| `login-backend` | Autenticacao e Identidade | ✅ Presente | Login intermediário |
| `login-control` | Autenticacao e Identidade | ✅ Presente | Rate limiting login |
| `usuarios-backend` | Autenticacao e Identidade | ✅ Presente | Serviço legado de usuários |
| `platform-backend` | Plataforma Core | ✅ Presente | Core da plataforma |
| `management-panel-backend` | Painel de Gestão | ✅ Presente | Produtos HCM |

### 8.3 Observações sobre Repositórios

- **`hcm-legacy-integration-database-backend`** e **`hcm-legacy-integration-orchestrator-backend`**: Presentes — parte da nova arquitetura do Integrador HCM (legacy integration)
- **`pendency-legacy-backend`**: Presente — gerencia as pendências de sincronização
- **`gestao-pessoas-delphi`** e **`gestao-pessoas-utils`**: Presentes — utilitários do G5

> A análise foi realizada inteiramente com os repositórios disponíveis no workspace. Não foi necessário clonar repositórios adicionais para cobrir os temas solicitados.

---

## Pontos de Atenção e Perguntas Frequentes

### ❓ "O usuário consegue logar mas não acessa as telas do HCM"
**Causa:** Falta o registro `UserAccount` na base HCM.  
**Solução:** Verificar se o integrador G5 criou o `UserAccount`, ou criar manualmente via `createExternalUserAccount`.

### ❓ "Após configurar SAML, o admin não consegue logar"
**Causa:** Usuários SAML não podem logar com senha.  
**Solução:** Habilitar a propriedade `authentication.saml.allow.admin.with.g7 = true` no `authentication-backend`.

### ❓ "Usuário G5 não está sendo sincronizado"
**Possíveis causas:**
1. Flag `R034MDL` desativada para o módulo HCM — o integrador bloqueia a integração
2. Username do usuário contém `/`, espaços, ou `@` sem multi-domínio habilitado
3. ID do usuário no G5 tem sufixo `_DELETE_` — foi deletado no G5
4. O integrador não está registrado como integrador HCM (`changeRegisteredIntegrator`)

### ❓ "Qual domínio fica gravado no username do usuário G5 na G7?"
**Resposta:** O **domínio principal do tenant** (`tenantDomain`). O integrador usa o domínio principal, não o alias. Se o tenant tem `domainAlias`, o login pode ser feito com o alias, mas internamente o sistema resolve para o domínio principal.

### ❓ "Posso ter G5 e SAML ao mesmo tempo no mesmo tenant?"
**Resposta:** Sim, o campo `authenticationTypes` aceita múltiplos valores. Cada usuário tem seu próprio `authenticationType`. A plataforma direciona cada usuário para o fluxo correto com base no tipo individual do usuário.

### ❓ "O que é o `domainAlias` vs `altDomains`?"
- **`altDomains`**: Lista de domínios alternativos — usados para **roteamento e resolução do tenant** (ex: qual tenant responde por `empresa.com.br`)
- **`domainAlias`**: Alias único — usado especificamente para **substituição do domínio no username** durante o login (resolve alias → domínio principal)

---

*Documento gerado com base em análise de código-fonte dos repositórios do workspace Senior X HCM.*
