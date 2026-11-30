# doc-demonstrativo-requisitos (consulta-documentacao)

Gabarito: Folha calculada; campo Liberar Folha Portal = S na definicao do calculo; gerar 'Gravacao dos dados para demonstrativo' (FPEN006.ENV), que alimenta R046ICO/R046IDP; integracao via Integrador HCM.

Nota: 100% | 51s | creditos 0.8237

---

## Resposta direta
Sim, a documentação oficial do HCM senior X descreve os requisitos para que o demonstrativo de pagamento (holerite) calculado no Administração de Pessoal (HCM XT/legado) apareça com proventos e descontos no Painel de Gestão / Meus demonstrativos de pagamento. São basicamente dois requisitos no cálculo do AP, mais regras sobre os tipos de evento/rubrica.

## Está documentado? (Sim)
Documentado na página oficial do Painel de Gestão:
- [Demonstrativos de pagamento (Holerite) — Painel de Gestão](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/painel-gestao/contrato-de-trabalho/demonstrativo-pagamento) — confirmado por leitura.
- Pré-requisitos (referenciados na página acima): [Pré-requisitos — Painel de Gestão](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/painel-gestao/pre-requisitos) — página aberta, porém a seção "Gerar dados de relatórios" (âncora `#gerar-dados-de-relatorios`) não pôde ser lida no trecho carregado. Marcado como **Não confirmado em detalhe** quanto ao passo a passo da geração, embora citado pela página principal.

## O que a documentação diz
A página oficial lista, textualmente, que "a exibição do demonstrativo de cada cálculo depende dos seguintes itens":

1. Assinalamento Liberar Folha Portal, na tela de definição de cálculo (FR044CAL) do módulo Administração de Pessoal.
2. Geração do relatório FPEN006.ENV pelo Administração de Pessoal, conforme a documentação de pré-requisitos do Painel de Gestão.

Além disso, a documentação detalha condições de conteúdo (o que entra ou não como provento/desconto):

- Classificação das rubricas: Proventos (somados no líquido — ex.: horas trabalhadas, horas extras, DSR, benefícios), Vantagens (verba sem encargos), Descontos (subtraídos — ex.: faltas, INSS, IRRF, convênios) e Informativas (não influenciam o líquido — ex.: FGTS, bases).
- Eventos definidos como tipo "4 - Outros" não são exibidos, pois não influenciam diretamente nos valores pagos (usados como base de cálculo).
- Valor complementar somado ao salário base não é exibido na tela de Demonstrativos de Pagamento, porque "o valor Complementar não transita entre HCM XT e HCM X".
- Acesso pelo colaborador: menu Painel de Gestão > Meu painel > Dados financeiros > Meus demonstrativos de pagamento (requer usuário associado ao papel de Colaborador). A impressão depende de a empresa disponibilizar essa opção.
- A tela agrupa os demonstrativos por tipo de cálculo/período, forma de pagamento, valor líquido e detalhamento das rubricas (proventos e descontos), além de conta bancária, nº de dependentes e base de cálculo de impostos.

Em resumo, os requisitos de integração são: cálculo com o assinalamento Liberar Folha Portal ativo (FR044CAL) + geração do relatório FPEN006.ENV no Administração de Pessoal; e, para que proventos/descontos apareçam corretos, a correta classificação dos eventos/rubricas (evitando tipo "4 - Outros", que é omitido).

## Lacunas e próximo passo
- Não confirmado em detalhe: o passo a passo da geração do FPEN006.ENV (parâmetros, periodicidade, caminho) na seção "Gerar dados de relatórios" dos pré-requisitos — a âncora não carregou no trecho lido. Próximo passo: abrir diretamente a seção [Pré-requisitos do Painel de Gestão → Gerar dados de relatórios](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/painel-gestao/pre-requisitos#gerar-dados-de-relatorios).
- Não consultei código-fonte nem base de conhecimento (restrição do pedido). Há artigos de suporte (KCS) sobre "holerite não é apresentado" que poderiam detalhar causas operacionais, mas estão fora do escopo liberado.
- Observação de versão: as telas FR044CAL/FPEN006 pertencem ao Administração de Pessoal legado (HCM XT/Rubi), enquanto a visualização ocorre na plataforma senior X — a integração entre as duas camadas é o ponto crítico.
