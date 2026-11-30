# doc-demonstrativo-requisitos (consulta-documentacao)

Gabarito: Folha calculada; campo Liberar Folha Portal = S na definicao do calculo; gerar 'Gravacao dos dados para demonstrativo' (FPEN006.ENV), que alimenta R046ICO/R046IDP; integracao via Integrador HCM.

Nota: 100% | 49s | creditos 1.0344

---

## Resposta direta
Sim, está documentado. A página oficial "Demonstrativos de pagamento (Holerite)" do Painel de Gestão lista os requisitos para o holerite calculado no Administração de Pessoal ser integrado e exibido com proventos e descontos no Painel de Gestão / Meus demonstrativos.

## Está documentado?
Sim (uma única página lida responde à pergunta inteira):
- [Demonstrativos de pagamento (Holerite) — Painel de Gestão](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/painel-gestao/contrato-de-trabalho/demonstrativo-pagamento.htm)

Páginas referenciadas por ela (não abertas em corpo, só citadas como link na própria doc):
- [Pré-requisitos do Painel de Gestão — Gerar dados de relatórios](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/painel-gestao/pre-requisitos#gerar-dados-de-relatorios)
- [FR044CAL — Definição de cálculo (Liberar Folha Portal)](https://documentacao.senior.com.br/gestao-de-pessoas-hcm/6.10.4/#vetorh/fr044cal.htm)

## O que a documentação diz
A exibição do demonstrativo de cada cálculo no Painel de Gestão depende dos seguintes requisitos (trecho real da página lida):

> * A exibição do demonstrativo de cada cálculo depende dos seguintes itens:
>   * Assinalamento **Liberar Folha Portal**, localizado na tela de definição de cálculo (FR044CAL) do módulo Administração de Pessoal.
>   * Geração do relatório **FPEN006.ENV** pelo Administração de Pessoal, conforme descrito na documentação de pré-requisitos do Painel de Gestão.
> * Os demonstrativos de pagamento cujo evento é definido como tipo "4 - Outros" não serão exibidos.

Requisitos consolidados conforme a doc:
1. Cálculo feito no Administração de Pessoal com o assinalamento Liberar Folha Portal marcado na definição de cálculo (FR044CAL). Sem esse assinalamento, todos os demonstrativos vinculados ao cálculo não aparecem no Painel.
2. Geração do relatório/arquivo FPEN006.ENV pelo Administração de Pessoal (rotina de integração dos dados para o Painel), conforme a página de pré-requisitos.
3. Classificação das rubricas no cadastro de Eventos (Tabelas > Eventos > Eventos > Cadastro) — a doc separa os tipos exibidos: Proventos (somam o líquido), Vantagens, Descontos (subtraem o líquido) e Informativas. É por essa classificação que proventos e descontos aparecem agrupados no demonstrativo.
4. Restrição: eventos tipo "4 - Outros" não são exibidos (base de cálculo, não influenciam o líquido).
5. Limitação conhecida: o valor Complementar somado ao salário base não é exibido na tela de Demonstrativos de Pagamento, pois esse valor não transita entre HCM XT e HCM X.

Acesso do colaborador: Painel de Gestão > Meu painel > Dados financeiros > Meus demonstrativos de pagamento (papel de Colaborador). As informações apresentadas incluem tipo/período do cálculo, forma de pagamento, valor líquido e o detalhamento das rubricas (proventos e descontos).

## Lacunas e próximo passo
- O passo operacional exato de geração do FPEN006.ENV (parâmetros, periodicidade, caminho de execução) fica em [Pré-requisitos do Painel de Gestão — Gerar dados de relatórios]; essa seção não pôde ser lida em corpo porque a página renderiza o conteúdo dinamicamente e o fetch retornou apenas o menu lateral — **não confirmado** o detalhe interno dessa seção.
- O caminho de menu diverge entre duas partes da mesma página (cabeçalho cita "Painel de Gestão > Meu painel > Dados financeiros > Meus demonstrativos de pagamento"; a introdução cita "Contrato de trabalho > Meus demonstrativos de pagamento"). Confirmar o caminho vigente na sua versão.
- Próximo passo sugerido: abrir diretamente a seção "Gerar dados de relatórios" da página de pré-requisitos (ou a doc do FR044CAL) para o passo a passo de execução do FPEN006.ENV, caso precise do detalhe de configuração.
