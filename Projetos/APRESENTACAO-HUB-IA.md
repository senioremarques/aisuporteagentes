# Hub de Especialistas IA — Roteiro de Apresentação

Pitch curto para apresentar o projeto (gestão, engenharia, pares).
Guia operacional: `Produto Hub Especialistas IA/MANUAL-HUB-IA.md`.
Documento técnico: `Produto Hub Especialistas IA/docs/PROJETO.md`.

---

## 1. O problema

O suporte gasta tempo cruzando manualmente ticket, código de produção,
documentação oficial e base de conhecimento para responder dúvidas e curar
respostas da Sara Copiloto. É trabalhoso, lento e depende de quem conhece cada
produto.

## 2. A solução

Uma **plataforma web com especialistas de IA** que respondem validando nas
fontes reais (código, documentação, KCS, logs), **com a evidência de cada
afirmação**. Hoje são **4 especialistas** na tela inicial:

| Especialista | Responde |
|---|---|
| **Consulta de Rotina de Produto** | "O que essa rotina/tela/regra faz?" (escolhe as fontes: código, documentação, KCS) |
| **Curadoria Sara** | "A resposta da Sara estava certa?" (parecer estruturado) |
| **Investigador de Logs** | "Qual a causa desse erro no Kibana?" (cruza com código e doc) |
| **Criador de Tarefas** | Monta a tarefa do Azure a partir do ticket, no template do time |

Os agentes de consulta e logs funcionam em **chat**: o analista pergunta,
recebe a resposta com as fontes, e **continua a conversa mantendo o contexto** —
sem recomeçar.

## 3. Como roda (a mudança recente)

Saiu da máquina pessoal e roda **24h numa VM Windows** (`teste422`), acessível
por toda a rede e VPN numa **URL fixa** (`http://teste422.interno.senior.com.br`).
Arquitetura em produção:

```
Usuários (rede + VPN) → nginx (porta 80) → front Angular + proxy /api
                                              → backend Node (serviço Windows)
                                                 → kiro-cli headless (API key)
                                                    → código / documentação / KCS / logs
```

Backend e nginx rodam como **serviços do Windows** (sobem sozinhos, reiniciam
se caírem). O motor de IA é o **Kiro CLI headless**, autenticado por API key.

## 4. A mensagem-chave de arquitetura

O backend não sabe "como" a análise é feita — fala com um **Adaptador**. Hoje
usa o Kiro CLI; pode trocar para uma API de LLM corporativa no futuro sem
reescrever a web. **Modelo escolhido por custo × qualidade**: robusto para
código, econômico para consultas só de documentação.

## 5. Segurança e confiança

- **Agente somente leitura**: não altera tickets, KCS, documentação nem código.
- **Humano decide**: a resposta é apoio; a decisão é do analista.
- **Anti-devaneio**: toda afirmação tem evidência citada (arquivo/linha ou link);
  sem evidência, o agente declara "não localizado" em vez de inventar.
- **Acesso controlado**: login com senha + aprovação manual de cada usuário.
- **Hardening**: sanitização de ids, CORS restrito ao domínio, segredos só no `.env`.

## 6. Como estamos (estado atual, honesto)

| Área | Estado |
|---|---|
| Plataforma na VM (serviços 24h, URL fixa) | ✅ no ar |
| 4 agentes + chat com contexto | ✅ funcionando |
| Consulta de código | ✅ em **modo ponte** (leitura direta de disco) |
| Índice de código completo (371 repos) | ⏸️ aguarda **upgrade de disco** (SSD 256 GB + 16 GB RAM) |
| Curadoria Sara e Criador de Tarefas em chat | 📋 próxima etapa |

> **Modo ponte:** o índice de código (busca rápida) não cabe no disco atual da
> VM. Até o upgrade, o agente de código lê os arquivos direto do disco —
> funciona para todos os módulos, porém mais lento. Após o upgrade, volta ao
> índice (rápido).

## 7. Próximos passos

1. Upgrade de disco/RAM da VM → reindexar o código (busca rápida).
2. Curadoria Sara e Criador de Tarefas em formato chat.
3. Rodar casos reais com a equipe e alimentar o painel de métricas.
4. Validar licenciamento multiusuário da conta Kiro com o time responsável.

---

## Perguntas prováveis

- **"A IA altera algo?"** Não. Read-only por design; o humano decide.
- **"De onde vêm as respostas?"** Do código de produção indexado/lido no disco,
  da documentação oficial e da base KCS — com evidência citada.
- **"Qualquer um usa e gasta crédito?"** Não. Login com senha + aprovação manual.
- **"Por que confiar?"** O agente cita fontes reais e admite quando não achou
  (anti-devaneio); a decisão final é do analista.
- **"Escala para o time?"** Já roda 24h na VM para a rede/VPN. O índice completo
  depende do upgrade de disco em andamento.
