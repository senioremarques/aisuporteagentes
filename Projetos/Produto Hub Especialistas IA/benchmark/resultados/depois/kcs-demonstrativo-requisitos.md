# kcs-demonstrativo-requisitos (consulta-kcs)

Gabarito: Existe artigo 'HCM - Demonstrativo de Pagamento - Quais sao os requisitos para que o demonstrativo de pagamento seja integrado' (citado no ticket 1438049). Conteudo: Liberar Folha Portal, FPEN006.

Nota: 100% | 49s | creditos 0.5598

---

## Resposta direta
Sim, a base pública cobre o assunto. O caso do cliente — folha liberada no portal, mas o mês não lista proventos/descontos no Painel de Gestão — está diretamente endereçado pelo artigo "HCM – Contrato de trabalho – Holerite não é apresentado nos demonstrativos de pagamento", que lista exatamente os requisitos de integração: relatório 006 executado, opção "Liberar folha Portal" = Sim no cálculo, e indicação do módulo Painel de Gestão para o colaborador. Um segundo artigo complementa o sintoma pela ótica do código de cálculo ativo. Não encontrei artigo exclusivo de "requisitos de integração do demonstrativo", mas a cobertura funcional existe. A pasta local KCS não possui artigos exportados (só o README), então a avaliação se baseia nas páginas públicas confirmadas.

## Artigos encontrados
| Título | Link | Aderência |
|---|---|---|
| HCM – Contrato de trabalho – Holerite não é apresentado nos demonstrativos de pagamento | [suporte.senior.com.br/articles/31239384207380](https://suporte.senior.com.br/hc/pt-br/articles/31239384207380-HCM-Contrato-de-trabalho-Holerite-n%C3%A3o-%C3%A9-apresentado-nos-demonstrativos-de-pagamento) | **Alta** — causa e solução batem com o sintoma. Lista os 3 requisitos: (1) relatório "006 Gravação dos dados para demonstrativo"; (2) "Liberar folha Portal = Sim" no cálculo; (3) colaborador com indicação do módulo Painel de Gestão. Confirmado via leitura do corpo público. |
| HCM – Painel de Gestão – Não houve informações a listar | [suporte.senior.com.br/articles/18069391277460](https://suporte.senior.com.br/hc/pt-br/articles/18069391277460-HCM-Painel-de-Gest%C3%A3o-N%C3%A3o-houve-informa%C3%A7%C3%B5es-a-listar) | **Média/Alta** — mesmo sintoma por outra causa: usuário sem código de cálculo ativo/atualizado no Administração de Pessoal; solução via Diversos / Selecionar Cálculo / Coletivo. Confirmado. |
| HCM – Emissão Contracheques – Não houve informações a listar ao emitir contracheque ou demonstrativo | [suporte.senior.com.br/articles/11622114810388](https://suporte.senior.com.br/hc/pt-br/articles/11622114810388-HCM-Emiss%C3%A3o-Contracheques-N%C3%A3o-houve-informa%C3%A7%C3%B5es-a-listar-ao-emitir-contracheque-ou-demonstrativo-de-pagamento) | **Média** — mesma mensagem/sintoma; corpo não lido (orçamento). Potencial duplicidade com o anterior. Não confirmado o conteúdo. |
| HCM – Como retirar a visualização de demonstrativos de pagamento | [suporte.senior.com.br/articles/4415750929812](https://suporte.senior.com.br/hc/pt-br/articles/4415750929812-HCM-Demonstrativo-de-pagamento-Como-retirar-a-visualiza%C3%A7%C3%A3o-de-demonstrativos-de-pagamento) | **Baixa** — trata do fluxo inverso (desabilitar visualização por cálculo). Útil só como referência cruzada. |

## Necessidade de KCS
**Nenhuma criação necessária — a cobertura já existe.** Recomendo apenas **revisar/consolidar o existente**:
- O artigo 31239384207380 responde ao assunto (requisitos de integração) e deve ser o artigo-âncora. Vale enriquecê-lo com a causa do artigo 18069391277460 (código de cálculo ativo), hoje tratada em artigo separado, para virar um guia único de "requisitos para o demonstrativo aparecer no Painel".
- Há possível **duplicidade/sobreposição** entre os dois artigos de "Não houve informações a listar" (18069391277460 e 11622114810388) — avaliar mesclagem na curadoria. Justificativa: mesmo sintoma, causas e públicos próximos.

## Lacunas e pontos não confirmados
- **Base local KCS:** sem artigos exportados — apenas o `README.md`. Avaliação feita só sobre páginas públicas.
- **Zendesk:** sem acesso (sem API/login); artigos que exijam login não foram verificados.
- **Artigo 11622114810388:** corpo não lido (limite de 2 páginas web); conteúdo e grau de duplicidade **não confirmados**.
- **Restrição do pedido:** não consultei código-fonte nem documentação oficial (proibido no escopo). Portanto, não validei em código os requisitos técnicos (relatório 006, flag "Liberar folha Portal", indicação de módulo) — a evidência vem apenas do corpo público dos artigos.
- A pergunta cita "cliente liberou a folha no portal": se o passo 2 (Liberar folha Portal = Sim) já estiver feito, a causa mais provável migra para o relatório 006 não gerado ou código de cálculo desatualizado — ambos cobertos pelos artigos acima.
