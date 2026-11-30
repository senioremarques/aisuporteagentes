# Redefinição de senha de usuários pelo administrador no Hub

O admin passa a redefinir a senha de um usuário pela tela `/admin-usuarios`. O backend gera uma senha temporária (ou aceita uma informada), grava com o mesmo scrypt + salt do cadastro, derruba as sessões do usuário e marca `trocarSenha=true`. O login só emite token depois que o usuário define a própria senha em `/auth/trocar-senha`. Não foi implementado e-mail, porque não há infraestrutura SMTP no projeto. A decisão ficou documentada com o que seria necessário. O diretório não é um repositório git, então a revisão foi feita lendo `services/usuarios.ts` e `auth.ts` diretamente, junto com o `verification.md` do coder.

Watch for: (1) o rate limit da troca de senha é em memória e o Map nunca é limpo (confirmed, baixo impacto); (2) a verificação foi só por compilação, sem teste manual do fluxo (confirmed, registrado pelo coder); (3) `/auth/login` continua sem limite próprio, o que já era assim antes.

**Verdict**: APPROVED

## High-level view

A redefinição reaproveita `hashSenha` (scrypt, salt novo de 16 bytes) e `comparar` (timing-safe), sem criar um segundo mecanismo de senha. O endpoint admin usa o mesmo guard `ehAdmin` dos outros endpoints administrativos, que passou a comparar o segredo em tempo constante via SHA-256 + `timingSafeEqual`.

A troca obrigatória é imposta no servidor. `login()` valida a senha temporária e recusa com `trocar_senha` sem emitir token, e `trocarSenhaPropria` limpa a flag. A senha temporária volta uma única vez na resposta do POST e é mantida só em um signal do componente, sem persistência. O log registra apenas `senha_redefinida_admin` e `senha_trocada`, sem a senha.

Não há mudanças em serviços, tarefas agendadas, ACLs ou `.env`. As alterações ficam em código do projeto, e o `.env.example` não foi tocado.

<details>
<summary>Issues (3)</summary>

1. **Rate limit sem limpeza (confirmed)** — `tentativasTroca` só cresce, uma entrada por IP. O impacto é desprezível no uso interno, mas vale limpar entradas expiradas num próximo ajuste.
2. **Sem teste do fluxo (confirmed)** — o build do api e do web passou (as datas dos `dist` são posteriores à última edição de `auth.ts`). Falta o teste manual: redefinir, logar com a temporária, trocar a senha e entrar. É um passo do usuário e não bloqueia.
3. **Troca de senha para usuário pendente (possible)** — `trocarSenhaPropria` bloqueia só `bloqueado`. Um usuário `pendente` que sabe a senha pode trocá-la, mas continua sem acesso e sem efeito de segurança.

</details>

<details>
<summary>Details</summary>

## Guard de admin e validação de entrada

O endpoint `POST /admin/usuarios/:id/redefinir-senha` checa `ehAdmin` antes de qualquer outra coisa e responde 401 sem o segredo. Se `ADMIN_SECRET` está vazio, o admin fica indisponível. A senha informada passa por `senhaValida` (string com no mínimo 6 caracteres). Valores como número, objeto ou string curta retornam 400. Vazio, nulo ou ausente gera senha temporária. Um id inexistente retorna 404. Em `/auth/trocar-senha`, os tipos de email e senha atual são verificados, a nova senha precisa ter 6 ou mais caracteres e ser diferente da atual.

## Senha temporária

`gerarSenhaTemporaria` usa `randomInt` (CSPRNG) com 12 caracteres sobre um alfabeto de 54 símbolos, sem caracteres ambíguos. A resposta só inclui `senhaTemporaria` quando ela foi gerada. Se o admin digitou a senha, ela não é devolvida. No front, ela vive num signal e é limpa ao fechar o cartão. Não aparece em `localStorage` nem em `console`.

## Troca forçada e rate limit

A troca é imposta pelo servidor, o que é mais robusto que uma flag apenas no front. O rate limit de `/auth/trocar-senha` (10 tentativas por 15 min por IP) é relevante porque o endpoint é público e aceita a senha temporária. O `trust proxy` está em 1 no `server.ts`, então o `req.ip` reflete o cliente atrás do nginx e não há lockout global.

## E-mail

Não há SMTP, `nodemailer` nem variável de e-mail no código. O coder não enviou nada e registrou o que seria preciso para implementar depois. Isso atende a decisão pedida.

## Escopo de SO

A revisão não encontrou criação de tarefas, serviços ou ACLs, nem alterações de `.env`. O restart do HubAPI ficou como passo manual do usuário.

</details>

<details>
<summary>File map</summary>

- `app/api/src/services/usuarios.ts`: flag `trocarSenha`, geração de senha temporária, `redefinirSenha`, `trocarSenhaPropria` e bloqueio em `login()`
- `app/api/src/auth.ts`: endpoint admin de redefinição, `/auth/trocar-senha`, rate limit e guard em tempo constante
- `app/web/src/app/core/hub-api.service.ts`: `redefinirSenhaUsuario`
- `app/web/src/app/core/auth.service.ts`: `trocarSenha`
- `app/web/src/app/pages/admin-usuarios/*`: botão, confirmação e cartão da senha temporária
- `app/web/src/app/pages/login/*`: tela de troca obrigatória e dica de "esqueceu a senha"

</details>
