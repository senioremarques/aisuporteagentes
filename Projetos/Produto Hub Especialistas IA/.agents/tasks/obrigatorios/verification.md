# Verificação: campos obrigatórios (3 agentes)

## O que rodou
- `tsc --noEmit` em `app\api`: sem erros (exit 0).
- `ng build` em `app\web`: concluído sem erros (exit 0). Único aviso: orçamento de tamanho do `chat.scss` (9,41 kB; limite 6 kB), aviso apenas.
- Testes de API/UI não rodados (exigem restart do HubAPI, não autorizado; sem crédito de IA). Conferência por leitura abaixo.

## O back mudou? Sim (precisa de build + Restart-Service HubAPI, rotina da seção 20 do steering, para valer)
Arquivos:
- `app/api/src/domain/obrigatorios.ts` (novo): `montarErroObrigatorios`, frase padrão "Não é possível continuar: preencha os campos obrigatórios: ...".
- `app/api/src/domain/tarefa.ts`: `CAMPOS_OBRIGATORIOS_ENTRADA_INCIDENTE` e `faltandoEntradaIncidente`.
- `app/api/src/routes.ts`: 400 com `{erro, faltando}` em `/agente/:id/analisar` e `/conversa/:id/mensagem` (consulta sem `consultarCodigo`; na conversa só na 1ª mensagem), investigador-logs etapa 1 (sem `fonte` válida, `periodo` ou `primitiva`), `/tarefa/gerar` (Incidente/Erro, antes de OCR, vaga, cota e IA; "Anexe o ticket..." continua primeiro quando não há nenhuma entrada, preservando o teste-fila).

Front (`app/web/src/app`): `core/obrigatorios.ts` (novo), `pages/chat/{chat.ts,chat.html,chat.scss}`, `pages/tarefa/{tarefa.ts,tarefa.html,tarefa.scss}`, `pages/agente/agente.ts`.

## Campos obrigatórios por agente
- **Consulta de Rotina de Produto**: Código-fonte (marcado, travado, "* obrigatório"). Documentação e KCS seguem opcionais.
- **Investigador de Logs (etapa 1)**: Kibana, Período (atalho, ou Início e Fim ambos, fim depois do início), Primitiva. Opcionais com dica visível: Mensagem do log e Usuário. Etapa 2 e "Tentar de novo" não exigem de novo (validação só com `!iniciada()` no front e `!continuacao` no back).
- **Criador de Tarefas (Incidente/Erro)**: Ticket (PDF), Relato, Ambiente (Produção/Homologação), Tenant, Cliente, Módulo, Impacto, Contorno temporário, Simulação interna, Tenant interno, Prints (≥1). Exceção: .har. Serviço e Documentação inalterados.

## Comportamento no front
Botão continua clicável; ao faltar campo: não envia, mostra caixa `role="alert"` com "Não é possível continuar: preencha os campos obrigatórios: ...", "Campo obrigatório." sob cada campo, borda vermelha e scroll até o aviso. Cores só por variáveis de tema (`--red`, `color-mix`); grids já responsivos.

## Decisão e dúvida do item 1
Interpretei "agente código fonte" como a fonte "Código-fonte" do card "Consulta de Rotina de Produto", sempre marcada. Efeito: não é mais possível consultar só Documentação ou só KCS por esse card. Dúvida para o Evan: era isso, ou obrigar outro campo (ex.: Produto/módulo)?
Outras decisões a confirmar: Prints obrigatórios (≥1) no Incidente/Erro; Primitiva obrigatória também no Legado (Elastic).

## Pendente
Deploy do back (restart) e testes de API do plano; conferência visual (tema escuro, celular). Seção 42 do steering não escrita.
