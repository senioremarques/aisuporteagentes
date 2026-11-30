# Formato de resposta ao envolver código-fonte

Sempre que a resposta envolver análise de código (bug, regra de negócio, comportamento
do produto, de-para entre camadas, etc.), traga:

1. **Trecho real do fonte** — o código exato lido do arquivo (não parafraseado por
   sub-agente). Use bloco de código com a linguagem correta. Se citar sub-agente,
   confirme o trecho lendo o arquivo antes de mostrar.

2. **Referência ao arquivo SEMPRE como texto simples**, relativa ao repositório, no formato
   `repo/.../Arquivo.java (linha N)`. NUNCA use link (`vscode:`, `file:` ou qualquer outro) e
   NUNCA escreva caminho da máquina (`C:\`, `C:/`, `/Users/`, `Workspace\Projetos\`).
   Cite a referência logo acima do bloco de código.

3. **De-para / comparação** — quando o problema for divergência entre camadas
   (ex.: backend x frontend, legado x plataforma X), apresente uma tabela ou blocos
   lado a lado deixando explícita a diferença.

## Exemplo de citação de trecho

Exemplo ilustrativo (nomes fictícios; não use como pista de busca):

projeto-backend/.../ExemploService.java (linha 120)

```java
int limite = config.getLimite() != null ? config.getLimite() : 0;
```

## Observações

- Se a informação veio de um sub-agente (consulta-codigo, context-gatherer, etc.),
  valide o trecho lendo o arquivo real antes de apresentá-lo como código.
- Sempre indicar se o trecho é do LEGADO (Wildfly / gestao-pessoas-fontes / Painel de
  gestão) ou da PLATAFORMA X (microserviços), pois isso muda onde a correção ocorre.
- Deixar claro o que foi confirmado no fonte versus o que não pôde ser verificado.
- Quando o prompt do Hub trouxer "Perfil do solicitante: resposta explicativa", NÃO inclua
  trechos de código, blocos, nomes de arquivo nem números de linha: essa regra prevalece sobre
  os itens 1 e 2 acima.
