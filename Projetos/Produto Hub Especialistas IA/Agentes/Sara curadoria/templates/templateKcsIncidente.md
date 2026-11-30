---
titulo: "Template KCS - Incidente"
tipo_artigo: "incidente"
idioma: "pt-BR"
fonte_normativa: "../contexto/kcsGuiaEstiloEdicaoArtigo.md"
---

# Template KCS de Incidente

## Finalidade e linha de raciocínio

Use este template somente para artigos que:

- esclareçam uma ocorrência apresentada pelo sistema;
- descrevam uma mensagem apresentada ao usuário;
- descrevam um retorno do Governo;
- descrevam uma situação ou comportamento anormal;
- possuam uma causa confirmada.

Antes de redigir, confirme esta sequência:

1. Existe uma ocorrência, mensagem ou situação identificável?
2. A causa está confirmada por fonte, teste, documentação, log ou código?
3. Existe uma ação do usuário para corrigir ou evitar a ocorrência?
4. Se não houver ação, a causa representa um conceito ou comportamento do sistema?

Todo artigo de incidente possui Causa. A seção Solução é obrigatória quando houver ação e pode ser omitida somente quando a Causa explicar um conceito ou comportamento do sistema sem ação a executar.

## Dados de preparação

- Ticket relacionado:
- Produto:
- Módulo, aplicativo ou portal:
- Versão ou aplicação, quando relevante:
- Processo ou rotina:
- Tela ou caminho:
- Mensagem completa:
- Mensagem de log complementar:
- Retorno do Governo, quando aplicável:
- Integração, quando aplicável:
- Webservice, regra ou função, quando aplicável:
- Relatório e modelo, quando aplicável:
- Causa confirmada por:
- Fonte técnica ou documental:
- Público sugerido:

# Artigo

## Título

`[PRODUTO] - [PROCESSO OU ROTINA] - [MENSAGEM OU SITUAÇÃO]`

Exemplos de estrutura:

- `ERP - Contas a Pagar - Não foi possível gravar os rateios`
- `HCM - Provisão - Não gera provisão de férias`
- `HCM - S-2206 - Observação do contrato deve conter no mínimo 03 caracteres`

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


### Regras específicas do título de Incidente

- Preserve a mensagem completa quando o incidente for representado por uma mensagem;
- Para incidente sem mensagem, descreva objetivamente a situação;
- Não use as palavras **Erro** e **Problema** no processo ou rotina. Preserve-as somente se fizerem parte da mensagem original;
- Quando a mensagem possuir mais de uma sentença, preserve a pontuação interna, mas não termine o título com pontuação.

## Incidente

`[No módulo ou aplicação XX, ao tentar ou ao realizar XX, é apresentada ou retornada a mensagem: mensagem completa.]`

### Linha de raciocínio do Incidente

1. Identifique se o usuário não consegue concluir uma ação ou se a ocorrência é consequência de um processo;
2. Use `ao tentar` quando não for possível concluir a ação;
3. Use `ao realizar` quando o incidente decorrer do processo;
4. Use `é apresentada a mensagem` para mensagem do sistema;
5. Use `é retornada a mensagem` para retorno do Governo;
6. Preserve a mensagem completa;
7. Inclua log complementar somente quando trouxer informação relevante e diferente da mensagem principal.

### Regras obrigatórias do Incidente

- Utilize verbos no presente;
- Siga o modelo: `No módulo XX, ao realizar XX, [situação ou mensagem].`;
- Detalhe módulo, aplicativo, portal e, quando necessário, GOUP, XT ou Senior X;
- Se a solução não for exclusiva de GOUP ou XT, informe somente o módulo;
- Para Trucker ou produto sem módulos, informe o nome do produto;
- Em Portais ou eDocs, não é necessário utilizar a palavra módulo;
- Em aplicativos, não é necessário utilizar módulo ou aplicativo;
- Informe caminho ou menu quando o nome do módulo ou da tela não esclarecer o local da ocorrência;
- Separe os níveis do caminho por barra com espaço antes e depois;
- Informe a integração quando aplicável;
- Informe o nome completo do webservice na descrição;
- Informe a regra ou função na descrição;
- Utilize `DD/MM/AAAA` para datas variáveis e `XX` para números ou letras variáveis;
- Para relatório, preserve o nome exibido no produto e o código do modelo entre parênteses;
- Para relatório em branco, descreva que o relatório é emitido em branco;
- Escreva checkbox, combobox, opções e parâmetros entre aspas simples;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente quando aparecem dessa forma no produto;
- Informe o nome de botões quando forem relevantes;
- Utilize códigos de telas, tabelas e campos quando necessário e preserve sua grafia;
- Para tags de XML ou webservice, preserve a grafia e os sinais de maior e menor;
- Não utilize colchetes, parênteses ou aspas, salvo as exceções previstas;
- Não utilize as palavras **Erro** e **Problema**, exceto na mensagem original;
- Em módulos acessados pelo Mega Fiscal, utilize o nome do módulo efetivamente envolvido.

## Causa

`[Este incidente ocorre, pois... / Esta mensagem é apresentada, pois... / Esta mensagem é retornada, pois...]`

### Linha de raciocínio da Causa

1. Relacione diretamente a causa à ocorrência descrita;
2. Escolha a abertura coerente com o incidente;
3. Informe apenas causa confirmada;
4. Não transforme correlação, suspeita ou hipótese em causa;
5. Quando a causa não estiver confirmada, não conclua o artigo como pronto para publicação.

### Regras obrigatórias da Causa

- Inicie com uma das estruturas:
  - `Este incidente ocorre, pois [causa confirmada].`
  - `Esta mensagem é apresentada, pois [causa confirmada].`
  - `Esta mensagem é retornada, pois [causa confirmada].`
- Utilize verbos no presente;
- Informe caminho ou menu somente quando o nome da tela não esclarecer a causa;
- Separe os níveis do caminho por barra com espaço antes e depois;
- Escreva checkbox, combobox, opções e parâmetros entre aspas simples;
- Escreva NF-e, MDF-e, CT-e, NFS-e e EFD-Reinf com hífen;
- Utilize abreviações somente quando aparecem dessa forma no produto;
- Informe o nome de botões quando forem relevantes;
- Utilize códigos de telas, tabelas e campos quando necessário e preserve sua grafia;
- Para tags de XML ou webservice, preserve a grafia e os sinais de maior e menor;
- Não utilize colchetes, parênteses ou aspas, salvo as exceções previstas;
- Não utilize as palavras **Erro** e **Problema** na causa;
- Não publique causa baseada apenas em hipótese.

## Solução

`[Omitir somente quando a Causa explicar um conceito ou comportamento sem ação a executar.]`

### Linha de raciocínio para a Solução

1. Determine se existe ação do usuário;
2. Se houver ação, crie o passo a passo;
3. Se não houver ação e a Causa explicar um comportamento do sistema, omita a seção Solução;
4. Não inclua correção técnica, comando ou alteração sem evidência e validação humana;
5. A solução deve atuar sobre a causa descrita, não apenas contornar o sintoma.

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


## Modelo completo com solução

```markdown
## Incidente

No módulo [módulo], ao tentar ou ao realizar [ação], é apresentada ou retornada a mensagem: [mensagem completa].

## Causa

Esta mensagem é apresentada ou retornada, pois [causa confirmada].

## Solução

Para que [situação desejada], realize os passos a seguir:

1. Acesse [módulo, aplicativo ou portal] em [menu / submenu];
2. Selecione a opção '[opção]';
3. Clique no botão [nome do botão].
```

## Modelo sem solução

```markdown
## Incidente

[Descrição da ocorrência ou mensagem.]

## Causa

Este incidente ocorre, pois [conceito ou comportamento confirmado do sistema].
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

- Classificação: Incidente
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

## Checklist final de Incidente

- [ ] O conteúdo descreve uma ocorrência, mensagem, retorno ou situação anormal;
- [ ] A estrutura contém Incidente e Causa;
- [ ] A seção Solução existe quando há ação do usuário;
- [ ] A Solução foi omitida somente quando a Causa explica comportamento ou conceito sem ação;
- [ ] O título contém produto, processo ou rotina e mensagem ou situação;
- [ ] O título não termina com pontuação;
- [ ] A mensagem completa foi preservada;
- [ ] Foi utilizado `ao tentar` ou `ao realizar` corretamente;
- [ ] Foi utilizado `é apresentada a mensagem` ou `é retornada a mensagem` corretamente;
- [ ] A causa está confirmada e diretamente ligada ao incidente;
- [ ] A solução atua sobre a causa;
- [ ] Menus, campos, opções, parâmetros, botões, tags e relatórios seguem a grafia do produto;
- [ ] Datas variáveis usam DD/MM/AAAA e demais variáveis usam XX;
- [ ] As palavras Erro e Problema aparecem somente nas exceções permitidas;
- [ ] Rótulos não repetem palavras já existentes no título ou corpo;
- [ ] A visibilidade foi sugerida conforme o conteúdo;
- [ ] Informações relevantes estão no corpo, não apenas em anexos;
- [ ] Não há informações inventadas ou causas baseadas somente em hipótese.

## Fonte normativa

Este template deriva do arquivo:

`contexto/kcsGuiaEstiloEdicaoArtigo.md`

Fonte oficial registrada no arquivo normativo:

`https://suporte.senior.com.br/hc/pt-br/articles/4418144222228-KCS-Guia-de-estilo-para-edi%C3%A7%C3%A3o-de-artigos`

Em caso de divergência, atualização ou dúvida, prevalece a fonte oficial após validação humana.

