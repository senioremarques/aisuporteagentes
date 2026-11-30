# Compilado — Deploy do Hub de Especialistas IA na VM Teste422

> Registro de **como o Hub foi colocado em produção** na VM e do estado atual.
> O guia operacional do dia a dia está em `Produto Hub Especialistas IA/MANUAL-HUB-IA.md`
> (seção 8 = estado atual + checklist de retomada). Este arquivo documenta o deploy.

---

## 1. Objetivo (cumprido)

Tirar o Hub da máquina pessoal e deixá-lo rodando **24h numa VM Windows**, acessível
por toda a rede e VPN por uma **URL fixa**. ✅ **Feito e no ar.**

## 2. Ambiente (VM Teste422)

| Item | Valor |
|---|---|
| VM | Teste422 (`teste422.interno.senior.com.br` → `10.0.8.19`) |
| SO / usuário | Windows / `SENIOR\Evan.Marques` |
| URL fixa | `http://teste422.interno.senior.com.br` (resolve na rede e VPN) |
| Acesso | rede interna + VPN; sem HTTPS público. **Tem internet de saída** (HTTPS) |
| RAM | 8 GB hoje → **upgrade para 16 GB em andamento** |
| Disco | 68,9 GB hoje (apertado) → **upgrade para SSD 256 GB em andamento** |
| Raiz do projeto | `C:\Users\Evan.Marques\Desktop\Workspace\Projetos` |

## 3. Arquitetura em produção (no ar)

```
Usuários (navegador, rede + VPN)
   │   http://teste422.interno.senior.com.br   (porta 80, URL fixa)
   ▼
[ nginx 1.30.5 — serviço Windows HubNginx, porta 80 ]
   ├── /       → frontend Angular buildado (estático)
   └── /api    → proxy para 127.0.0.1:3333
                     ▼
[ backend Node — serviço Windows HubAPI, porta 3333 (só interna) ]
                     ▼
   kiro-cli headless (sob demanda, autenticado por KIRO_API_KEY)
                     ▼
   código / documentação / KCS / logs
```

Decisões (mantidas):
- **nginx para Windows** na porta 80 (mais leve que IIS/ARR).
- **Front buildado** (`npm run build`), nunca `ng serve`.
- Backend e nginx como **serviços do Windows via `nssm`** (24h, reiniciam sozinhos).
- Porta 3333 só interna; firewall libera só a 80.

## 4. O que foi instalado na VM

| Componente | Versão | Local |
|---|---|---|
| Node.js | v24.21.0 | `C:\Program Files\nodejs` |
| kiro-cli | 2.27.1 | `C:\Users\Evan.Marques\AppData\Local\Kiro-Cli\kiro-cli.exe` |
| nginx | 1.30.5 | `C:\nginx-1.30.5` |
| nssm | 2.24 | `C:\Tools\nssm.exe` |
| Python | 3.14.5 | `C:\Program Files\Python314` (para o MCP de logs) |
| codebase-memory-mcp | 0.11.0 | `C:\Users\Evan.Marques\AppData\Local\Programs\codebase-memory-mcp` |

## 5. Serviços do Windows (nssm)

```powershell
Get-Service HubAPI, HubNginx     # ambos Running / Automatic
Restart-Service HubAPI           # após rebuild do backend
Restart-Service HubNginx         # após mudar a config do nginx
```

- **HubAPI** → `node dist\server.js`, AppDirectory = pasta `app\api` (lê o `.env` do cwd).
- **HubNginx** → `nginx.exe -p C:\nginx-1.30.5 -c conf\hub.conf`.
  > O `nginx.conf` do projeto fica em `app\infra\nginx.conf`; uma cópia (`conf\hub.conf`)
  > roda no nginx. O caminho do `-c` NÃO pode ter espaços (por isso a cópia).

## 6. `.env` do backend (`app\api\.env`) — valores reais

```
PORT=3333
AGENT_ADAPTER=kirocli
KIRO_CLI_BIN=C:\Users\Evan.Marques\AppData\Local\Kiro-Cli\kiro-cli.exe
KIRO_API_KEY=<chave — não versionar>
KIRO_CWD=C:\Users\Evan.Marques\Desktop\Workspace\Projetos
KIRO_TIMEOUT_MS=600000
MAX_EXECUCOES_SIMULTANEAS=1          # teto de RAM
MAX_CHAMADAS_FERRAMENTA=35           # elevado p/ o modo ponte (leitura direta)
KIRO_MODEL=                          # vazio = modelo por fonte (services/modelo.ts)
CORS_ORIGIN=http://teste422.interno.senior.com.br
AUTH_ENABLED=true
ADMIN_SECRET=<segredo forte>
LIMITE_DIARIO=0
```

## 7. Firewall

Porta **80 liberada** (Inbound TCP), regra "Hub Especialistas IA - HTTP 80".
Porta 3333 fechada para a rede (só localhost).

## 8. Restrições de 8 GB (válidas até o upgrade de RAM)

- `MAX_EXECUCOES_SIMULTANEAS=1` (evita dois kiro-cli em paralelo).
- Front buildado (não `ng serve`).
- Fechar o Kiro IDE na VM quando não estiver usando (recupera ~1,5 GB).
- Após o upgrade (16 GB), essas restrições relaxam.

## 9. INCIDENTE de disco e MODO PONTE (atual)

A indexação completa do código (371 repos) **não cabe** nos 68,9 GB atuais — o índice
chegou a ~14,7 GB com uma fração e estourou o disco. Por isso:

- A indexação foi **suspensa** (tarefa agendada `HubIndexacaoCodebase` desabilitada).
- O agente de código roda em **MODO PONTE**: leitura direta dos arquivos no disco
  (`fs_read`/`fs_list`), usando `Agentes/catalogo-projetos.md` como mapa. Funciona para
  todos os módulos, porém mais lento que o índice. Detalhe no `MANUAL-HUB-IA.md`.

## 10. Pendências (após o upgrade de disco/RAM)

1. Reabilitar o agendamento e **reindexar** os 371 repos (busca rápida volta).
2. Reverter o guardrail do agente de código ao modo índice (search_graph).
3. Converter Curadoria Sara e Criador de Tarefas para chat.
4. **Licenciamento multiusuário:** validar com o time Kiro/AWS se uma key individual
   pode servir vários colegas. Se não puder, migrar para o adaptador `llm`.
5. Testar conflito de sessão simultânea (IDE no note x análise na VM).

> Checklist detalhado de retomada: `MANUAL-HUB-IA.md`, seção 8.
