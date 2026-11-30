# Base KCS local

Pasta lida pelos agentes **Consulta de Base de Conhecimento** e **Curadoria Sara** para
verificar artigos existentes. Não há acesso ao Zendesk (sem API e sem login), então esta
pasta é a forma de dar aos agentes os artigos internos.

## Como alimentar
1. Exporte ou copie o artigo (título, link, corpo) para um arquivo `.md` ou `.txt`.
2. Nomeie pelo ID do artigo, ex.: `4418144222228-kcs-guia-de-estilo.md`.
3. No topo do arquivo, informe:
   ```
   titulo: <título do artigo>
   link: https://suporte.senior.com.br/hc/pt-br/articles/<id>
   produto: <produto>
   visibilidade: interno | externo
   ```

Sem arquivos aqui, os agentes usam só as páginas públicas de `suporte.senior.com.br` e
registram como "Não confirmado na base KCS (acesso restrito)" o que exigir login.

A pasta pode ser trocada pela variável `KCS_DIR` no `.env` do backend.
