# Template de abertura de Issues - Suporte e Manutencao Senior X (versao atualizada)

> Registrado em 10/11/2026 a pedido do Evan.
> Usado pelo agente Criador de Tarefas desde 12/11/2026 (Incidente/Erro/Servico = template de
> incidente; Servico aguarda template proprio). O prompt real fica em
> `app/api/src/services/prompt-tarefa.ts`, a validacao em `app/api/src/domain/tarefa.ts` e a
> montagem do texto em `app/web/src/app/pages/tarefa/template-tarefa.ts`.
> Contexto: o time de desenvolvimento passou a usar IA para analisar Work Items e fontes (e
> programar), e pediu aberturas de incidente "em formato de historinha", com muitas evidencias
> de caminhos, APIs e primitivas.

```text
[######### USE QUANDO FOR INCIDENTE/ERRO ##########]
Template abertura de Issues Suporte e Manutenção Senior X.


[######### IDENTIFICAÇÃO #########]
-Aberto por: Evan Marques  
-Analista técnico responsável: 
-Breve resumo do problema: 
-Módulo: 

[######### ARTEFATOS (Obrigatório) #########]
Informe a rotina, tela, relatório, processo ou serviço relacionado ao problema.
Informe também a primitiva quando for no Senior X.
- As primitivas/chamadas executadas ao realizar a ação que apresenta o problema;
- As primitivas/chamadas exibidas com erro no F12;
- Mesmo que a chamada não apresente erro, informe aquela acionada ao clicar no botão ou 
executar a ação relacionada ao problema.

-Artefato, rotina ou local:   
-Primitivas/chamadas envolvidas: 

[######### IMPACTO NO CLIENTE, SEVERIDADE E JUSTIFICATIVA #########]
Informe quem ou o que foi afetado, se o trabalho está impedido e se existe algum contorno temporário.

-Impacto: 
-Severidade selecionada:
-Justificativa:
-Existe contorno temporário?
 
[######### DETALHAMENTO EM FORMATO PASSO A PASSO DA SITUAÇÃO NO CLIENTE #########]
Descreva o processo realizado no ambiente do cliente até a ocorrência do problema. 
Este campo representa o detalhamento da situação, enquanto o ARTEFATO apresenta apenas o resumo.

-Processo:
1.  
2.  
3.  

-Resultado esperado:   
-Resultado obtido:   
Caso não seja possível registrar um passo a passo, informe claramente o motivo.


[######### AMBIENTE DO CLIENTE #########]
Preencha esta seção somente com informações do ambiente em que o cliente apresentou o problema. 
Não registre aqui os dados do ambiente interno utilizado pelo Suporte.

-Ambiente do cliente: ( ) Produção  ( ) Homologação  ( ) Outro  
-Tenant do cliente: 
-Navegador:

[######### FREQUENCIA E AÇÕES REALIZADAS #########]
-Frequência: ( ) Pontual  ( ) Aleatória/Intermitente  ( ) Contínua  
-Desde quando ocorre:  
-O que já foi tentado no ambiente do cliente e qual foi o resultado:

[######### LOGS E EVIDÊNCIAS #########]
Anexe imagens, logs, arquivos ou outras evidências relevantes para a análise técnica. 
Informe o horário aproximado da ocorrência e os identificadores necessários para localizar o registro.
Inclua também as evidências do F12 relacionadas às primitivas/chamadas executadas.
Remova dados sensíveis antes de anexar qualquer arquivo.
Caso não seja possível obter algum log ou evidência, informe o motivo.

-Quais foram as evidências anexadas:
-Data e horário aproximado da ocorrência:
-Evidência não obtida e justificativa, se aplicável:

[######### INTEGRAÇÃO (quando aplicável) #########]
Informe se a situação envolve SOC, SST, G5 ou outra integração, qual sistema está envolvido e qual comportamento era esperado.

-Integração envolvida:
-Comportamento esperado na integração:

[######### SIMULAÇÃO INTERNA E ACESSO À BASE (Obrigatório) #########]
Esta seção deve conter exclusivamente os testes realizados no ambiente interno (Rede da Senior) pelo Suporte.
Reproduzir ou validar o erro apenas no ambiente do cliente não deve ser considerado simulação interna. 
A simulação interna deve ser realizada e descrita mesmo que o problema do cliente não foi repetido.

-Foi realizada simulação interna?
-Ambiente interno utilizado/tenant:
-Passo a passo executado na simulação interna:  
1.  
2.  
3.  

-Resultado da simulação:
-Em qual etapa o teste parou ou apresentou comportamento diferente?  
-O que foi validado ou descartado?
-Se não foi possível simular, descreva os testes realizados e o motivo:
-O que ainda precisa ser testado?


[########## use quando for erro ou melhoria na DOCUMENTAÇÃO ##########]

Aberto por:  Evan Marques
[ARTEFATOS] (Obrigatório)
(Relacione os artefatos que precisam ser ajustados e qual o local do sistema. Ex.: ajuda de telas, notas da versão, e-mail de liberação, ferramentas administrativas)
[DESCRIÇÃO DO PROBLEMA DA DOCUMENTAÇÃO] (Obrigatório)
(Descreva a situação percebida mencionando claramente o problema na documentação)
[NOVA DOCUMENTAÇÃO/MELHORIA] (Opcional)
(Descreva, quando for uma nova documentação/melhoria, o que deve ser documentado. Ex.: processo, tela ou campo)
[SOLUÇÃO] (Opcional)
(Caso você tenha esta informação, descreva qual é o conteúdo correto que deveria ser disponibilizado/ajustado na documentação)
[ORIGEM] (Opcional)
(Caso você tenha esta informação, informe o número da tarefa que ocasionou o erro)
```
