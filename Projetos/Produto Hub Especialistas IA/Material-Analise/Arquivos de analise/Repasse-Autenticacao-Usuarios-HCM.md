# Repasse Interno — Autenticação, Usuários G5/G7 e Domínios Alternativos
### Senior X · Plataforma HCM · Gestão de Pessoas

> **Público:** Time de produto, suporte e desenvolvimento  
> **Objetivo:** Entender como funciona a autenticação na plataforma, o vínculo do usuário G5 com o G7, o comportamento de domínios alternativos e os impactos de cada tipo de autenticação nos produtos HCM.

---

## Parte 1 — Tipos de Autenticação da Plataforma

A plataforma Senior X permite que cada empresa (tenant) escolha **como seus usuários vão se autenticar**. Existem quatro tipos disponíveis:

---

### 🔑 G7 — Autenticação Nativa da Plataforma

**O que é:**
A autenticação padrão da plataforma Senior X. O usuário cria sua senha diretamente na plataforma e é gerenciado inteiramente pelo G7.

**Como funciona:**
1. O usuário cadastra uma senha no sistema
2. Na tela de login, informa `usuário@domínio` e senha
3. A plataforma valida a senha internamente e concede acesso

**Características:**
- Senha 100% gerenciada pelo G7
- O próprio usuário pode trocar a senha pelo portal
- Suporta MFA (autenticação em dois fatores via Google Authenticator)
- Usuário pode ser criado manualmente ou via integração

---

### 🔑 G5 — Autenticação via Sistema Legado Senior (SGU)

**O que é:**
O usuário tem sua senha gerenciada pelo **SGU — Sistema de Gestão de Usuários** do G5 (sistema Senior on-premise instalado na empresa). A senha do usuário na plataforma **espelha** a senha do sistema legado.

**Como funciona:**
1. O Integrador HCM (software instalado no servidor do cliente) lê os usuários do G5
2. Replica esses usuários na plataforma Senior X com o tipo "G5"
3. A senha do usuário no G5 é sincronizada e armazenada de forma segura na plataforma
4. Na tela de login, o usuário informa `usuário@domínio` e a mesma senha do G5
5. A plataforma compara a senha informada com a senha sincronizada do G5

**Características:**
- Senha gerenciada pelo sistema G5 (SGU)
- Se a senha for alterada no G5, na próxima sincronização a plataforma é atualizada
- É possível permitir que o usuário troque a senha pela plataforma — porém, **se o G5 sincronizar novamente, a senha do G5 volta a valer**
- Depende do Integrador HCM estar rodando e configurado corretamente

---

### 🔑 LDAP — Autenticação via Servidor de Diretório (Active Directory)

**O que é:**
Os usuários são autenticados pelo servidor **LDAP** da empresa (geralmente o Active Directory — AD). A senha nunca passa pela plataforma Senior X — vai diretamente para o servidor AD.

**Como funciona:**
1. A empresa configura a conexão com seu servidor LDAP na plataforma
2. A plataforma sincroniza os usuários do LDAP para a base do Senior X
3. Na tela de login, o usuário informa `usuário@domínio` e a senha corporativa
4. A plataforma repassa as credenciais para o servidor LDAP externo
5. Se o LDAP confirmar, a plataforma concede o acesso

**Características:**
- Senha gerenciada pelo servidor Active Directory da empresa
- O usuário usa a mesma senha que usa para entrar no computador da empresa
- **Não é possível trocar a senha pelo portal Senior X** — precisa ser feita no AD
- A sincronização de usuários precisa ser executada para que novos usuários apareçam na plataforma

---

### 🔑 SAML — Autenticação via Identidade Corporativa (SSO)

**O que é:**
O usuário é autenticado por um **Provedor de Identidade (IdP) externo**, como o **ADFS (Microsoft)**, **Azure Active Directory**, **Okta** ou outros. É o modelo de **Single Sign-On (SSO)** — o usuário já autenticado no ambiente corporativo não precisa digitar senha novamente.

**Como funciona:**
1. O usuário acessa a tela de login da plataforma
2. A plataforma detecta que o tenant usa SAML e **redireciona para a tela de login do IdP** (ex: página de login do Office 365)
3. O usuário faz login com suas credenciais corporativas no IdP
4. O IdP confirma a identidade e devolve o resultado para a plataforma
5. A plataforma cria ou atualiza o usuário automaticamente e concede acesso
6. **O usuário é criado automaticamente na plataforma no primeiro login** (se a criação automática estiver habilitada)

**Características:**
- O usuário **não tem senha na plataforma Senior X** — tudo é gerenciado pelo IdP
- Ideal para empresas que já usam SSO corporativo
- Usuários são criados automaticamente no primeiro acesso
- Suporta MFA configurado no próprio IdP (AD, Azure, etc.)
- O administrador pode **bloquear a criação automática de usuários** via SAML, caso queira controle manual

#### O que é ADFS?
O **ADFS (Active Directory Federation Services)** é o serviço de federação de identidade da Microsoft. Ele age como um **IdP SAML** — ou seja, quando uma empresa usa ADFS, o tipo de autenticação na plataforma é **SAML**, e o ADFS é configurado como o provedor responsável por autenticar os usuários. O ADFS tem algumas particularidades técnicas em relação ao padrão SAML, e a plataforma possui um tratamento específico para ele.

---

### Resumo Comparativo

| Característica | G7 | G5 | LDAP | SAML/ADFS |
|---|---|---|---|---|
| Senha gerenciada por | Plataforma Senior X | Sistema G5 (SGU) | Active Directory | IdP Externo (ADFS, Azure) |
| O usuário pode trocar a senha no portal? | ✅ Sim | ⚠️ Depende da configuração | ❌ Não | ❌ Não |
| Usuário é criado automaticamente? | ❌ Manual | ✅ Via Integrador HCM | ⚠️ Via sincronização LDAP | ✅ No primeiro login |
| Precisa do Integrador HCM? | ❌ Não | ✅ Sim | ❌ Não (usa LDAP sync) | ❌ Não |
| Login com senha? | ✅ Sim | ✅ Sim | ✅ Sim | ❌ Não (redireciona para IdP) |
| Suporta MFA na plataforma? | ✅ Sim | ✅ Sim | ❌ Não | ⚠️ Via IdP externo |

> **Nota:** Um tenant pode ter **mais de um tipo de autenticação** ativo ao mesmo tempo. Cada usuário individual tem o seu tipo definido. Por exemplo: a maioria dos usuários com G5, e o administrador com G7.

---

## Parte 2 — O Usuário G5 e o Vínculo com o HCM

### 2.1 O que é o SGU

O **SGU (Sistema de Gestão de Usuários)** é o módulo dentro do G5 (sistema legado Senior on-premise) que gerencia os usuários, suas senhas e permissões de acesso ao sistema. Quando uma empresa usa o G5, todos os colaboradores têm um cadastro de usuário no SGU.

---

### 2.2 Como o Usuário G5 Chega à Plataforma

O processo completo de levar um usuário do G5 para a plataforma Senior X (G7) envolve três etapas:

```
╔══════════════════════════════╗
║   G5 (Sistema on-premise)    ║
║   SGU — Cadastro de usuários ║
╚══════════════╤═══════════════╝
               │
               │ Alterações no G5 ficam registradas
               │ em uma tabela de pendências
               │
╔══════════════▼═══════════════╗
║   Integrador HCM             ║
║   (Instalado no servidor     ║
║    do cliente)               ║
╚══════════════╤═══════════════╝
               │
               │ O integrador processa as pendências
               │ e envia para a plataforma via API
               │
╔══════════════▼═══════════════╗
║   Plataforma Senior X (G7)   ║
║   Usuário criado com tipo G5 ║
╚══════════════════════════════╝
```

---

### 2.3 O que o Integrador HCM Verifica Antes de Criar o Usuário

Antes de enviar um usuário do G5 para a plataforma, o integrador realiza uma série de validações:

| Validação | O que verifica | O que acontece se falhar |
|-----------|----------------|--------------------------|
| **Flag de módulo HCM** | O colaborador tem permissão de acesso ao módulo HCM no G5? | O usuário **não é integrado** — ignorado silenciosamente |
| **Formato do username** | O nome de usuário contém caracteres inválidos? (barras `/`, espaços em branco) | O usuário **não é integrado** — registrado como erro no log |
| **Usuário é grupo?** | O registro é um grupo de usuários, não um usuário individual? | O registro é **ignorado** — grupos não são integrados |
| **Usuário já existe no G7?** | O usuário já foi integrado anteriormente? | Executa **atualização** em vez de criação |
| **Colaborador vinculado** | O usuário tem um colaborador (pessoa) associado no G5? | Sem vínculo, as telas do HCM não funcionarão corretamente |

---

### 2.4 O Vínculo Essencial: Usuário ↔ Colaborador no HCM

Este é um ponto crítico que causa muita dúvida:

> **Ter um usuário na plataforma Senior X não é suficiente para acessar os produtos HCM.**

Para que um colaborador acesse telas como férias, contracheque, aprovações, gestão do ponto etc., é necessário que exista um **vínculo** entre o usuário da plataforma e o colaborador cadastrado no HCM.

```
Usuário na Plataforma Senior X
        (ex: joao@empresa.senior.com.br)
                    │
                    │ Precisa de um vínculo
                    ▼
        Colaborador no HCM
        (ex: João Silva, matrícula 10045, empresa 1)
```

**Com usuário G5:** Esse vínculo é criado **automaticamente** pelo Integrador HCM durante a sincronização.

**Com usuário SAML, LDAP ou G7 criado externamente:** Esse vínculo **precisa ser criado manualmente** — seja pela Admissão Digital, por importação, ou via API.

**Sintoma quando o vínculo não existe:**
- O usuário consegue **logar** na plataforma normalmente
- Mas ao acessar produtos HCM (Painel de Gestão, Férias, Ponto), recebe erro ou não vê seus dados

---

## Parte 3 — Domínios Alternativos

### 3.1 O que é um Domínio na Plataforma

Quando um tenant é criado na plataforma Senior X, ele recebe um **domínio principal**, que é parte do login de todos os usuários daquele tenant.

```
Tenant:    MinhaEmpresa
Domínio:   minhaemp.senior.com.br

Login do usuário:  joao@minhaemp.senior.com.br
```

---

### 3.2 Por que Existe o Domínio Alternativo

Muitas empresas possuem um domínio próprio (ex: `minhaemp.com.br`) e preferem que seus colaboradores façam login usando esse domínio, em vez do domínio padrão `minhaemp.senior.com.br`.

O **domínio alternativo** permite exatamente isso: o usuário informa um domínio diferente do principal, e a plataforma identifica a qual tenant ele pertence.

---

### 3.3 Como Funciona na Prática

**Configuração:**
O administrador master da plataforma pode cadastrar um domínio alternativo para o tenant. Essa configuração é feita nas configurações gerais do tenant.

**No momento do login:**

```
Usuário informa:  joao@minhaemp.com.br

     ↓

Plataforma verifica: "minhaemp.com.br" é um domínio alternativo de qual tenant?

     ↓

Encontra o tenant "minhaemp.senior.com.br"

     ↓

Internamente substitui: joao@minhaemp.com.br → joao@minhaemp.senior.com.br

     ↓

Processo de login continua normalmente com o domínio PRINCIPAL
```

> **Ponto importante:** O domínio alternativo é apenas uma "porta de entrada". **Internamente, a plataforma sempre trabalha com o domínio principal do tenant.** O usuário está armazenado com o domínio principal, o token é gerado com o domínio principal.

---

### 3.4 Tipos de Domínio e Para Que Servem

| Tipo | Para que serve | Quem configura |
|------|----------------|----------------|
| **Domínio Principal** (`minhaemp.senior.com.br`) | Identificador oficial do tenant, usado internamente | Criado na criação do tenant |
| **Domínios Alternativos** (`minhaemp.com.br`, `empresa.com.br`) | Permite logar com outros domínios que redirecionam para o tenant | Administrador master |
| **Alias de Domínio** | Alias único para substituição do domínio no username durante o login | Administrador master |
| **Alias de Tenant** | Apelido para o nome do tenant | Administrador master |

---

### 3.5 Perguntas Frequentes sobre Domínios Alternativos

**"Qual domínio fica armazenado no usuário?"**
O domínio **principal** do tenant. Sempre. Mesmo que o usuário tenha sido criado ou acesse via domínio alternativo.

**"Se eu logar com o domínio alternativo, o token vai ter qual domínio?"**
O token é gerado com o **domínio principal**. O alternativo é apenas a forma de entrada.

**"O usuário G5 é integrado com qual domínio?"**
Com o **domínio principal** do tenant. O integrador usa o domínio principal na formação do username.

**"Posso ter vários domínios alternativos para o mesmo tenant?"**
Sim. Um tenant pode ter múltiplos domínios alternativos cadastrados.

**"O domínio alternativo precisa existir de verdade na internet?"**
Não necessariamente. A plataforma apenas verifica se aquele domínio está cadastrado como alternativo para algum tenant.

---

## Parte 4 — Tipo de Autenticação no Integrador HCM

O Integrador HCM é o software responsável por sincronizar dados do sistema G5 (legado on-premise) com a plataforma Senior X (G7). Ele impacta diretamente na criação e manutenção dos usuários.

---

### 4.1 Quando o Tenant Está com Tipo G5

Este é o cenário de integração padrão para clientes que usam o sistema G5.

**Como funciona:**

```
1. O integrador HCM conecta na base de dados do G5
   └─ Lê os usuários cadastrados no SGU

2. Para cada usuário encontrado, verifica:
   ├─ Tem flag de acesso ao módulo HCM ativada? → Se não, ignora
   ├─ O username é válido? → Se não, registra erro e ignora
   └─ Já existe na plataforma? → Se sim, atualiza; Se não, cria

3. Cria o usuário na plataforma Senior X com:
   ├─ Username: codusuario@dominiotenant.senior.com.br
   ├─ Tipo de autenticação: G5
   ├─ Senha: sincronizada do G5 (criptografada)
   └─ Vínculo com o colaborador HCM (UserAccount)

4. Sincronização contínua:
   └─ Sempre que algo muda no G5 (senha, nome, bloqueio),
      o integrador detecta e atualiza na plataforma
```

**Impacto nos produtos HCM:**
- O colaborador já chega com vínculo criado
- Pode acessar Painel de Gestão, Férias, Ponto etc. imediatamente após a carga
- A senha é a mesma do sistema G5

---

### 4.2 Quando o Tenant Está com Tipo SAML

O SAML muda completamente a responsabilidade de autenticação.

**Como funciona:**

```
1. O usuário acessa a plataforma Senior X

2. A plataforma detecta SAML e redireciona para a tela de login
   do provedor de identidade da empresa (ex: ADFS, Azure AD)

3. O usuário faz login com suas credenciais corporativas

4. O IdP confirma a identidade e a plataforma:
   ├─ Se o usuário não existe: cria automaticamente com tipo SAML
   └─ Se o usuário existe: atualiza os dados e concede acesso

5. Acesso liberado
```

**E o Integrador HCM com SAML?**

Aqui está o ponto de atenção: com SAML, o **integrador HCM não é responsável por criar os usuários** na plataforma. Os usuários são criados no primeiro login.

O que acontece então com o **vínculo usuário ↔ colaborador HCM** (UserAccount)?

| Situação | Consequência |
|----------|--------------|
| Usuário SAML existe na plataforma **com** vínculo HCM | ✅ Acessa normalmente todos os produtos HCM |
| Usuário SAML existe na plataforma **sem** vínculo HCM | ⚠️ Loga, mas não acessa telas do HCM |
| Usuário SAML ainda não existe (primeiro acesso) | A plataforma cria o usuário no login, mas **sem vínculo HCM** |

> **Conclusão:** Com SAML, o vínculo HCM precisa ser criado de forma separada — seja via Admissão Digital, importação ou API — após o primeiro login do usuário.

---

### 4.3 Quando o Tenant Está com Tipo ADFS

O ADFS é o provedor de identidade SAML da Microsoft. **Do ponto de vista da plataforma, ADFS = SAML.**

O comportamento é idêntico ao SAML descrito acima. A diferença está apenas na configuração técnica, onde é indicado que o IdP é do tipo ADFS para que a plataforma aplique as adaptações de compatibilidade necessárias.

**Resumo prático:**
- Fluxo de login: igual ao SAML
- Criação de usuário: igual ao SAML (primeiro acesso)
- Vínculo HCM: igual ao SAML (precisa ser criado separadamente)
- O que muda: configurações internas de compatibilidade com o protocolo Microsoft

---

### 4.4 Validações que a Plataforma Faz no Login

Independente do tipo de autenticação, a plataforma executa verificações antes de liberar o acesso:

```
Usuário informa login e senha (ou vem via SAML)
           │
           ▼
┌─────────────────────────────────────────────┐
│  A empresa (tenant) está ativa?             │
│  Se não → "Tenant inativo"                  │
└─────────────────────────┬───────────────────┘
                          │
           ▼
┌─────────────────────────────────────────────┐
│  O tenant está em manutenção?               │
│  Se sim → "Sistema em manutenção"           │
└─────────────────────────┬───────────────────┘
                          │
           ▼
┌─────────────────────────────────────────────┐
│  O usuário existe na plataforma?            │
│  Se não → "Usuário ou senha inválidos"      │
└─────────────────────────┬───────────────────┘
                          │
           ▼
┌─────────────────────────────────────────────┐
│  O usuário está bloqueado?                  │
│  Se sim → "Usuário bloqueado"               │
└─────────────────────────┬───────────────────┘
                          │
           ▼
┌─────────────────────────────────────────────┐
│  O tipo de autenticação do usuário é        │
│  compatível com o que o tenant suporta?     │
│  Ex: usuário G5 em tenant que só suporta G7 │
│  Se não → "Tipo de autenticação inválido"   │
└─────────────────────────┬───────────────────┘
                          │
           ▼
┌─────────────────────────────────────────────┐
│  Validação da senha (para G7, G5, LDAP)     │
│  ou redirecionamento (para SAML)            │
│  Se inválida → "Usuário ou senha inválidos" │
└─────────────────────────┬───────────────────┘
                          │
           ▼
┌─────────────────────────────────────────────┐
│  Tentativas excessivas? (anti-brute force)  │
│  Se sim → Bloqueio temporário com timer     │
└─────────────────────────┬───────────────────┘
                          │
           ▼
      ✅ Acesso liberado
      (Token de acesso gerado)
```

---

## Parte 5 — Migração de Tipo de Autenticação

### 5.1 Migrar de G5 para G7 (Nativo da Plataforma)

Este é o caminho mais comum quando uma empresa quer deixar de depender do sistema G5 para o login.

**Passos:**

1. **Garantir que os usuários tenham uma senha G7**
   - Os usuários G5 têm apenas a senha do sistema legado
   - Antes de migrar, é preciso que cada usuário defina uma senha própria na plataforma
   - Opções: enviar e-mail de redefinição de senha, ou marcar todos para trocar na próxima vez que logarem

2. **Alterar o tipo de autenticação dos usuários**
   - Existe uma operação que altera o tipo de todos os usuários G5 para G7 de uma vez
   - Pode ser feita para todos os usuários ou para uma lista específica

3. **Atualizar as configurações do tenant**
   - Remover o tipo G5 dos tipos de autenticação suportados pelo tenant
   - Adicionar (ou manter) o tipo G7

4. **Opcional: Desativar o Integrador HCM**
   - Se não for mais usar o G5 para usuários, o integrador pode ser desativado
   - Os vínculos com os colaboradores HCM continuam intactos

> ⚠️ **Cuidado:** Se um usuário G5 não tiver definido uma senha G7 antes da migração, ele perderá o acesso e precisará usar o fluxo de recuperação de senha.

---

### 5.2 Migrar de G5 para SAML/ADFS

1. **Configurar o SAML no tenant** com as informações do provedor de identidade
2. **Os usuários realizam o primeiro acesso** — são criados automaticamente na plataforma com tipo SAML
3. **Recriar os vínculos HCM** — os vínculos de usuário ↔ colaborador precisam ser revistos, pois o username do SAML pode ser diferente do username do G5
4. **Alterar o tipo de autenticação** dos usuários existentes de G5 para SAML
5. **Ajustar as configurações do tenant** para usar SAML

> ⚠️ **Ponto de atenção:** O nome de usuário no SAML geralmente é o e-mail corporativo (ex: `joao.silva@empresa.com.br`). No G5, o username pode ser diferente (ex: `jsilva`). Isso pode exigir um trabalho de mapeamento para garantir que os vínculos com os colaboradores HCM não se percam.

---

## Parte 6 — Mapa Geral do Fluxo de Usuário G5 ↔ G7

```
╔══════════════════════════════════════════════════════╗
║            SISTEMA G5 — On-Premise do Cliente        ║
║                                                      ║
║  Cadastro de usuários (SGU):                         ║
║  • Nome de usuário                                   ║
║  • Senha (criptografada)                             ║
║  • Flag de acesso ao módulo HCM                      ║
║  • Vínculo com colaborador (matrícula)               ║
╚═══════════════════════╤══════════════════════════════╝
                        │
                        │ A cada alteração no G5,
                        │ uma pendência é registrada
                        │
╔═══════════════════════▼══════════════════════════════╗
║          INTEGRADOR HCM — Servidor do Cliente        ║
║                                                      ║
║  Verificações antes de enviar:                       ║
║  ✔ Usuário tem flag de acesso ao HCM?                ║
║  ✔ Username é válido?                                ║
║  ✔ Não é um grupo?                                   ║
║  ✔ Já foi integrado antes? (atualiza ou cria)        ║
╚═══════════════════════╤══════════════════════════════╝
                        │
                        │ Envia via API segura (HTTPS)
                        │ autenticado com chave da
                        │ aplicação cadastrada
                        │
╔═══════════════════════▼══════════════════════════════╗
║          PLATAFORMA SENIOR X (G7) — Cloud            ║
║                                                      ║
║  O que é criado/atualizado:                          ║
║  ┌─────────────────────────────────────────────┐     ║
║  │  Usuário na Plataforma                      │     ║
║  │  • Username: codusu@dominio.senior.com.br   │     ║
║  │  • Tipo: G5                                 │     ║
║  │  • Senha: hash sincronizado do SGU          │     ║
║  └────────────────┬────────────────────────────┘     ║
║                   │ vinculado a                      ║
║  ┌────────────────▼────────────────────────────┐     ║
║  │  Colaborador no HCM                         │     ║
║  │  • Nome, matrícula, empresa                 │     ║
║  │  • Dados de ponto, férias, contratos, etc.  │     ║
║  └─────────────────────────────────────────────┘     ║
╚══════════════════════════════════════════════════════╝
                        │
                        │ Usuário acessa a plataforma
                        ▼
╔══════════════════════════════════════════════════════╗
║            ACESSO AOS PRODUTOS HCM                   ║
║                                                      ║
║  Com o vínculo criado, o colaborador acessa:         ║
║  • Painel de Gestão                                  ║
║  • Gestão do Ponto                                   ║
║  • Férias e Afastamentos                             ║
║  • Admissão Digital                                  ║
║  • ATS / Recrutamento                                ║
║  • Analytics e Relatórios                            ║
║  • Todos os demais módulos HCM                       ║
╚══════════════════════════════════════════════════════╝
```

---

## Resumo Executivo

| Tema | O que saber |
|------|-------------|
| **Tipos de autenticação** | G7 (nativo), G5 (legado Senior), LDAP (Active Directory), SAML/ADFS (SSO corporativo) |
| **Usuário G5** | Criado pelo Integrador HCM com a senha do SGU. Precisa de flag de acesso ao módulo HCM ativa no G5 |
| **Vínculo HCM** | É o que permite acessar os produtos HCM. Com G5 é criado automaticamente. Com outros tipos, precisa ser criado separadamente |
| **Domínio alternativo** | Permite login com outro domínio (ex: empresa.com.br). Internamente a plataforma sempre usa o domínio principal |
| **SAML/ADFS** | Usuário não tem senha na plataforma. É criado no primeiro acesso. Vínculo HCM precisa ser criado à parte |
| **Migração G5 → G7** | Exige que os usuários definam uma nova senha antes da migração |
| **Migração G5 → SAML** | Exige revisão dos vínculos de colaborador, pois o username pode mudar |

---

*Documento de repasse interno — Senior X HCM · Junho/2026*
