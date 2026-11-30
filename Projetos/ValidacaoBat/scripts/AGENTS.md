# AGENTS.md - Senior HCM Platform Codebase Guide

## Architecture Overview

This is a **monorepo workspace** for Senior's HCM (Human Capital Management) platform - a large-scale enterprise HR system with multiple interconnected microservices.

### System Components (G5 vs G7 vs XT)

- **G5/HCM-XT**: Legacy on-premise system (Senior Gestão de Pessoas)
- **G7/HCM/SeniorX**: Modern cloud-based platform (this codebase)
- **Integrador HCM**: Critical bidirectional integration layer between G5↔G7

### Major Subsystems

```
Projetos Gestão de pessoas HCM/
├── ATS - GRS/              # Applicant Tracking System (Recruitment & Selection)
│   ├── recruitment-backend/         # Core recruitment engine
│   ├── vacancymanagement-backend/   # Job posting management
│   ├── candidatesearch-backend/     # Candidate search & matching
│   └── questionnaire-backend/       # Assessment questionnaires
├── Admissão Digital - Onboarding/   # Digital hiring & employee onboarding
├── Analytics/                       # Business intelligence & reporting
├── Integrador HCM/                  # **CRITICAL** G5↔G7 data synchronization
│   ├── hcm-integracao/             # Main integration service (Java)
│   ├── integration-backend/         # Workflow integration APIs
│   └── pendency-legacy-backend/     # G7→G5 reverse sync
├── Gestão do Ponto/                 # Time & attendance management
├── Gestão de Remuneração/           # Compensation management
├── Carreira e Sucessão/             # Career & succession planning
├── Gestão de Desempenho/            # Performance management
├── Moods/                           # Employee climate surveys
├── Painel de gestão/                # Management panel (main HCM UI)
│   ├── hcm-backend/                # Core HCM services (Java/Maven)
│   └── hcm-frontend/               # Legacy frontend (Angular.js)
└── Portal de talentos/              # External careers portal
```

## Technology Stack

### Backend Services
- **Language**: Java 17 (most services use OpenJDK 17)
- **Build**: Maven (pom.xml at project roots)
- **Frameworks**: Spring Boot, Senior SDL/EDL/PDL (internal frameworks)
- **CI/CD**: GitLab CI with custom `senior-ci` scripts
- **Deployment**: Kubernetes (ArgoCD), some Beanstalk/WildFly legacy
- **Observability**: Grafana, SonarQube, Backstage (catalog-info.yaml)

### Frontend Services
- **Legacy**: Angular.js (hcm-frontend, most older UIs)
- **Modern**: React/Angular modern (newer services)
- **Build**: npm/Node.js

### Integration Patterns
- **Message Broker**: RabbitMQ (with AMQP/Shovel for multi-tenant)
- **Database**: PostgreSQL (tenant-isolated)
- **APIs**: REST (batch operations for performance)

## Critical Integration Architecture

### Data Synchronization Flow (Integrador HCM)

The **Integrador HCM** (`hcm-integracao/`) is the backbone of the system:

```
G5 (On-Premise)                   G7 (Cloud)
┌──────────────┐                 ┌──────────────┐
│  R122CEX     │  ──Carga──→     │  Resume      │
│  (Tables)    │                 │  (Entities)  │
│              │  ←─Sincronia──  │              │
└──────────────┘                 └──────────────┘
        ↓                                ↑
    Triggers on tables          RabbitMQ events
        ↓                                ↑
    Pendency Tables ──→ integration-backend ──→ HCM APIs
```

**Key Concepts**:
- **Carga**: One-time bulk data load from G5→G7 (initial migration)
- **Sincronia**: Continuous two-way sync via database triggers + RabbitMQ
- **Flows**: Each entity has a dedicated flow class (e.g., `ResumeFlow`, `EmployeeFlow`)

### ID Mapping Pattern

**Critical**: G5 and G7 use different ID formats. Always use `G5IdUtils`:

```java
// G5 format: "numemp;tipcol;numcad" (e.g., "78;1;10100744")
// G7 format: UUID or entity-specific ID
G5EmployeeId g5Id = G5IdUtils.buildEmployeeId(g5String);
```

**Common Error**: Passing deleted/suffixed IDs like `"10100744_DELETE_2026-03-16..."` causes `NumberFormatException`. Always validate ID format before parsing.

### Error Handling Pattern

```java
// Standard in HCM services (see Painel de gestão/hcm-backend)
APIException.unableToReplicateDataToG7(Exception e)  // HTTP 502
APIErrorType.UNABLE_TO_REPLICATE_DATA_TO_G7  // Error code pattern
```

Error analysis files like `Analise_Erro_*.md` document production issues with full stack traces.

## Development Workflows

### Repository Management (GitHub — read-only)

Os repositórios ficam na org **`senior-sistemas`** no **GitHub Enterprise**.
Acesso é **somente leitura** (suporte): clone/fetch/pull, nunca push.
Autenticação via **SSH** (`~/.ssh/id_ed25519`, SSO autorizado na org).

```powershell
# A partir de /scripts (Windows PowerShell)
.\clonar-repos-github.ps1 -DryRun       # lista o que seria baixado (nao baixa)
.\clonar-repos-github.ps1               # clona/atualiza em massa (raso --depth 1)
.\clonar-repos-github.ps1 -ComHistorico # clone completo (com historico)
.\buscar-repos.ps1 <palavra-chave>      # busca repos por termo (e opcional -Clonar)
```

**Comportamento do script** (`clonar-repos-github.ps1`):
- Lê o catálogo `github-repos-cache.json` (gerado via `gh repo list senior-sistemas`)
- Filtra por domínio (mantém Gestão de Pessoas, Plataforma, Flow, XT, Acesso/Ponto;
  descarta ERP, Agro, CRM, WMS/TMS, fretes, indústria)
- Clona repos novos e atualiza os existentes (`fetch` + `reset --hard origin/<branch>`)
- Destino: `..\Repositorios-GitHub\`
- Ver `README.md` para detalhes, pré-requisitos e troubleshooting

### Build & Deploy

**Backend (Java/Maven)**:
```bash
# Standard Maven lifecycle
mvn clean install
mvn test

# GitLab CI automatically builds on push
# See .gitlab-ci.yml for deployment stages:
# validate → generate → compile → sast → deploy
```

**Frontend (Node.js)**:
```bash
npm install
npm run build
# Specific scripts in package.json (varies by project)
```

### Running Integration Services Locally

**Example**: `integration-backend/`

VM Arguments:
```
-Dspring.profiles.active=prod
-Ddb.migration.ondemand=true
```

Environment Variables:
```
BROKER_HOST=<RabbitMQ host>
BROKER_USER=<user>
BROKER_PORT=30672
DB_TYPE=PostgreSql
TENANT=<tenant-name>
VIRTUAL_HOST=<shovel-name>
```

**Required**: Apply service to tenant via UI after startup:
`Tecnologia > Administração > Serviços e componentes`

## Project-Specific Conventions

### Naming Patterns

- **Backend services**: `*-backend/` (Java/Maven with pom.xml)
- **Frontend services**: `*-frontend/` (Node.js with package.json)
- **Integration flows**: Classes ending in `Flow` (e.g., `ResumeFlow`, `EmployeeFlow`)
- **G5 tables**: Prefix `R###` (e.g., `R122CEX` = external candidates)
- **Error analysis**: `ANALISE_*.md` files document production incidents

### Multi-Tenant Architecture

All services are **tenant-isolated**:
- Database: Separate schema per tenant
- RabbitMQ: Virtual hosts (shovels) per tenant
- Configuration: `TENANT` env var required for local development

### Branch Strategy

- **master**: Production releases (tags only)
- **develop**: Active development
- GitLab CI pipelines differ: develop=auto-snapshot, master=manual production deploy

### Dependencies

Internal Senior libraries from Artifactory:
```xml
<repository>
  <id>senior-libs-release</id>
  <url>https://maven.senior.com.br/artifactory/libs-release</url>
</repository>
```

Versions specified in parent pom.xml (e.g., `sdl.version=40.3.9`)

## Key Files to Understand

- `/scripts/clonar-repos-github.ps1` - Multi-repo clone/update automation (GitHub, read-only)
- `/scripts/buscar-repos.ps1` - Busca de repos por palavra-chave no catálogo
- `Analise_Erro_*.md` - Real production error analysis (study these for debugging patterns)
- `.gitlab-ci.yml` - Build/deploy pipelines (custom `senior-ci/` scripts)
- `catalog-info.yaml` - Service metadata for Backstage/observability
- `integration.properties` - HCM Integrator configuration

## Common Pitfalls

1. **ID Format Errors**: Always validate G5 ID format (`numemp;tipcol;numcad`) before parsing
2. **Local Changes**: Run `clonar-repos-github.ps1` to resync all repos before debugging
3. **Tenant Configuration**: Services won't start without proper `TENANT` and RabbitMQ settings
4. **Integration Order**: Some entities depend on others (e.g., candidates need employees loaded first)
5. **502 Errors**: "bad-gateway-replication-data-to-g7" means G5→G7 sync failed - check network/tenant config

## Debugging Resources

- **Logs**: Kibana (referenced in analysis docs)
- **Metrics**: Grafana dashboards (see `catalog-info.yaml` annotations)
- **Code Quality**: SonarQube (project keys in README badges)
- **Wiki**: Internal Senior wiki (http://git.senior.com.br/.../wikis/home)

---

**Note**: This is a large enterprise codebase. Start with the `Integrador HCM/` subsystem to understand cross-system data flows, then branch into specific business domains (ATS, Analytics, etc.).

