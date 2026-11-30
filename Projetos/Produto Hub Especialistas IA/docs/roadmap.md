# Roadmap

Estado em 30/10/2026.

## Concluído ✅

- **Plataforma web** com os especialistas (home com 4 cards).
- **Curador Sara** (parecer estruturado) — o MVP original.
- **Consulta de Rotina de Produto** (código / documentação / KCS por checkbox,
  com validação cruzada código × documentação).
- **Investigador de Logs** (Kibanas, cruza com código e documentação).
- **Criador de Tarefas** (template do Azure).
- **Deploy em produção numa VM 24h** (serviços Windows, URL fixa, rede + VPN).
- **Chat com contexto contínuo** nos agentes de texto.
- **Modelo por custo × qualidade** e **guardrails anti-devaneio**.
- **Upgrade da VM** (SSD 256 GB + 16 GB RAM) concluído.
- **Migração GitLab → GitHub**: 444 repositórios (escopo HCM + Plataforma) clonados e
  **indexados** no codebase-memory. Agente de código validado ponta a ponta.
  Ver `MIGRACAO-GITLAB-PARA-GITHUB.md`.

## Em andamento / próximo 🔜

- **Curadoria Sara e Criador de Tarefas em chat** (hoje ainda em formulário),
  preservando a validação estruturada.

## Depois 📋

- **Gerador de KCS** como especialista dedicado.
- **Investigador de Causa Raiz (RCA)** aprofundado.
- **Evolução do orquestrador** (roteamento mais inteligente entre especialistas).
- **Validação de licenciamento multiusuário** da conta Kiro; se necessário, migrar o
  motor para o adaptador `llm` (API de LLM corporativa).
- **SSO** e hospedagem definitiva para uso amplo.
