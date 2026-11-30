---
titulo: "Template KCS - Dúvida"
tipo_artigo: "duvida"
idioma: "pt-BR"
fonte_normativa: "../contexto/kcsGuiaEstiloEdicaoArtigo.md"
---

# Template KCS de Dúvida

## Finalidade e linha de raciocínio

Use este template somente para artigos que:

- esclareçam conceitos, campos ou parâmetros do sistema;
- expliquem como realizar um processo;
- esclareçam legislação ou comportamento funcional;
- possam ser estruturados como pergunta e resposta;
- não possuam uma causa de incidente.

Antes de redigir, confirme esta sequência:

1. Existe uma pergunta funcional, conceitual ou de procedimento clara?
2. O conteúdo não descreve uma ocorrência, mensagem ou situação anormal?
3. A resposta pode ser apresentada como explicação ou passo a passo?
4. Não existe necessidade de uma seção Causa?

Se existir uma causa para explicar uma ocorrência, não use este template. Utilize `templateKcsIncidente.md`.

## Dados de preparação

- Ticket relacionado:
- Produto:
- Módulo, aplicativo ou portal:
- Versão ou aplicação, quando relevante:
- Processo ou rotina:
- Tela ou caminho:
- Integração, quando aplicável:
- Webservice, regra ou função, quando aplicável:
- Relatório e modelo, quando aplicável:
- Fonte técnica ou documental:
- Público sugerido:

# Artigo

## Título

`[PRODUTO] - [PROCESSO OU ROTINA] - [COMO, QUANDO, QUAL OU QUAIS + COMPLEMENTO]`

Exemplos de estrutura:

- `GKO FRETE - Auditoria - Como é criada a linha de cálculo de Ajuste Complementar Fixo`
- `CONFIRMA FACIL - Leadtime - Qual a função do Leadtime`
- `HCM - eSocial - Como gerar eventos não periódicos`

## Regras obrigatórias para o título

Use a estrutura:

```text
Produto - Processo ou rotina - Pergunta ou situação
```

Aplique todas as regras abaixo:

- Identifique o produto e o processo ou rotina para que o leitor reconheça o contexto do artigo;
- Não utilize código numérico no título. Ao revisar artigo existente, elimine o código numérico;
- Não termine o título com ponto final, exclamação ou interrogação;
- Use pontuação somente quando a mensagem de incidente possuir mais de uma sentença;
- Não utilize o nome do módulo no título, exceto quando for necessário diferenciar uma rotina existente em mais de um módulo do mesmo produto;
- Utilize `SENIOR X` como produto quando o artigo se referir a tenant;
- Detalhe GOUP, Senior X, XT ou Legado quando for necessário diferenciar a versão ou aplicação;
- Não utilize códigos de telas, tabelas ou campos no título, exceto quando fizerem parte da mensagem apresentada;
- Não utilize colchetes, aspas ou parênteses no título, salvo as exceções previstas, como o código do modelo de relatório;
- Para variável de data, utilize `DD/MM/AAAA`, em maiúsculo;
- Para variável de número ou letra, utilize `XX`, com dois caracteres em maiúsculo;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente quando elas forem exibidas dessa forma no produto;
- Para rejeições de NF-e, NFS-e e MDF-e, informe o fornecedor;
- Não utilize as palavras **Erro** e **Problema** como nome do processo ou rotina. Utilize-as somente quando fizerem parte da mensagem original;
- Quando o assunto for uma integração entre produtos Senior ou entre um produto Senior e outro software, informe a integração no processo ou rotina;
- Quando o assunto for webservice, use a palavra `webservice` no processo ou rotina, mas não informe o nome do webservice no título;
- Quando o assunto for uma regra ou função, informe a regra ou função no processo ou rotina;
- Para eSocial, informe o leiaute quando o artigo for específico. Quando não for específico de um leiaute, informe `eSocial` no processo ou rotina;
- Quando o mesmo conteúdo se aplicar a mais de um leiaute do eSocial, crie um artigo separado para cada leiaute;
- Para relatório, informe o nome exibido no produto e o código do modelo entre parênteses;
- Se o assunto for HCM e a solução estiver no eDocs, mantenha HCM como produto;
- Utilize eDocs como produto somente quando o conteúdo for exclusivamente do eDocs e não estiver relacionado a outro produto;
- Não informe SGU, Vislog, SeniorConfigCenter, WA ou BA como produto. Se o assunto impactar qualquer produto, utilize `TECNOLOGIA`; se impactar apenas um produto, informe o produto impactado;
- Quando a dúvida, o incidente e a solução estiverem fora dos produtos e aplicativos Senior, utilize o nome do aplicativo ou ferramenta impactada no lugar do produto.


### Regras específicas do título de Dúvida

- Formule o título como pergunta, mas não utilize interrogação no final;
- Utilize preferencialmente Como, Quando, Qual ou Quais;
- Não inicie com `Por quê`. Quando existe um porquê, existe uma causa, e o artigo deve seguir a estrutura de Incidente;
- Não utilize as palavras **Erro** e **Problema** para formular a dúvida.

## Dúvida

`[Como, Quando, Qual ou Quais + verbo/processo + contexto + módulo, aplicativo ou portal?]`

### Regras obrigatórias da Dúvida

- Inicie preferencialmente com **Como**, **Quando**, **Qual** ou **Quais**, seguidas de verbo ou processo;
- Escreva a pergunta com interrogação ao final nesta seção;
- Informe o módulo, aplicativo, portal ou versão ao final da pergunta quando isso for necessário para contextualizar;
- Se a solução não for exclusiva de GOUP ou XT, informe somente o módulo;
- Para Trucker ou produto sem módulos, informe o nome do produto;
- Em Portais ou eDocs, não é necessário usar a palavra módulo;
- Em aplicativos e APIs, não é necessário usar as palavras módulo ou aplicativo;
- Informe caminho ou menu quando o nome do módulo ou da tela não esclarecer onde ocorre a dúvida;
- Separe os níveis do caminho por barra com espaço antes e depois;
- Informe a integração quando aplicável;
- Informe o nome completo do webservice na descrição da dúvida;
- Informe a regra ou função na descrição da dúvida;
- Utilize `DD/MM/AAAA` para datas variáveis e `XX` para números ou letras variáveis;
- Para emissão de relatório, não utilize o processo. Use a estrutura: como emitir relatório + nome e modelo do relatório + módulo;
- Preserve o nome do relatório e o código do modelo entre parênteses;
- Escreva checkbox, combobox, opções e parâmetros entre aspas simples;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente quando aparecem dessa forma no produto;
- Informe o nome de botões quando forem relevantes;
- Utilize códigos de telas, tabelas e campos quando necessário e preserve sua grafia;
- Para tags de XML ou webservice, preserve a grafia e os sinais de maior e menor;
- Não utilize colchetes, parênteses ou aspas, salvo as exceções previstas;
- Não utilize as palavras **Erro** e **Problema**;
- Não crie seção Causa.

## Solução

`[Resposta direta ou introdução do passo a passo]`

### Linha de raciocínio para a Solução

1. Se a dúvida for conceitual, comportamento do sistema ou situação não atendida, responda diretamente, sem criar passos artificiais;
2. Se existir uma ação que o usuário deve executar, utilize passo a passo;
3. Responda exatamente à pergunta formulada na seção Dúvida;
4. Não transforme hipótese em orientação;
5. Não acrescente Causa.

## Regras obrigatórias para a solução

- Quando houver ação a executar, introduza o passo a passo com uma frase no padrão: `Para [atender à dúvida ou resolver a situação], realize os passos a seguir:`;
- Utilize verbos no imperativo, como Acesse, Faça, Execute, Utilize, Realize e Gere;
- Termine cada passo intermediário com ponto e vírgula;
- Termine o passo anterior a uma imagem com dois-pontos;
- Termine o último passo com ponto final;
- Digite manualmente o número, o ponto e o espaço de cada passo. Não use a lista numerada automática do editor do Zendesk;
- Para subpassos, utilize marcadores ou numeração hierárquica;
- Informe sempre o caminho ou menu necessário para executar a ação;
- Separe os níveis do caminho por barra com espaço antes e depois, como `Cálculos / Ficha Financeira / Cadastro`;
- Quando a barra fizer parte do nome ou da estrutura do produto, preserve a grafia exibida no produto;
- Para abas, utilize o padrão: `Na aba XX, sub aba XX, marque a opção 'XX'.`;
- Para variável de data, utilize `DD/MM/AAAA`;
- Para variável de número ou letra, utilize `XX`;
- Para relatório, preserve o nome exibido no produto e o código do modelo entre parênteses;
- Escreva nomes de checkbox, combobox, opções e parâmetros entre aspas simples;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente quando elas aparecerem dessa forma no produto;
- Quando houver referência a botão, informe o nome do botão;
- Utilize códigos de telas, tabelas e campos quando necessário e preserve a grafia exibida no produto;
- Para tags de XML ou webservice, preserve a grafia original e os sinais de maior e menor;
- Escreva **Atenção**, **Importante** e **Observação** em negrito;
- Use negrito para destaques relevantes;
- Quando houver SELECT, DELETE ou UPDATE, escreva o comando completo em caixa alta e itálico no editor final;
- Não utilize colchetes, parênteses ou aspas, exceto nas situações previstas pelas regras;
- Não utilize as palavras **Erro** e **Problema** na solução, exceto quando forem parte de uma mensagem original que precise ser preservada;
- Para Portais, represente os botões assim: Ícone Check Verde = Adicionar; Ícone menos Vermelho = Apagar; Ícone Lápis = Editar;
- Para referenciar outro artigo ou incluir frase padrão em conteúdo interno, intervenção técnica, alteração de parâmetro ou configuração, consulte o artigo oficial `KCS - Frases padrões e modelos de referência para artigos`;
- Não invente passos, menus, campos, parâmetros, comandos ou resultados. Quando faltarem informações, registre a lacuna para validação humana.


## Modelo de solução direta

```markdown
## Solução

[Resposta objetiva ao conceito, comportamento, campo, parâmetro ou legislação.]
```

## Modelo de solução com passos

```markdown
## Solução

Para [atender à dúvida], realize os passos a seguir:

1. Acesse [módulo, aplicativo ou portal] em [menu / submenu];
2. Selecione a opção '[opção]';
3. Clique no botão [nome do botão].
```

## Regras de mídia, anexos, formatação e publicação

### Imagens

- Siga o padrão oficial de configuração de imagens, incluindo formato, seta e contornos;
- Quando uma imagem for necessária, indique exatamente em qual passo ela deve ser inserida;
- Consulte a fonte oficial específica sobre configuração de imagens antes da publicação.

### Vídeos

- Siga o padrão oficial para disponibilização de vídeos;
- Consulte a fonte oficial específica sobre vídeos antes da publicação.

### Anexos

- Utilize anexos somente quando não for possível inserir a informação no corpo, como formulários e scripts extensos;
- Como anexos não são indexados na pesquisa, mantenha no corpo todas as informações relevantes para localização e compreensão do artigo.

### Formatação no editor

- Mantenha o texto completo justificado;
- Utilize a fonte padrão do Zendesk;
- Não utilize parágrafos, exceto quando houver lista com marcadores;
- Utilize a lista com marcadores do Zendesk quando essa estrutura for necessária;
- Somente analistas com licenciamento KCS II ou KCS III inserem ou alteram o artigo no editor;
- Analistas com licenciamento KCS I devem formatar corretamente o conteúdo e esclarecer todas as informações antes de encaminhar o ticket para a fila KCS II.

### Rótulos

- Informe rótulos com sinônimos úteis à pesquisa;
- Priorize palavras-chave relevantes no título e no corpo;
- Não repita nos rótulos palavras-chave que já estejam no título ou no corpo.

### Visibilidade

Classifique a visibilidade sugerida:

- `Artigo Interno, somente suporte`: conteúdo com comando de banco, cenário específico de cliente, solução paliativa ou informação exclusiva do suporte;
- `Artigo Interno, suporte, consultores e canais`: conteúdo destinado também a consultores e canais;
- `Artigo Externo`: conteúdo que pode ser disponibilizado a todos.

### Categoria e seção

- Informe a categoria e a seção de acordo com o produto e o módulo;
- Não invente categoria ou seção quando essas informações não estiverem disponíveis.

### Terminologia

- Não utilize o nome da plataforma Ellevo;
- Quando necessário, utilize a expressão `ferramenta de atendimento anterior`.


## Metadados para encaminhamento

- Classificação: Dúvida
- Produto:
- Módulo, aplicativo ou portal:
- Categoria sugerida:
- Seção sugerida:
- Visibilidade sugerida:
- Rótulos sugeridos:
- Imagem necessária: Sim / Não
- Vídeo necessário: Sim / Não
- Anexo necessário: Sim / Não
- Pontos pendentes de validação humana:
- Artigos relacionados:

## Checklist final de Dúvida

- [ ] O conteúdo é realmente uma dúvida, conceito, parâmetro, legislação ou instrução de processo;
- [ ] A estrutura contém somente Dúvida e Solução;
- [ ] Não existe seção Causa;
- [ ] O título contém produto, processo ou rotina e pergunta;
- [ ] O título não termina com interrogação;
- [ ] A seção Dúvida está formulada como pergunta;
- [ ] A pergunta não começa com Por quê;
- [ ] A solução responde diretamente à dúvida;
- [ ] Há passos somente quando existe ação do usuário;
- [ ] Menus, campos, opções, parâmetros, botões, tags e relatórios seguem a grafia do produto;
- [ ] Datas variáveis usam DD/MM/AAAA e demais variáveis usam XX;
- [ ] As palavras Erro e Problema não foram utilizadas fora das exceções permitidas;
- [ ] Rótulos não repetem palavras já existentes no título ou corpo;
- [ ] A visibilidade foi sugerida conforme o conteúdo;
- [ ] Informações relevantes estão no corpo, não apenas em anexos;
- [ ] Não há informações inventadas ou não confirmadas.

## Fonte normativa

Este template deriva do arquivo:

`contexto/kcsGuiaEstiloEdicaoArtigo.md`

Fonte oficial registrada no arquivo normativo:

`https://suporte.senior.com.br/hc/pt-br/articles/4418144222228-KCS-Guia-de-estilo-para-edi%C3%A7%C3%A3o-de-artigos`

Em caso de divergência, atualização ou dúvida, prevalece a fonte oficial após validação humana.

