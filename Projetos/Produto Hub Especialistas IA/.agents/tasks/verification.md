# Verificação: Redefinição de senha pelo administrador

## O que foi rodado
- `npm run build` em `app/api` (tsc): **passou, sem erros** (exit 0).
- `npx ng build` em `app/web`: **passou, sem erros** (exit 0). Único aviso: budget de `chat.scss` (já existia, não relacionado).
- Não foi feito teste manual/E2E nem foi reiniciado nenhum serviço. A lógica foi validada só por compilação.

## Arquivos alterados
Backend (`app/api/src`):
- `services/usuarios.ts`: campo `trocarSenha`, `gerarSenhaTemporaria()`, `redefinirSenha()`, `trocarSenhaPropria()`; `login()` recusa com motivo `trocar_senha`.
- `auth.ts`: endpoints novos, rate limit de troca de senha e comparação do `x-admin-secret` em tempo constante (`timingSafeEqual` sobre SHA-256).

Frontend (`app/web/src/app`):
- `core/hub-api.service.ts`: `redefinirSenhaUsuario()`.
- `core/auth.service.ts`: `trocarSenha()`.
- `pages/admin-usuarios/admin-usuarios.{ts,html,scss}`: botão "Redefinir senha", painel de confirmação e cartão da senha temporária.
- `pages/login/login.{ts,html}`: tela de troca obrigatória e dica "Esqueceu a senha? Solicite ao administrador".

## Endpoints
1. `POST /api/admin/usuarios/:id/redefinir-senha` (header `x-admin-secret`, mesmo guard `ehAdmin`)
   - Corpo (opcional): `{ "senha": "minimo 6 caracteres" }`. Sem `senha`, gera uma temporária de 12 caracteres.
   - Resposta: `{ "ok": true, "trocaObrigatoria": true, "senhaTemporaria": "..." }` (`senhaTemporaria` só vem quando foi gerada; aparece uma única vez).
   - Erros: 401 (admin inválido), 400 (senha curta), 404 (usuário inexistente).
   - Efeitos: novo salt + hash scrypt (mesmo mecanismo do cadastro), sessões ativas do usuário encerradas, flag `trocarSenha=true`.
2. `POST /api/auth/trocar-senha` (público, com rate limit de 10 tentativas/15 min por IP)
   - Corpo: `{ "email", "senhaAtual", "novaSenha" }` (nova ≥ 6 caracteres e diferente da atual).
   - Resposta: `{ "ok": true }`; 401 se email/senha atual inválidos; 429 se exceder o limite.
3. `POST /api/auth/login` mudou: se `trocarSenha=true` e a senha estiver correta, responde 403 `{ erro, trocarSenha: true }` **sem emitir token**. A troca é, portanto, imposta pelo servidor.

Senhas nunca são logadas (o log registra só `senha_redefinida_admin` / `senha_trocada`).

## Como usar na tela
1. `/admin-usuarios` → informar o ADMIN_SECRET → aba **Usuários**.
2. Na linha do usuário, clicar **Redefinir senha**.
3. Deixar o campo vazio (gera temporária) ou digitar uma senha; **Confirmar**.
4. Se foi gerada, ela aparece num cartão (com botão Copiar) **somente uma vez**. Repassar ao usuário por canal seguro.
5. No login, o usuário digita email + senha temporária; o Hub pede a nova senha (com confirmação) e entra em seguida.

## Decisão sobre e-mail ("Esqueci minha senha")
**Não implementado.** Não há infraestrutura de e-mail no código nem em `.env.example` (busca por smtp/nodemailer/mailer sem resultados). Para implementar seria necessário:
- Servidor SMTP corporativo (host, porta, TLS, usuário/senha ou relay autorizado) e remetente permitido, a combinar com a infra.
- Variáveis novas no `.env`, por exemplo `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `APP_BASE_URL`.
- Dependência `nodemailer`, endpoints `POST /auth/esqueci-senha` (resposta genérica) e `POST /auth/redefinir-com-token`, token de uso único com expiração (guardando só o hash) e tela correspondente.
Decisão fica com o usuário.

## Passos manuais necessários
1. `cd app/api; npm run build` (já feito aqui; refazer se houver novas alterações).
2. `cd app/web; ng build` (já feito aqui; o nginx serve `dist/web/browser`).
3. `Restart-Service HubAPI` (feito por você; não executado por mim).
4. Testar: redefinir um usuário de teste, logar com a temporária, trocar a senha e entrar.

## Observações
- Usuários já existentes continuam funcionando (campo `trocarSenha` ausente = falso).
- O rate limit de troca de senha é em memória (zera ao reiniciar o HubAPI). O `/auth/login` não tinha limite específico e não foi alterado (há o rate limit geral da API).
