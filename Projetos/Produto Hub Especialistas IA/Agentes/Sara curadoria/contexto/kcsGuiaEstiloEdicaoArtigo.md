---
titulo: "KCS - Guia de estilo para edição de artigos"
fonte_oficial: "https://suporte.senior.com.br/hc/pt-br/articles/4418144222228-KCS-Guia-de-estilo-para-edi%C3%A7%C3%A3o-de-artigos"
data_da_copia: "15/09/2026"
idioma: "pt-BR"
tipo: "guia-de-estilo"
---

# KCS - Guia de estilo para edição de artigos

Neste guia você encontrará instruções e orientações de como criar e editar corretamente os artigos da Base de Conhecimento, mantendo a padronização dos artigos.

## Conteúdo do artigo

1. Classificação do Artigo
2. Título do Artigo
3. Descrição do Artigo - Dúvida
4. Descrição do Artigo - Incidente
5. Causa
6. Solução
7. Imagens
8. Vídeos
9. Anexos
10. Formatação do Texto e Configurações do Artigo no Editor
11. Outras Informações

## 1. Classificação do Artigo

No Zendesk não existe um local em que seja preenchida a classificação do artigo. Contudo, é importante identificar as diferentes situações em que um artigo pode se enquadrar para que a sua edição seja coerente.

### 1.1 Dúvida

- São artigos que esclarecem dúvidas em conceitos, campos ou parâmetros do sistema;
- Indicam como fazer algum processo, conceito de um campo ou legislação;
- Estão sempre descritos com uma pergunta e uma resposta;
- Não possuem causa;
- Na estrutura do artigo deve conter **Dúvida** e **Solução**.

### 1.2 Incidente

- São artigos que esclarecem ocorrências apresentadas no sistema e/ou retornadas pelo Governo;
- Os incidentes podem ser compostos por uma mensagem ou situação;
- Estão sempre descritos com a mensagem apresentada ou a situação da ocorrência;
- Todo incidente possui uma causa;
- Na estrutura do artigo deve conter **Incidente**, **Causa** e **Solução**, ou **Incidente** e **Causa**, quando a causa é um conceito ou comportamento do sistema.

## 2. Título do Artigo

Para descrever o título do artigo, utilize as orientações a seguir:

- O título deve conter produto + processo/rotina + mensagem, para melhor entendimento e visualização do artigo pelo cliente, que saberá a qual rotina e produto se refere.

Exemplos:

- `ERP - Contas a Pagar - Não foi possível gravar os rateios` - incidente com mensagem;
- `GKO FRETE - Auditoria - Como é criada a linha de cálculo de Ajuste Complementar Fixo` - dúvida;
- `CONFIRMA FACIL - Leadtime - Qual a função do Leadtime` - dúvida;
- `HCM - Provisão - Não gera provisão de férias` - incidente sem mensagem.

### Regras para eSocial

- Informe o leiaute no processo/rotina sempre que o artigo se referir a um leiaute específico;
- Informe **eSocial** no processo/rotina quando o artigo não se referir a determinado leiaute;
- Quando a dúvida ou incidente ocorrer para mais de um leiaute, ainda que a solução seja a mesma, escreva um artigo para cada leiaute, citando o respectivo leiaute no processo/rotina.

Exemplos:

- `HCM - S-2206 - Observação do contrato deve conter no mínimo 03 caracteres`;
- `HCM - eSocial - Como gerar eventos não periódicos`;
- `HCM - eSocial - Erro ao carregar lista de pendências`;
- `HCM - S-1200 - 989 Não é possível retificar`;
- `HCM - S-2299 - 989 Não é possível retificar`.

### Integrações, webservices, regras e funções

- Quando se tratar de integração entre produtos Senior ou integração entre produto Senior e outro software, informe qual é a integração no processo/rotina do título;
- Exemplo: `HCM - Integração com Tasy - Contas de totais não são integradas`;
- Quando se tratar de webservice, utilize a palavra **webservice** no processo/rotina do título, porém não informe o nome do webservice no título;
- Quando se tratar de regra ou função, informe a regra ou função no processo/rotina do título.

### Variáveis

- Para variável de data, utilize o formato `DD/MM/AAAA`, em maiúsculo;
- Exemplo: `HCM - Cálculo da Folha - Colaborador não possui histórico de filial na data DD/MM/AAAA`;
- Para variável de número ou letra, utilize `XX`, com dois caracteres em maiúsculo;
- Exemplos:
  - `ERP - Finanças - Não foi possível carregar a filial. Filial XX não encontrada`;
  - `GKO FRETE - Auditoria - Transportadora de redespacho XX não cadastrada`.

### Relatórios

- Quando a dúvida ou incidente se referir a um relatório do sistema, informe o relatório no processo/rotina do título;
- Informe o nome do relatório da mesma forma que aparece no produto e o código do modelo entre parênteses;
- Exemplo: `HCM - Relação Cálculo - Organograma (FPRF001.OPE) - Não houve informações a listar`;
- Para descrever que o relatório é apresentado em branco, utilize exemplos como:
  - `HCM - Relação de Admitidos (FPRE004.COL) é emitida em branco`;
  - `HCM - Crédito Bancário SANTANDER (FPAR019.CRE) é emitido em branco`.

### Siglas, mensagens e pontuação

- Para as siglas NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf, escreva com hífen. Nos demais casos, escreva da mesma forma como aparece no produto, na última versão;
- Somente utilize abreviações se assim aparecer no produto;
- Para mensagens de rejeições de NF-e, NFS-e e MDF-e, informe o fornecedor;
- Exemplos:
  - `ERP - NFS-e Ginfes - E130 Arquivo enviado fora da estrutura do arquivo XML de Entrada`;
  - `ERP - NFS-e DSF - Sequência de entrada não estava em um formato incorreto`;
- Escreva a mensagem completa do incidente;
- Exemplo: `RONDA - Controle de Acesso Alfandegado - Access violation at address 007A0B62 in module SRVTCP.exe`;
- Não utilize código numérico no título do artigo;
- Nos artigos existentes, quando revisados, o código numérico deverá ser eliminado;
- Não utilize ponto final, exclamação ou interrogação, mesmo quando o título for uma mensagem do sistema ou uma dúvida;
- Utilize pontuação apenas quando se tratar de incidente com mensagem e a mensagem possuir mais de uma sentença;
- Exemplo: `ERP - Finanças - Não foi possível carregar a filial. Filial XX não encontrada`.

### Produtos, módulos e versões

- Não utilize o nome dos módulos no título, exceto quando for necessário esclarecer que a solução se refere a determinada rotina que existe em mais de um módulo do mesmo produto;
- Utilize o produto **SENIOR X** no título quando o artigo se referir a tenant;
- Detalhe a versão sempre que for necessário diferenciar ou esclarecer que o artigo é exclusivo de determinada versão;
- Exemplos: `ERP Senior X`, `HCM GOUP`, `TMS XT`, `CRM Legado`.

### Produto eDocs

- Se o artigo se referir ao HCM, mas a solução estiver no eDocs, informe o produto HCM no título;
- Utilize o produto eDocs no título somente quando o artigo estiver relacionado exclusivamente ao eDocs e não estiver relacionado a outro produto, como ERP ou HCM.

### Aplicativos e ferramentas

- Não informe SGU, Vislog, SeniorConfigCenter, WA e BA como produto no título;
- Se o artigo se referir a esses aplicativos e impactar todos ou qualquer produto, informe o produto **TECNOLOGIA** no título;
- Se o artigo impactar apenas um produto, informe o produto impactado no título;
- Quando a dúvida, incidente e solução não estiverem dentro do produto e não estiverem relacionadas aos aplicativos Senior, utilize o nome do aplicativo ou ferramenta impactada no lugar do produto no título, como Windows Access.

### Códigos e caracteres no título

- Não utilize código das telas, tabelas e campos do sistema no título;
- Utilize esses códigos somente ao detalhar a mensagem do incidente que os apresentar;
- Não utilize colchetes, parênteses ou aspas no título, exceto nos casos previstos anteriormente;
- Exemplos:
  - `Filial [01] não encontrada` - incorreto;
  - `ERP - Finanças - Não foi possível carregar a filial. Filial XX não encontrada` - correto;
  - `HCM - Relação de Colaboradores (FPRE001.COL) - Não houve informações a listar` - correto.

### Uso das palavras Erro e Problema

- Não utilize as palavras **Erro** e **Problema** no processo/rotina do título;
- Utilize essas palavras somente ao detalhar a mensagem do incidente que as apresentar.

Exemplos:

- `Erro no Cálculo da Folha - ORA-20103: Erro no INSERT...` - incorreto;
- `HCM - Cálculo da Folha - ORA-20103: Erro no INSERT...` - correto.

## 3. Descrição do Artigo - Dúvida

Para descrever um artigo de dúvida, utilize as orientações a seguir:

- Inicie a frase com as palavras **Como**, **Quando** e **Qual/Quais**, seguidas do verbo, que representa o processo, e escreva o módulo ou aplicativo no final;
- Exemplo: `Como ativar a rotina de Readmissão no módulo Administração de Pessoal?`;
- Detalhe o módulo, aplicativo, portal e versões GOUP, XT e Senior X na descrição do artigo, como Administração de Pessoal, ERP GOUP, eDocs, HCM Senior X, Painel de Gestão, TMS XT, SGU, Vislog e SeniorConfigCenter;
- Se a solução do artigo não for exclusiva para GOUP ou XT, não é necessário fazer essa especificação. Nesses casos, informe somente o módulo na descrição do artigo;
- Se o artigo se referir ao produto/sistema Trucker, que não possui módulos, informe o nome do produto na descrição da dúvida;
- Se o artigo se referir a um produto que não possui módulos e/ou rotina, informe o nome do produto na descrição da dúvida;
- Quando a dúvida ocorrer dentro dos Portais ou no eDocs, não é necessário utilizar a palavra módulo;
- Exemplo: `Como programar férias no Painel de Gestão?`;
- Quando a dúvida ocorrer em aplicativos ou APIs, não é necessário utilizar as palavras módulo ou aplicativo;
- Exemplo: `Como inserir uma chave no SeniorConfigCenter?`;
- Informe o caminho/menu do sistema na descrição do artigo quando o nome do módulo ou da tela não esclarecer onde ocorre a dúvida;
- Utilize a barra, com espaço antes e depois, ao descrever o caminho/menu do sistema;
- Quando se tratar de integração entre produtos Senior ou integração entre produto Senior e outro software, informe qual é a integração na descrição;
- Quando se tratar de webservice, informe o nome completo do webservice na descrição;
- Quando se tratar de regra ou função, informe a regra ou função na descrição;
- Para variável de data, utilize `DD/MM/AAAA`, em maiúsculo;
- Para variável de número ou letra, utilize `XX`, com dois caracteres em maiúsculo;
- Para dúvida referente à emissão de relatório, não utilize o processo. Utilize apenas como emitir relatório + modelo do relatório + módulo;
- Informe o nome do relatório da mesma forma que aparece no produto e o código do modelo entre parênteses;
- Exemplo: `Como emitir e qual o conceito do relatório Valores FGTS - SEFIP (FPRE011.FGT), no módulo Administração de Pessoal?`;
- O nome de opções checkbox, combobox e parâmetros deve ser escrito entre aspas simples;
- Exemplo: `Qual o conceito e funcionalidade do parâmetro 'M' - Gerar pelo número de dias do mês, no campo Geração Horistas do cadastro do Sindicato, no módulo Administração de Pessoal?`;
- Para as siglas NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf, escreva com hífen. Nos demais casos, escreva da mesma forma como aparece no produto, na última versão;
- Somente utilize abreviações se assim aparecer no produto;
- Quando a descrição fizer referência a um botão, descreva o nome do botão;
- Exemplo: `Qual a funcionalidade do botão Enviar na tela Consulta Pendência eSocial, no módulo Administração de Pessoal?`;
- Sempre que necessário, utilize código das telas, tabelas e campos do sistema na descrição do artigo e escreva da mesma forma que aparece no produto;
- Exemplos:
  - `Na tabela/campo R034FUN.SitAfa, o campo é obrigatório, no módulo Administração de Pessoal?`;
  - `Na tabela R034FUN, o campo SitAfa é obrigatório, no módulo Administração de Pessoal?`;
- Quando se referir a tag de XML ou webservice, descreva da mesma forma que aparece no arquivo;
- Utilize os sinais de maior e menor;
- Exemplo: `Em qual tela são preenchidas as informações levadas na tag <contato> do leiaute S-1000, no módulo Administração de Pessoal?`;
- Não utilize colchetes, parênteses ou aspas para descrever a dúvida, exceto nos casos previstos anteriormente;
- Não utilize as palavras **Erro** e **Problema** na descrição da dúvida;
- Nenhum artigo deve ser iniciado com a expressão **Por quê**. Se existe um porquê, existe uma causa, e o artigo deve ser criado na estrutura Incidente/Causa/Solução.

## 4. Descrição do Artigo - Incidente

Para descrever um artigo de incidente, utilize as orientações a seguir:

- Descreva o incidente conforme o modelo: `No módulo XX, ao realizar XX, incidente/mensagem.`;
- Exemplo: `No módulo Administração de Pessoal, ao tentar calcular o recibo de férias de um colaborador, é apresentada a mensagem: Total de férias no período maior que direito máximo.`;
- Utilize verbos no presente;
- Ao descrever uma mensagem, utilize antes a frase **é apresentada a mensagem**;
- Exemplos:
  - `No módulo Administração de Pessoal, ao tentar calcular o recibo de férias de um colaborador, é apresentada a mensagem: Total de férias no período maior que direito máximo.`;
  - `No módulo Auditoria, ao tentar calcular o frete de uma linha de cálculo, é apresentada a mensagem: Não existem elementos de custo para o cálculo.`;
- Ao descrever um retorno do Governo, utilize antes a frase **é retornada a mensagem**;
- Exemplo: `No módulo Administração de Pessoal, ao realizar o envio do leiaute S-2206 ao eSocial, é retornada a mensagem: 632 - Já existe no evento um grupo com a mesma chave de identificação.`;
- Quando o incidente ocorrer em determinada tela e não for possível finalizar o processo, utilize **ao tentar**;
- Exemplo: `No módulo Controle de Ponto, ao tentar lançar a situação de banco de horas, é apresentada a mensagem: Invalid argument to date encode.`;
- Quando o incidente decorrer do processo, utilize **ao realizar**;
- Exemplo: `No módulo Administração de Pessoal, ao realizar o cálculo da folha, os eventos do recibo de férias não são integrados na ficha financeira.`;
- Escreva a mensagem completa do incidente;
- Exemplo: `No módulo Controle de Acesso Alfandegado, ao tentar ler um crachá no espelho de acesso, ocorre a mensagem: Access violation at address 007A0B62 in module SRVTCP.exe.`;
- Quando existir mensagem de log diferente da mensagem do incidente e for importante esclarecê-la, detalhe o trecho do log na descrição do incidente;
- Exemplo:

```text
No eDocs, ao realizar o download do XML NF-e, é apresentada a mensagem: A solicitação foi anulada: Não foi possível criar um canal seguro para SSL/TLS.

No arquivo SDE.LOG é apresentada a mensagem:
[descrever o trecho do log necessário]
```

- Detalhe o módulo, aplicativo, portal e versões GOUP, XT e Senior X na descrição do artigo;
- Se a solução não for exclusiva para GOUP ou XT, não é necessário fazer essa especificação. Informe apenas o módulo;
- Se o artigo se referir ao Trucker, que não possui módulos, informe o nome do produto;
- Se o produto não possuir módulos e/ou rotina, informe o nome do produto;
- Quando o incidente ocorrer dentro dos Portais ou no eDocs, não é necessário utilizar a palavra módulo;
- Quando o incidente ocorrer em aplicativos, não é necessário utilizar módulo ou aplicativo;
- Informe o caminho/menu quando o nome do módulo ou tela não esclarecer onde ocorre o incidente;
- Utilize a barra, com espaço antes e depois, ao descrever caminho/menu;
- Informe a integração quando se tratar de integração entre produtos Senior ou com outro software;
- Informe o nome completo do webservice na descrição;
- Informe a regra ou função na descrição;
- Para variável de data, utilize `DD/MM/AAAA`;
- Para variável de número ou letra, utilize `XX`;
- Para relatório, informe o nome como aparece no produto e o código do modelo entre parênteses;
- Para relatório em branco, utilize modelo como: `No módulo Administração de Pessoal, ao tentar emitir o relatório Demonstrativo de Médias (FPFE005.COL), o mesmo é emitido em branco.`;
- Escreva opções checkbox, combobox e parâmetros entre aspas simples;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Use abreviações somente quando assim aparecer no produto;
- Descreva o nome do botão quando houver referência a botão;
- Utilize códigos de telas, tabelas e campos quando necessário e escreva da mesma forma que aparece no produto;
- Exemplos:
  - `No módulo Administração de Pessoal, ao tentar alterar a tabela/campo R034FUN.TipCon, é apresentada a mensagem: O campo SitAfa é obrigatório.`;
  - `No módulo Administração de Pessoal, ao tentar alterar o Estado Civil do colaborador na tabela R034FUN, é apresentada a mensagem: O campo SitAfa é obrigatório.`;
- Para tag de XML ou webservice, escreva da mesma forma que aparece no arquivo;
- Exemplo: `No módulo Administração de Pessoal, ao gerar o leiaute S-1000, não são levadas as informações na tag <contato>.`;
- Não utilize colchetes, parênteses ou aspas para descrever o incidente, exceto nos casos previstos;
- Não utilize as palavras **Erro** e **Problema**, exceto ao detalhar a mensagem original que as apresentar;
- Exemplo incorreto: `Ao calcular a folha ocorre o erro - ORA-20103: Erro no INSERT...`;
- Exemplo correto: `No módulo Administração de Pessoal, ao calcular a folha, é apresentada a mensagem: ORA-20103: Erro no INSERT...`;
- Quando se tratar de módulo acessado por dentro do Mega Fiscal, utilize o nome do módulo em questão;
- Exemplos:
  - `No módulo Recebimento, ao tentar inserir uma nota de entrada, é apresentada a mensagem: Encontrada divergência no CST do IPI.`;
  - `No módulo Faturamento, ao tentar gravar uma Nota Fiscal de Serviço, é apresentada a mensagem: Data do Vencimento não pode ser menor que a data de Emissão do Documento.`

## 5. Causa

Para descrever a causa do artigo, utilize as orientações a seguir:

- Sempre inicie a frase conforme os exemplos:
  - `Este incidente ocorre, pois os movimentos do período não foram escriturados no módulo Tributação Fiscal.`;
  - `Esta mensagem é apresentada, pois o cálculo está totalizado no módulo Administração de Pessoal.`;
  - `Esta mensagem é retornada, pois as informações não foram levadas no XML devido à Ficha Complementar do colaborador não estar preenchida.`;
- Utilize verbos no presente;
- Informe o caminho/menu somente quando o nome da tela não esclarecer a causa;
- Utilize a barra, com espaço antes e depois, ao descrever caminho/menu;
- Escreva opções checkbox, combobox e parâmetros entre aspas simples;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente se assim aparecer no produto;
- Quando fizer referência a botão, descreva o nome do botão;
- Utilize códigos de telas, tabelas e campos quando necessário e descreva como aparecem no produto;
- Exemplos:
  - `Este incidente ocorre, pois a tabela/campo R034FUN.TipCon não está preenchido.`;
  - `Esta mensagem é apresentada, pois na tabela R034FUN, o campo TipCon está preenchido com a opção '2' - Diretor.`;
- Ao se referir a tag de XML ou webservice, descreva da mesma forma que aparece no arquivo;
- Utilize os sinais de maior e menor;
- Exemplo: `Esta mensagem é retornada, pois as informações não foram levadas no XML, na tag <endereco>, devido à Ficha Complementar do colaborador não estar preenchida.`;
- Não informe causa em artigo de dúvida;
- Não utilize colchetes, parênteses ou aspas, exceto nos casos previstos;
- Não utilize as palavras **Erro** e **Problema** na causa do artigo.

## 6. Solução

Para descrever a solução do artigo, utilize as orientações a seguir:

- Utilize uma frase padrão antes do passo a passo, conforme o modelo: `Para + incidente ou dúvida, realize os passos a seguir:`;
- Exemplos:
  - `Para que a mensagem não seja apresentada ao efetuar o cálculo da folha, realize os passos a seguir:`;
  - `Para que esse incidente não ocorra, realize os passos a seguir:`;
  - `Para gerar a DIRF, realize os passos a seguir:`;
- Descreva a solução em passo a passo sempre que houver uma ação que o usuário precise executar;
- Quando a dúvida for conceito, comportamento do sistema ou situação não atendida pelo produto, a solução deve responder à dúvida, mas não precisa estar em passos, pois não há ação a executar;
- Quando o incidente for conceito ou comportamento do sistema, essa informação constará na Causa e o artigo não terá Solução;
- Utilize verbos no imperativo para o passo a passo, como Faça, Acesse, Execute, Utilize, Realize e Gere;
- Ao final de passo seguido por outro, utilize ponto e vírgula;
- Ao final de passo seguido por imagem, utilize dois-pontos;
- Ao final do último passo, utilize ponto final;
- O padrão de numeração é:

```text
1. Descreva o passo 1;
2. Descreva o passo 2;
3. Descreva o passo 3.
```

- Para subpassos, utilize marcadores ou lista numerada:

```text
1. Descreva o passo 1;
   - Descreva o subpasso 1.1.
```

Ou:

```text
1. Descreva o passo 1;
1.1. Descreva o subpasso 1.1.
```

- Sempre descreva o caminho/menu do sistema na solução;
- Utilize a barra, com espaço antes e depois, quando descrever a sequência do caminho/menu;
- Exemplos:
  1. `Acesse o módulo Administração de Pessoal, clique em Cálculos / Ficha Financeira / Cadastro;`
  2. `Acesse o módulo Administração de Pessoal, clique em eSocial / Consulta Pendências;`
  3. `No Menu, clique em Empresarial / Financeiro / Contas a pagar / Contas a pagar;`
  4. `No Menu, clique em Todos os Módulos / Fiscal / Recebimento / Documento;`
- Para abas dentro da mesma tela, utilize: `Na aba XX, sub aba XX, marque a opção 'XX'.`;
- Quando a barra fizer parte do nome ou estrutura do produto, não utilize espaço antes e depois;
- Exemplo: `Acesse o módulo Administração de Pessoal em Anuais / Informe/Dirf / Gerar.`;
- Para variável de data, utilize `DD/MM/AAAA`;
- Para variável de número ou letra, utilize `XX`;
- Para relatório, informe o nome como aparece no produto e o código do modelo entre parênteses;
- Escreva opções checkbox, combobox e parâmetros entre aspas simples;
- Exemplos:
  - `Marque o parâmetro 'Totalizar Doctos';`;
  - `Marque a opção 'Doctos Baixa';`;
  - `Em Definição Item, selecione a opção 'MT'.`;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente se assim aparecer no produto;
- Quando fizer referência a botão, descreva o nome do botão;
- Exemplo: `Clique no botão Seleção.`;
- Utilize código de telas, tabelas e campos quando necessário e descreva como aparece no produto;
- Exemplos: `R034FUN.TipCon` e `Tabela R034FUN, campo TipCon`;
- Ao se referir a tag de XML ou webservice, descreva como aparece no arquivo;
- Exemplo: `Acesse eSocial / Consulta Pendências e verifique se a tag <endereco> está preenchida no leiaute S-2200.`;
- As palavras **Atenção**, **Importante** e **Observação** devem estar em negrito;
- Coloque destaques em negrito;
- Para descrever SELECT, DELETE ou UPDATE no banco, escreva o comando completo em itálico e caixa alta;
- Exemplo:

```sql
UPDATE R350ADM
SET ENVVAL = 'S'
WHERE IDEEVE = 'XX'
```

- Não utilize colchetes, parênteses ou aspas na solução, exceto nos casos previstos;
- Exemplos:
  - `Clique no botão Editar.`;
  - `Verifique o campo Tipo de Termo.`;
  - `Acesse a aba Responsáveis.`;
  - `Clique na sub aba Documentos de Baixa.`;
- Não utilize as palavras **Erro** e **Problema** na solução;
- Para Portais, descreva os botões da seguinte forma:
  - Ícone Check Verde = Adicionar;
  - Ícone menos `-` Vermelho = Apagar;
  - Ícone Lápis = Editar;
- Para referenciar outro artigo, verifique o modelo e as orientações no artigo **KCS - Frases padrões e modelos de referência para artigos**;
- Inclua frases padrões nos artigos internos que contenham intervenção técnica e nos artigos que envolvam alteração de parâmetro ou configuração. Utilize as frases e orientações do artigo [KCS - Frases padrões e modelos de referência para artigos](https://suporte.senior.com.br/hc/pt-br/articles/4449480413716).

## 7. Imagens

Existe uma forma padrão para configuração das imagens nos artigos da Base de Conhecimento, incluindo formato, espessura da seta e contornos.

Consulte [KCS - Como configurar imagens nos artigos da base de conhecimento](https://suporte.senior.com.br/hc/pt-br/articles/4518609440916).

## 8. Vídeos

Existe uma forma padrão para disponibilizar vídeos nos artigos da Base de Conhecimento.

Consulte [KCS - Como disponibilizar vídeos nos artigos da base de conhecimento](https://suporte.senior.com.br/hc/pt-br/articles/4518627869460).

## 9. Anexos

Utilize anexos somente quando não for possível inserir a informação no corpo do artigo, como formulários para preenchimento e scripts extensos.

Os anexos não são indexados na pesquisa. Por esse motivo, as informações relevantes devem constar no corpo do artigo.

## 10. Formatação do Texto e Configurações do Artigo no Editor

Para formatar e configurar os artigos corretamente, utilize as orientações do artigo [KCS - Como formatar o texto e configurar os artigos da base de conhecimento](https://suporte.senior.com.br/hc/pt-br/articles/4518566936212).

**Atenção:** somente analistas com licenciamento KCS II ou KCS III inserem ou alteram o artigo no editor de artigos. Contudo, é importante que o analista com licenciamento KCS I formate o texto corretamente e esclareça todas as informações pertinentes à inclusão de novo artigo ou à revisão de artigo antes de encaminhar o ticket KCS para a fila de KCS II.

Para a formatação, utilize o template disponibilizado no texto das macros **Incluir novo artigo** ou **Revisão de artigo** e as seguintes configurações:

- Texto completo justificado;
- Fonte padrão da ferramenta Zendesk, sem necessidade de seleção;
- Para seguir o padrão de numeração dos passos, digite o número, seguido de ponto e espaço, antes de descrever o passo;
- Não utilize a lista numerada da ferramenta Zendesk;
- Não utilize parágrafo no artigo, exceto quando utilizar lista com marcadores;
- Sempre que precisar dessa funcionalidade, utilize a lista com marcadores da ferramenta Zendesk;
- Informe os Rótulos;
- Rótulos são sinônimos e podem aumentar a relevância do artigo em uma pesquisa, mas devem ser usados com cuidado;
- É mais importante garantir que o título e o corpo contenham palavras-chave relevantes;
- Exemplo: se o artigo se refere à tabela do INSS, podem ser utilizados os rótulos `tabela contribuição previdenciária` e `tabela previdência social`;
- **Atenção:** não insira nos rótulos palavras-chave que já constem no título ou no corpo do artigo;
- Informe se o artigo é interno ou não, conforme as orientações:
  - **Artigo Interno, somente suporte:** visível apenas para agentes e administradores. Inclui artigos com comando de banco de dados, cenário específico de cliente, solução paliativa ou informação exclusiva ao suporte;
  - **Artigo Interno, suporte, consultores e canais:** visível para agentes, consultores e canais, além do suporte;
  - **Artigo Externo:** visível para todos e disponibilizado para toda a rede, inclusive externa;
- Informe a Categoria e a Seção conforme o Produto e Módulo do artigo.

## 11. Outras Informações

- Não utilize o nome da plataforma Ellevo nos artigos;
- Utilize a expressão **ferramenta de atendimento anterior** quando precisar citar a plataforma Ellevo.
