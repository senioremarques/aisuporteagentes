# kcs-demonstrativo-requisitos (consulta-kcs)

Gabarito: Existe artigo 'HCM - Demonstrativo de Pagamento - Quais sao os requisitos para que o demonstrativo de pagamento seja integrado' (citado no ticket 1438049). Conteudo: Liberar Folha Portal, FPEN006.

Nota: 75% | 47s | creditos 0.5347

---

## Artigos encontrados (título, link, aderência)
- Alta aderência — [HCM – Contrato de trabalho – Holerite não é apresentado nos demonstrativos de pagamento](https://suporte.senior.com.br/hc/pt-br/articles/31239384207380-HCM-Contrato-de-trabalho-Holerite-n%C3%A3o-%C3%A9-apresentado-nos-demonstrativos-de-pagamento). Cobre diretamente os requisitos de integração/liberação (relatório 006, Liberar folha Portal, indicação do módulo). Confirmado via conteúdo público.
- Alta aderência — [HCM – Painel de Gestão – Não houve informações a listar](https://suporte.senior.com.br/hc/pt-br/articles/18069391277460-HCM-Painel-de-Gest%C3%A3o-N%C3%A3o-houve-informa%C3%A7%C3%B5es-a-listar). Causa: usuário sem código de cálculo ativo/atualizado; solução por Selecionar Cálculo coletivo. Confirmado via conteúdo público.
- Média aderência — [HCM – Emissão Contracheques – Não houve informações a listar ao emitir contracheque ou demonstrativo](https://suporte.senior.com.br/hc/pt-br/articles/11622114810388-HCM-Emiss%C3%A3o-Contracheques-N%C3%A3o-houve-informa%C3%A7%C3%B5es-a-listar-ao-emitir-contracheque-ou-demonstrativo-de-pagamento). Mesmo sintoma, mesmo módulo (não aberto). Não confirmado em detalhe.
- Média aderência — [HCM – Emitir Demonstrativos de Pagamento – Não houve informações a listar](https://suporte.senior.com.br/hc/pt-br/articles/18275504008084-HCM-Emitir-Demonstrativos-de-Pagamento-N%C3%A3o-houve-informa%C3%A7%C3%B5es-a-listar). Mesmo sintoma (não aberto). Não confirmado em detalhe.
- Baixa aderência — [Payment statements (Payslip)](https://documentacao.senior.com.br/en/seniorxplatform/manual-do-usuario/hcm/painel-gestao/contrato-de-trabalho/demonstrativo-pagamento.htm). Doc de uso, não de requisitos de integração; além disso é documentação oficial (fora do escopo liberado).

## Necessidade de KCS
Nenhuma. A base já cobre o cenário com dois artigos de alta aderência que, combinados, respondem a pergunta: requisitos de integração do demonstrativo (artigo 31239384207380) + código de cálculo ativo/atualizado (artigo 18069391277460). Não há lacuna que justifique criar artigo novo.

Observação de curadoria (sem ação): os requisitos estão divididos entre dois artigos. Se o atendimento precisar de um guia único "requisitos para o demonstrativo aparecer no Painel de Gestão", caberia uma referência cruzada entre eles — melhoria opcional de revisão, não obrigatória.

## Lacunas e pontos não confirmados
- Pasta local "Base KCS" contém apenas README; nenhum artigo exportado foi encontrado localmente. Diagnóstico baseado só nas páginas públicas.
- Zendesk não acessível (sem API/login): não validei conteúdo interno nem versões restritas.
- Artigos 11622114810388 e 18275504008084 não foram abertos (orçamento de 2 páginas web). Não confirmado se trazem passos adicionais.
- Não foi confirmada a causa no caso específico do cliente (qual requisito falta no tenant). O diagnóstico aponta o requisito mais comum (relatório 006), mas a validação real exige checagem no ambiente — fora do escopo somente-leitura/sem código.
