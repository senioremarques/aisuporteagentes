# Operação na VM — segurança e permissões (regras firmes)

Esta VM (Teste422, Windows Server, IP 10.0.8.19) é monitorada pela infra da organização.
Acesso e upgrade desta VM custaram confiança; não arrisque isso. Regras abaixo são
obrigatórias e têm precedência sobre conveniência técnica.

## 1. Nada no SO sem autorização explícita

- NÃO executar ações no sistema operacional sem o aval explícito do usuário (Evan).
- PROIBIDO criar/alterar/rodar: tarefas agendadas (schtasks), serviços do Windows, execução
  como SYSTEM/LocalSystem, alteração de ACL/permissões, scripts privilegiados.
  Isso dispara alertas de segurança da infra (já ocorreu: tarefas HubProbe/HubE2E criadas em
  testes geraram alerta do analista de infra sobre o usuário Evan). Não repetir.
- Permitido sem pedir: ler arquivos/logs, editar código e config DO PROJETO, e disparar
  análise do Hub pela API (porta normal), que não exige privilégio elevado.
- Permitido sem pedir (autorizado pelo Evan), SEMPRE avisando antes o quê e por quê:
  `Restart-Service HubAPI` / `Restart-Service HubNginx` quando um build/config exigir. Antes,
  checar `Get-Process kiro-cli` (não derrubar análise em andamento); depois, validar `/api/health`.
  Detalhes em `transparencia-acoes.md`.

## 2. Como testar o Hub (sem levantar alertas)

- Preferir SEMPRE a API do Hub para testar (ex.: POST `/api/conversa/investigador-logs/mensagem`
  com o token de admin, multipart). É o caminho legítimo e não exige SYSTEM.
- Se um teste precisar de algo que NÃO seja via API, PAUSAR e pedir ao usuário: descrever o
  teste para ele fazer direto no Hub (pela tela) e aguardar o retorno/aval dele.
- Nunca reproduzir o ambiente do serviço via tarefa agendada ou execução como SYSTEM.

## 3. Permissões/privilégios: basear-se SEMPRE no usuário Evan

- Ao investigar permissões, DACL, perfis ou privilégios, basear-se exclusivamente no usuário
  **evan.marques@senior.com.br** (`SENIOR\Evan.Marques`) e seus diretórios.
- A pasta `C:\Users\Evan.Marques` também tem permissão do analista de infra
  `alexandre.rocha@senior.com.br` (SID ...-34848). NÃO remover, alterar nem depender dessa
  permissão; não envolver a conta dele em nenhuma ação. Isso é tratativa de infra, fora do
  escopo do agente, e será resolvido entre Evan e o Alexandre.
- Consequência conhecida: o codebase-memory recusa abrir o índice enquanto houver essa
  permissão cruzada ("DACL grants mutation rights to untrusted identity"). NÃO tentar
  contornar mexendo em ACL. Tratar como pendência externa; seguir com o que não depende do
  índice (ex.: a etapa 1 do investigador, que só usa os MCPs de logs).
