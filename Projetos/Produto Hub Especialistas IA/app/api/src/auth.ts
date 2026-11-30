import { Router, type Request, type Response, type NextFunction } from 'express';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import {
  cadastrar,
  login,
  logout,
  usuarioPorToken,
  listar,
  alterarStatus,
  redefinirSenha,
  gerarSenhaTemporaria,
  trocarSenhaPropria,
  perfilDoUsuario,
  definirPerfilResposta,
  excluirUsuario,
  registrarAuditoriaUsuario,
} from './services/usuarios.js';
import { perfilValido, type PerfilResposta } from './services/filtro-resposta.js';
import { log } from './services/log.js';
import { calcularVisaoAdmin, salvarContaKiro } from './services/admin-visao.js';

/**
 * Autenticacao por LOGIN (email + senha) com APROVACAO manual.
 *
 * - AUTH_ENABLED=true no .env exige usuario logado e aprovado nas rotas
 *   sensiveis. Se false/ausente, a API fica aberta (dev local).
 * - ADMIN_SECRET protege os endpoints de administracao (listar/aprovar),
 *   enviados no header x-admin-secret.
 *
 * O cliente envia o token de sessao no header:  Authorization: Bearer <token>
 * (o token vem do endpoint /auth/login).
 */

function authAtivo(): boolean {
  return (process.env.AUTH_ENABLED || '').trim().toLowerCase() === 'true';
}

function tokenDaRequisicao(req: Request): string | undefined {
  const h = req.header('authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : undefined;
}

/**
 * Sessoes de admin (em memoria). Quando o admin valida o ADMIN_SECRET, recebe um
 * token de sessao que da acesso FULL (como usuario aprovado) as rotas protegidas.
 * Reiniciar o backend limpa essas sessoes (o admin so refaz o admin-login).
 */
const sessoesAdmin = new Set<string>();

function tokenEhAdmin(token?: string): boolean {
  return !!token && sessoesAdmin.has(token);
}

/**
 * Middleware: exige usuario logado e APROVADO quando AUTH_ENABLED=true.
 * Quando desligado, deixa passar (modo dev).
 */
export function exigirUsuarioAprovado(req: Request, res: Response, next: NextFunction): void {
  if (!authAtivo()) {
    next();
    return;
  }
  const token = tokenDaRequisicao(req);
  // Sessao de admin tem acesso full.
  if (tokenEhAdmin(token)) {
    next();
    return;
  }
  const usuario = usuarioPorToken(token);
  if (!usuario) {
    res.status(401).json({ erro: 'Nao autenticado. Faca login.' });
    return;
  }
  if (usuario.status !== 'aprovado') {
    res.status(403).json({ erro: `Acesso nao liberado (status: ${usuario.status}).` });
    return;
  }
  next();
}

/**
 * Devolve o usuario logado a partir do request (ou null). Util para carimbar
 * quem executou uma acao. Nao bloqueia — so identifica.
 */
export function usuarioDaRequisicao(req: Request): { id: string; email: string; nome: string } | null {
  const token = tokenDaRequisicao(req);
  if (tokenEhAdmin(token)) {
    return { id: 'admin', email: 'admin', nome: 'Administrador' };
  }
  const u = usuarioPorToken(token);
  return u ? { id: u.id, email: u.email, nome: u.nome } : null;
}

/**
 * Perfil de resposta do usuario AUTENTICADO da requisicao. Nunca le body/query/header
 * enviado pelo cliente. Admin (sessao de admin), anonimo (auth desligada) = 'completa'.
 */
export function perfilDaRequisicao(req: Request): PerfilResposta {
  const u = usuarioDaRequisicao(req);
  if (!u || u.id === 'admin') return 'completa';
  return perfilDoUsuario(u.id);
}

/** Normaliza nome para comparacao (sem acento/maiuscula/espacos nas pontas). */
function normalizarNome(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Confere o segredo de admin no header x-admin-secret. */
function ehAdmin(req: Request): boolean {
  const segredo = (process.env.ADMIN_SECRET || '').trim();
  if (!segredo) return false; // sem segredo definido, admin fica indisponivel
  const enviado = req.header('x-admin-secret') || '';
  // Comparacao em tempo constante (hash de tamanho fixo evita vazar o tamanho).
  const a = createHash('sha256').update(enviado).digest();
  const b = createHash('sha256').update(segredo).digest();
  return timingSafeEqual(a, b);
}

/** Rate limit simples em memoria para troca de senha: 10 tentativas / 15 min por IP. */
const tentativasTroca = new Map<string, { n: number; ate: number }>();
function limiteTrocaExcedido(ip: string): boolean {
  const agora = Date.now();
  const t = tentativasTroca.get(ip);
  if (!t || t.ate < agora) {
    tentativasTroca.set(ip, { n: 1, ate: agora + 15 * 60 * 1000 });
    return false;
  }
  t.n += 1;
  return t.n > 10;
}

function senhaValida(s: unknown): s is string {
  return typeof s === 'string' && s.length >= 6;
}

/** Monta as rotas de autenticacao e administracao de usuarios. */
export function criarRotasAuth(): Router {
  const router = Router();

  // Indica ao frontend se a autenticacao esta ativa.
  router.get('/auth/config', (_req, res) => {
    res.json({ authEnabled: authAtivo() });
  });

  // Cadastro: nome + email + senha. Entra como pendente (nao loga).
  router.post('/auth/cadastro', (req, res) => {
    const nome = (req.body?.nome as string)?.trim();
    const email = (req.body?.email as string)?.trim();
    const senha = req.body?.senha;
    if (!nome || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return res.status(400).json({ erro: 'Informe nome e um email valido.' });
    }
    if (!senhaValida(senha)) {
      return res.status(400).json({ erro: 'A senha deve ter ao menos 6 caracteres.' });
    }
    const r = cadastrar(nome, email, senha);
    if (!r.ok) {
      return res.status(409).json({ erro: 'Ja existe cadastro para este email.' });
    }
    log({ caso: `user-${r.usuario.id}`, status: 'cadastro', email: r.usuario.email });
    return res.status(201).json({
      id: r.usuario.id,
      status: r.usuario.status,
      mensagem: 'Cadastro criado. Aguarde a aprovacao do administrador para acessar.',
    });
  });

  // Login: email + senha. Devolve token de sessao se aprovado.
  router.post('/auth/login', (req, res) => {
    const email = (req.body?.email as string)?.trim();
    const senha = req.body?.senha;
    if (!email || !senha) {
      return res.status(400).json({ erro: 'Informe email e senha.' });
    }
    const r = login(email, String(senha));
    if (!r.ok) {
      if (r.motivo === 'pendente') {
        return res.status(403).json({ erro: 'Cadastro ainda nao aprovado. Aguarde a liberacao.' });
      }
      if (r.motivo === 'bloqueado') {
        return res.status(403).json({ erro: 'Usuario bloqueado.' });
      }
      if (r.motivo === 'trocar_senha') {
        return res.status(403).json({
          erro: 'Sua senha foi redefinida pelo administrador. Defina uma nova senha para continuar.',
          trocarSenha: true,
        });
      }
      return res.status(401).json({ erro: 'Email ou senha invalidos.' });
    }
    log({ caso: `user-${r.usuario.id}`, status: 'login' });
    return res.json({
      token: r.token,
      usuario: { id: r.usuario.id, nome: r.usuario.nome, email: r.usuario.email, status: r.usuario.status },
    });
  });

  // Troca de senha pelo proprio usuario (obrigatoria apos redefinicao do admin).
  // Exige email + senha atual (a temporaria) + nova senha.
  router.post('/auth/trocar-senha', (req, res) => {
    if (limiteTrocaExcedido(req.ip || 'desconhecido')) {
      return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos.' });
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const senhaAtual = req.body?.senhaAtual;
    const novaSenha = req.body?.novaSenha;
    if (!email || typeof senhaAtual !== 'string' || !senhaAtual) {
      return res.status(400).json({ erro: 'Informe email e senha atual.' });
    }
    if (!senhaValida(novaSenha)) {
      return res.status(400).json({ erro: 'A nova senha deve ter ao menos 6 caracteres.' });
    }
    if (novaSenha === senhaAtual) {
      return res.status(400).json({ erro: 'A nova senha deve ser diferente da atual.' });
    }
    const r = trocarSenhaPropria(email, senhaAtual, novaSenha);
    if (!r.ok) {
      if (r.motivo === 'bloqueado') return res.status(403).json({ erro: 'Usuario bloqueado.' });
      return res.status(401).json({ erro: 'Email ou senha atual invalidos.' });
    }
    log({ caso: 'auth', status: 'senha_trocada' });
    return res.json({ ok: true });
  });

  // Logout: encerra a sessao do token.
  router.post('/auth/logout', (req, res) => {
    logout(tokenDaRequisicao(req));
    return res.json({ ok: true });
  });

  // Dados do usuario logado (o frontend usa para saber se o token ainda vale).
  router.get('/auth/eu', (req, res) => {
    const token = tokenDaRequisicao(req);
    if (tokenEhAdmin(token)) {
      return res.json({ id: 'admin', nome: 'Administrador', email: 'admin', status: 'aprovado', admin: true });
    }
    const u = usuarioPorToken(token);
    if (!u) return res.status(401).json({ erro: 'Nao autenticado.' });
    return res.json({ id: u.id, nome: u.nome, email: u.email, status: u.status });
  });

  // ----- ADMIN (protegido por ADMIN_SECRET no header x-admin-secret) -----

  // Admin-login: valida o segredo e devolve um token de SESSAO com acesso full.
  // Com esse token o admin navega no app (painel, curadoria) como usuario aprovado.
  router.post('/auth/admin-login', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Segredo de administrador invalido.' });
    const token = randomBytes(24).toString('hex');
    sessoesAdmin.add(token);
    log({ caso: 'admin', status: 'admin_login' });
    return res.json({ token });
  });

  // Encerra a sessao de admin.
  router.post('/auth/admin-logout', (req, res) => {
    const t = tokenDaRequisicao(req);
    if (t) sessoesAdmin.delete(t);
    return res.json({ ok: true });
  });

  router.get('/admin/usuarios', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    return res.json(listar());
  });

  // Visao consolidada do console admin (usuarios + uso + consumo por usuario/agente).
  router.get('/admin/visao', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    try {
      return res.json(calcularVisaoAdmin());
    } catch {
      return res.status(500).json({ erro: 'Erro ao calcular a visao admin.' });
    }
  });

  // Conferencia com a conta Kiro: o admin lanca o total do mes (lido no console/IDE do Kiro,
  // ex.: 941.53 de 2000) e a tela compara com o que o Hub mediu (diferenca = uso fora do Hub).
  router.post('/admin/conta-kiro', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    const b = (req.body || {}) as { mes?: string; consumidoConta?: number | string; limiteConta?: number | string };
    const mes = String(b.mes || '').trim();
    const consumido = Number(String(b.consumidoConta ?? '').replace(',', '.'));
    const limite = b.limiteConta !== undefined && b.limiteConta !== '' ? Number(String(b.limiteConta).replace(',', '.')) : undefined;
    if (!/^\d{4}-\d{2}$/.test(mes)) return res.status(400).json({ erro: 'Mes invalido (use AAAA-MM).' });
    if (!Number.isFinite(consumido) || consumido < 0) return res.status(400).json({ erro: 'Total consumido invalido.' });
    if (limite !== undefined && (!Number.isFinite(limite) || limite <= 0)) return res.status(400).json({ erro: 'Limite invalido.' });
    const salvo = salvarContaKiro({ mes, consumidoConta: consumido, limiteConta: limite });
    log({ caso: 'admin', status: 'conta_kiro_lancada', resumo: `Total da conta Kiro lancado: ${consumido} (mes ${mes}${limite ? `, limite ${limite}` : ''}).` });
    return res.json(salvo);
  });

  router.post('/admin/usuarios/:id/aprovar', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    const ok = alterarStatus(req.params.id, 'aprovado');
    log({ caso: `user-${req.params.id}`, status: 'aprovado' });
    return ok ? res.json({ ok: true }) : res.status(404).json({ erro: 'Usuario nao encontrado.' });
  });

  // Redefine a senha de um usuario. Corpo opcional: { senha?: string }.
  // Sem "senha", gera uma temporaria (devolvida UMA vez na resposta). Em ambos os casos
  // o usuario e obrigado a trocar a senha no proximo login. A senha nunca e logada.
  router.post('/admin/usuarios/:id/redefinir-senha', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    const informada = req.body?.senha;
    if (informada !== undefined && informada !== null && informada !== '' && !senhaValida(informada)) {
      return res.status(400).json({ erro: 'A senha deve ter ao menos 6 caracteres.' });
    }
    const gerada = !informada;
    const senha = gerada ? gerarSenhaTemporaria() : String(informada);
    const ok = redefinirSenha(req.params.id, senha);
    if (!ok) return res.status(404).json({ erro: 'Usuario nao encontrado.' });
    log({ caso: `user-${req.params.id}`, status: 'senha_redefinida_admin' });
    return res.json({ ok: true, trocaObrigatoria: true, ...(gerada ? { senhaTemporaria: senha } : {}) });
  });

  router.post('/admin/usuarios/:id/bloquear', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    const ok = alterarStatus(req.params.id, 'bloqueado');
    return ok ? res.json({ ok: true }) : res.status(404).json({ erro: 'Usuario nao encontrado.' });
  });

  // Perfil de resposta do usuario: { perfil: 'completa' | 'explicativa' }. Vale na proxima analise.
  router.post('/admin/usuarios/:id/perfil-resposta', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    const perfil = req.body?.perfil;
    if (!perfilValido(perfil)) {
      return res.status(400).json({ erro: "Perfil invalido (use 'completa' ou 'explicativa')." });
    }
    const r = definirPerfilResposta(req.params.id, perfil);
    if (!r.ok) return res.status(404).json({ erro: 'Usuario nao encontrado.' });
    registrarAuditoriaUsuario({
      acao: 'perfil_resposta',
      admin: 'console-admin (segredo)',
      ip: req.ip || undefined,
      xForwardedFor: req.header('x-forwarded-for') || undefined,
      usuarioId: r.usuario.id,
      nome: r.usuario.nome,
      email: r.usuario.email,
      perfilAnterior: r.anterior,
      perfilNovo: perfil,
    });
    log({ caso: `user-${r.usuario.id}`, status: 'perfil_resposta_alterado', de: r.anterior, para: perfil });
    return res.json({ ok: true, perfilResposta: perfil });
  });

  // Exclui UM usuario (sem exclusao em massa). Exige o nome digitado. Nao apaga logs/casos/consumo.
  // Obs.: o administrador e o ADMIN_SECRET (nao existe registro de admin no cadastro), entao a regra
  // "ultimo administrador" nao se aplica; so bloqueamos a auto-exclusao (token de usuario do proprio alvo).
  router.post('/admin/usuarios/:id/excluir', (req, res) => {
    if (!ehAdmin(req)) return res.status(401).json({ erro: 'Admin nao autorizado.' });
    const alvo = listar().find((u) => u.id === req.params.id);
    if (!alvo) return res.status(404).json({ erro: 'Usuario nao encontrado.' });
    if (normalizarNome(req.body?.confirmarNome) !== normalizarNome(alvo.nome)) {
      return res.status(400).json({ erro: 'Confirmacao nao confere: digite o nome do usuario.' });
    }
    const logado = usuarioPorToken(tokenDaRequisicao(req));
    if (logado && logado.id === alvo.id) {
      return res.status(409).json({ erro: 'Voce nao pode excluir o proprio usuario.' });
    }
    const r = excluirUsuario(alvo.id);
    if (!r.ok) return res.status(404).json({ erro: 'Usuario nao encontrado.' });
    registrarAuditoriaUsuario({
      acao: 'excluir',
      admin: 'console-admin (segredo)',
      ip: req.ip || undefined,
      xForwardedFor: req.header('x-forwarded-for') || undefined,
      usuarioId: r.usuario.id,
      nome: r.usuario.nome,
      email: r.usuario.email,
      statusAnterior: r.usuario.status,
      perfilAnterior: r.usuario.perfilResposta === 'explicativa' ? 'explicativa' : 'completa',
    });
    log({ caso: `user-${r.usuario.id}`, status: 'usuario_excluido' });
    return res.json({ ok: true });
  });

  return router;
}
