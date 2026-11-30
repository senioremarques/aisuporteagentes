# Pendências a validar depois

## [DOC-API] Ler o Swagger/OpenAPI do dev.senior.com.br de forma automática
- **Contexto:** o portal `dev.senior.com.br` (APIs públicas e privadas por domínio, ex.:
  `api_privada/hcm_payroll`) é renderizado por JavaScript. O `web_fetch` (do agente e nosso)
  só pega o cabeçalho, não a lista de entities. Por isso o agente não consegue LER a doc da API,
  só apontar o portal.
- **Correção já feita (30/10):** guardrail + prompts passaram a reconhecer `dev.senior.com.br`
  como fonte de API e a NÃO negar existência de endpoint que o cliente provou responder (200).
- **Pendente de validar:** descobrir se o `dev.senior.com.br` expõe um endpoint estático de
  OpenAPI/JSON por domínio (ex.: `.../hcm_payroll/openapi.json`, `swagger.json`, ou uma API do
  Bridge que liste entities). Se existir, instruir o agente a buscar esse JSON (legível) em vez
  da página dinâmica — aí ele conseguiria ler as entities/campos de verdade.
- **Status:** a investigar (registrado a pedido do usuário, após o caso historicalTrainee).

## [LOGS-MCP] Confirmar isolamento entre logs-platform e logs-legacy no headless
- **Contexto:** no teste do investigador de logs (30/10), o agente passou a buscar nos DOIS
  Kibanas (correção aplicada: prompt + .md instruem usar os dois e tentar o outro no 0-resultado).
  Validado: ambos os MCPs sobem com `[ES] Success: 200` (logs-platform → kibana.platform...,
  logs-legacy → hcm-kibana...). Dado do usuário real foi achado (`evan.marques@senior.com.br`,
  tenant `senior_sistemas`, Painel de Gestão, logins 200).
- **Observação a validar:** o agente notou que "o ambiente retornou production_legacy para as
  duas chamadas de busca" — pode ser que, no headless, as duas ferramentas tenham resolvido para
  o mesmo backend, OU o dado do tenant interno só exista no legado (plausível: senior_sistemas é
  HCM legado/Wildfly). Confirmar com uma consulta que sabidamente só exista na Plataforma
  (ex.: erro de microserviço snr-*/Kong) se o logs-platform retorna dados distintos do legacy.
- **Status:** a validar (registrado após o caso Painel de Gestão / tenant senior).

## [DADOS] Avaliar banco (SQLite) para métricas/usuários — NÃO agora
- **Pergunta (30/10):** faz sentido um banco SQL/PostgreSQL local para logs, credenciais e demais dados?
- **Análise/decisão:** não criar banco agora. Motivos:
  - **Credenciais NUNCA vão para banco** — ficam em `.env` / variável de ambiente / cofre.
    (API key, admin secret, senha da wiki). Colocar em SQL só aumenta superfície de vazamento.
  - O Hub hoje não tem dor que o banco resolva: logs em JSONL (`app/api/logs/casos/<id>.jsonl`)
    + `usuarios.json` + 1 execução simultânea dão conta do volume interno atual.
  - O codebase-memory já é o "banco" do dado pesado (grafo de código).
- **Quando reavaliar (gatilhos):**
  1. Querer um dashboard analítico de uso real (tendências, consumo por usuário/agente no tempo)
     — hoje as métricas varrem arquivos; em tabela ficaria barato e rico.
  2. Nº de usuários crescer a ponto de a escrita concorrente em `usuarios.json` virar risco
     (corrupção/perda de escrita) — banco resolve com transações.
  3. Querer histórico de conversas do chat persistido e pesquisável (hoje a sessão vive no kiro-cli).
- **Escolha quando chegar lá:** começar por **SQLite** (arquivo único, zero serviço, transacional;
  o próprio kiro-cli usa SQLite). PostgreSQL só se precisar de concorrência pesada ou múltiplas
  máquinas — não é o caso de uma VM única.
- **Status:** decidido NÃO fazer agora; reavaliar nos gatilhos acima.
