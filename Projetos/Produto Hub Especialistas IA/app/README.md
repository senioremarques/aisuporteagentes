# Hub de Especialistas IA — App

Ambiente web do Hub de Especialistas IA. Seis agentes ativos: Consulta de Codigo-fonte,
Consulta de Documentacao, Consulta de Base de Conhecimento, Curadoria Sara, Validacao
Codigo x Documentacao e Investigador de Logs. Detalhes em `../docs/PROJETO.md`.

```
app/
├── api/   # backend Node/Express + TypeScript (adaptador plugavel)
└── web/   # frontend Angular 20 (standalone + signals)
```

## Pre-requisitos

- Node.js 20+
- npm

## Como rodar (2 terminais)

### 1) Backend (porta 3333)

```
cd "app/api"
Copy-Item .env.example .env      # PowerShell (no Linux/Mac: cp .env.example .env)
npm install
npm run dev
```

O backend inicia em `http://localhost:3333`. Para analise real use
`AGENT_ADAPTER=kirocli` e preencha `KIRO_CLI_BIN`, `KIRO_API_KEY` e `KIRO_CWD`
(raiz dos fontes). Veja a secao "Modos de operacao".

### 2) Frontend (porta 4200)

Para uso local (so na sua maquina):
```
cd "app/web"
npm install
npm start
```
Abra `http://localhost:4200`.

## Acesso por outra maquina (rede local)

Para um colega consultar pela rede, use o script que expoe o servidor na rede:

```
cd "app/web"
npm run start:rede      # ng serve --host 0.0.0.0
```

O backend ja escuta em 0.0.0.0 automaticamente (npm run dev).

Passos:

1. Descubra o IP desta maquina na rede (PowerShell):
   ```
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }
   ```
   Ex.: `10.1.47.185` (interface Wi-Fi).

2. Libere as portas 3333 e 4200 no Firewall do Windows. Abra o PowerShell
   **como Administrador** e rode:
   ```
   New-NetFirewallRule -DisplayName "Hub IA API 3333"  -Direction Inbound -Protocol TCP -LocalPort 3333 -Action Allow
   New-NetFirewallRule -DisplayName "Hub IA Web 4200"  -Direction Inbound -Protocol TCP -LocalPort 4200 -Action Allow
   ```

3. O colega acessa no navegador dele:
   ```
   http://SEU_IP:4200      (ex.: http://10.1.47.185:4200)
   ```
   O frontend descobre a API automaticamente a partir do mesmo host (ver
   `src/environments/environment.ts`), entao nao ha nada a configurar no lado dele.

Observacoes:
- Ambos precisam estar na **mesma rede** (mesmo Wi-Fi/LAN). Nao funciona pela
  internet sem VPN/tunel.
- Se o IP mudar (DHCP), basta repassar o novo IP; nao precisa rebuildar.
- Politicas de rede corporativa podem bloquear conexoes entre maquinas mesmo
  com o firewall liberado. Se nao conectar, fale com a equipe de redes.

## Fluxo de uso

1. Home lista os 6 agentes (todos ativos).
2. **Agentes individuais** (`/agente/:id`): pergunta ou ticket anexado, produto/modulo
   opcional; a fonte principal vem marcada e travada e as demais podem ser ligadas.
   Resultado em secoes recolhiveis; copiar/baixar exporta o texto corrido.
3. **Curadoria Sara** (`/curadoria`): ticket original e ticket de curadoria (obrigatorios),
   anexos e observacoes (opcionais), fontes (documentacao, base de conhecimento, logs,
   codigo, de-para codigo x documentacao) e tipo (parecer ou parecer + KCS). Resultado em
   cartoes recolhiveis, exportavel (copiar / Markdown / JSON).

## Modos de operacao (AGENT_ADAPTER no .env)

O backend "conecta" no agente por um **adaptador**, escolhido por `AGENT_ADAPTER`:

- **`kirocli`** (atual, analise REAL e automatica): o backend chama o `kiro-cli`
  headless com o custom agent de cada especialista (`Projetos/.kiro/agents/*.json`).
  Suporta todos os agentes.
- **`fila`** (alternativa local, so Curadoria Sara): a web manda os tickets,
  o backend grava o pedido em `fila/pendentes/`, o **agente Sara no Kiro** analisa
  de verdade e grava o parecer em `fila/prontos/`, e a web exibe (via polling).
  Semi-automatico e local — depende do Kiro aberto. Ver `app/api/fila/README.md`.
- **`replay`** (demonstracao): devolve um parecer FIXO. Nao analisa o conteudo.
  So para mostrar a interface. A tela avisa que e demonstracao.
- **`llm`**: reimplementacao sobre API de LLM corporativa — **futuro/multiusuario**.

### Fluxo do modo `fila` (passo a passo)

1. Backend e frontend rodando (`AGENT_ADAPTER=fila` no `.env`).
2. Na web, suba os 2 tickets e clique em Analisar. A tela mostra
   "Aguardando o agente...".
3. **No Kiro**, com o agente Sara curadoria, peca: *"Processe a fila de curadoria"*.
   O agente le `app/api/fila/pendentes/`, analisa e grava em `fila/prontos/`.
4. A web detecta e mostra o parecer real automaticamente.

Detalhes e instrucoes de troca em [`docs/externalizacao.md`](../docs/externalizacao.md).

## Adicionar novos pareceres de replay

Coloque um JSON no formato do contrato `Parecer` em `app/api/replay-data/`:
- `<caseId>.json` para um caso especifico, ou
- `default.json` como fallback.

Ver `app/api/replay-data/README.md`.
