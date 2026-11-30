# Arquitetura da pasta Repositorios — estado atual e saneamento futuro (ADENDO)

## Hoje (decisao do Evan em 09/11/2026)

- As pastas fisicas continuam **por PRODUTO**, em `Projetos/Repositorios/<grupo>/<repo>`:
  `Gestao de pessoas HCM X`, `Gestao de pessoas HCM Folha X`, `Gestao de pessoas HCM XT`,
  `Integrador HCM`, `Plataforma Senior X`.
- A visao **por EQUIPE do GitHub** e VIRTUAL (aba "Indice de codigo" do Hub), lida de
  `Repositorios/github-repos-equipes.json` (gerado por `scripts/gerar-equipes-github.ps1`).
- Motivo de NAO mover fisicamente agora:
  1. No GitHub as equipes sao grupos de ACESSO sobrepostos: 2710 de ~2824 repos estao em mais de
     uma equipe; 436 dos 450 clonados tambem (todos em `matriz-readonly`). Nao existe "a pasta"
     natural de um repo por equipe.
  2. O nome do projeto no indice do codebase-memory deriva do CAMINHO: mover pasta = indice orfao
     = reindexacao completa (~5-6 h para 450 repos).
  3. Prompts, `escopo-produtos.md`, `mapa-servicos.md` e catalogos raciocinam por PRODUTO.

## ATUALIZACAO 13-14/11/2026 — estrutura propria do Evan (substitui o "Hoje" acima; historico mantido)

- O Evan montou a estrutura dele em `Projetos/Repositorios`: 1o nivel = PRODUTO (`Gestao de pessoas HCM X`, `Gestao de pessoas HCM XT`, `Integrador HCM`,
  `Plataforma Senior X`, `Wiipo`); dentro, MODULOS (`Folha X`, `Gestao do Ponto`, `Analytics`, `Waapi`...) e ate submodulos (`Gestao do Ponto/Marcacao do Ponto`).
  **Repo = pasta com `.git` em qualquer profundidade; pasta sem `.git` = estrutura.** `Gestao de pessoas HCM Folha X` deixou de existir: Folha X e modulo de HCM X.
- O Hub descobre tudo no disco (`app/api/src/services/estrutura-repos.ts`; sem lista fixa de grupos). Nao assuma 2 niveis em nenhum codigo/script/prompt.
- A baldeacao dos repos soltos (408 em HCM X, 242 em Plataforma...) para os modulos e feita pelo Evan aos poucos. Pasta nova de modulo = criar a pasta vazia; o Hub enxerga sozinho.
- REINDEXACAO: so no FIM da arquitetura. Ate la a indexacao AUTOMATICA fica PAUSADA (`app/api/data/indexacao-auto-pausada.json`; botao na aba Indice; `hub-admin.ps1 -Acao retomar-indexacao`).
  Repo movido = indice antigo orfao (nome do indice deriva do caminho real) e sem `[I]` no catalogo ate reindexar. Detalhes e passo final: `hub-kiro-cli-e-logs.md` secao 40.
- O item "PENDENTE" abaixo continua valido como roteiro do passo final (agora com a taxonomia do Evan; `GRUPOS_PRIORIDADE` deixou de existir no codigo).

## PENDENTE — saneamento da arquitetura de pastas (futuro proximo)

A medida que o Hub escalar e entrarem MAIS PRODUTOS (alem de HCM/Integrador/Plataforma), a
estrutura de pastas precisara ser saneada para ficar bem dividida. Ao fazer:

- Definir a taxonomia alvo (ex.: `<Linha de produto>/<Produto>/<repo>`), com regra clara de
  "equipe principal" para repos em varias equipes (ex.: a equipe MAIS ESPECIFICA = com menos repos,
  ignorando equipes genericas de acesso como `matriz-readonly`, `*-arq*`, `*-manutencao*`).
- Planejar a migracao numa janela: mover pastas, regenerar catalogos/mapas, ajustar
  `escopo-produtos.md`, `GRUPOS_PRIORIDADE` em `app/api/src/indexacao.ts`, guardrails/prompts que
  citam os 5 grupos, e REINDEXAR tudo (usar a fila do Hub; chamar `parar` antes de restart).
- Excluir os `.db` orfaos do indice antigo SO pelo proprio Hub (pasta protegida do servico).
- Atualizar este arquivo e o `repositorios-remuneracao.md`.
