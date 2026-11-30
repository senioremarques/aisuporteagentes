import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import type { PerfilResposta } from './filtro-resposta.js';

/**
 * Cadastro de usuarios com LOGIN por senha e APROVACAO manual.
 *
 * Fluxo:
 *   1. Colega se cadastra (nome + email + senha) -> entra como "pendente".
 *   2. O dono aprova (status "aprovado") via endpoint admin (x-admin-secret).
 *   3. O colega faz login (email + senha); se aprovado, recebe um token de
 *      sessao usado nas rotas sensiveis.
 *
 * Seguranca:
 *   - A senha NUNCA e guardada em claro. Guardamos salt + hash scrypt.
 *   - O token de sessao e aleatorio; guardamos so o hash dele.
 * Persistencia: arquivo JSON (sem banco). Adequado ao MVP local.
 */

export type StatusUsuario = 'pendente' | 'aprovado' | 'bloqueado';

/** Sessao ativa: hash do token + quando foi emitida (para expirar em 3h). */
export interface Sessao {
  hash: string;
  criadaEm: string; // ISO
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  senhaSalt: string;
  senhaHash: string;
  /** sessoes ativas (hash do token + emissao). Antes era string[]; migrado em carregar(). */
  sessoes: Sessao[];
  status: StatusUsuario;
  criadoEm: string;
  /** true apos o admin redefinir a senha: o login so libera apos o usuario trocar a senha. */
  trocarSenha?: boolean;
  /**
   * Perfil de resposta dos agentes de consulta: 'completa' (com trechos de codigo; padrao e
   * comportamento antigo) ou 'explicativa' (so texto de alto nivel). Ausente = 'completa',
   * entao nao ha migracao de dados.
   */
  perfilResposta?: PerfilResposta;
}

/**
 * Validade da sessao em horas (expiracao forcada). Apos esse tempo, o token e
 * recusado e o usuario precisa logar de novo. Configuravel via SESSAO_HORAS (default 3).
 */
function sessaoValidadeMs(): number {
  const n = Number((process.env.SESSAO_HORAS || '').trim());
  const horas = Number.isFinite(n) && n > 0 ? n : 3;
  return horas * 60 * 60 * 1000;
}

const ARQ = resolve(process.cwd(), process.env.USUARIOS_FILE || './data/usuarios.json');

// ----- helpers de hash -----

function hashSenha(senha: string, salt: string): string {
  return scryptSync(senha, salt, 64).toString('hex');
}

function hashToken(token: string): string {
  // token ja e aleatorio e longo; um hash simples (sha via scrypt com salt fixo curto) basta
  return scryptSync(token, 'sessao', 32).toString('hex');
}

function comparar(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// ----- persistencia -----

function carregar(): Usuario[] {
  try {
    if (!existsSync(ARQ)) return [];
    const lista = JSON.parse(readFileSync(ARQ, 'utf-8')) as Array<Usuario & { sessaoHashes?: string[] }>;
    // Migracao do formato antigo (sessaoHashes: string[]) para sessoes: Sessao[].
    // Sessoes antigas sem data recebem a data de agora (serao validas por mais 3h).
    for (const u of lista) {
      if (!Array.isArray(u.sessoes)) {
        const antigos = Array.isArray(u.sessaoHashes) ? u.sessaoHashes : [];
        u.sessoes = antigos.map((h) => ({ hash: h, criadaEm: new Date().toISOString() }));
      }
      delete u.sessaoHashes;
    }
    return lista as Usuario[];
  } catch {
    return [];
  }
}

function salvar(lista: Usuario[]): void {
  mkdirSync(dirname(ARQ), { recursive: true });
  writeFileSync(ARQ, JSON.stringify(lista, null, 2), 'utf-8');
}

// ----- API do modulo -----

export type ResultadoCadastro =
  | { ok: true; usuario: Usuario }
  | { ok: false; motivo: 'email_existente' };

/** Cadastra um usuario (status pendente). Nao loga automaticamente. */
export function cadastrar(nome: string, email: string, senha: string): ResultadoCadastro {
  const lista = carregar();
  if (lista.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return { ok: false, motivo: 'email_existente' };
  }
  const salt = randomBytes(16).toString('hex');
  const usuario: Usuario = {
    id: randomUUID().slice(0, 8),
    nome: nome.slice(0, 120),
    email: email.slice(0, 160),
    senhaSalt: salt,
    senhaHash: hashSenha(senha, salt),
    sessoes: [],
    status: 'pendente',
    criadoEm: new Date().toISOString(),
  };
  lista.push(usuario);
  salvar(lista);
  return { ok: true, usuario };
}

export type ResultadoLogin =
  | { ok: true; token: string; usuario: Usuario }
  | { ok: false; motivo: 'credenciais' | 'pendente' | 'bloqueado' | 'trocar_senha' };

/** Faz login: valida senha, exige status aprovado, devolve token de sessao. */
export function login(email: string, senha: string): ResultadoLogin {
  const lista = carregar();
  const u = lista.find((x) => x.email.toLowerCase() === email.toLowerCase());
  if (!u) return { ok: false, motivo: 'credenciais' };
  if (!comparar(u.senhaHash, hashSenha(senha, u.senhaSalt))) {
    return { ok: false, motivo: 'credenciais' };
  }
  if (u.status === 'pendente') return { ok: false, motivo: 'pendente' };
  if (u.status === 'bloqueado') return { ok: false, motivo: 'bloqueado' };
  // Senha redefinida pelo admin: nao emite sessao ate o usuario definir a propria senha.
  if (u.trocarSenha) return { ok: false, motivo: 'trocar_senha' };

  const token = randomBytes(24).toString('hex');
  const agora = new Date().toISOString();
  // Aproveita para remover sessoes expiradas deste usuario (higiene).
  u.sessoes = u.sessoes.filter((s) => !sessaoExpirada(s));
  u.sessoes.push({ hash: hashToken(token), criadaEm: agora });
  salvar(lista);
  return { ok: true, token, usuario: u };
}

/** true se a sessao passou da validade (3h por padrao). */
function sessaoExpirada(s: Sessao): boolean {
  const emitida = Date.parse(s.criadaEm);
  if (Number.isNaN(emitida)) return true; // data invalida = tratar como expirada
  return Date.now() - emitida > sessaoValidadeMs();
}

/**
 * Retorna o usuario dono de um token de sessao VALIDA (nao expirada), ou null.
 * Sessao expirada e tratada como invalida -> o usuario precisa logar de novo (3h).
 */
export function usuarioPorToken(token?: string): Usuario | null {
  if (!token) return null;
  const h = hashToken(token);
  const u = carregar().find((x) => x.sessoes.some((s) => s.hash === h)) ?? null;
  if (!u) return null;
  const sessao = u.sessoes.find((s) => s.hash === h);
  if (!sessao || sessaoExpirada(sessao)) return null; // expirou -> trata como nao autenticado
  return u;
}

/** Encerra a sessao correspondente ao token. */
export function logout(token?: string): void {
  if (!token) return;
  const h = hashToken(token);
  const lista = carregar();
  let mudou = false;
  for (const u of lista) {
    const antes = u.sessoes.length;
    u.sessoes = u.sessoes.filter((s) => s.hash !== h);
    if (u.sessoes.length !== antes) mudou = true;
  }
  if (mudou) salvar(lista);
}

/** Lista os usuarios (sem expor hashes/salt). Para o admin. */
export function listar(): Array<
  Pick<Usuario, 'id' | 'nome' | 'email' | 'status' | 'criadoEm'> & { perfilResposta: PerfilResposta }
> {
  return carregar().map((u) => ({
    id: u.id,
    nome: u.nome,
    email: u.email,
    status: u.status,
    criadoEm: u.criadoEm,
    perfilResposta: u.perfilResposta === 'explicativa' ? 'explicativa' : 'completa',
  }));
}

/** Perfil de resposta do usuario (inexistente, admin ou sem campo = 'completa'). */
export function perfilDoUsuario(id: string | undefined): PerfilResposta {
  if (!id) return 'completa';
  const u = carregar().find((x) => x.id === id);
  return u?.perfilResposta === 'explicativa' ? 'explicativa' : 'completa';
}

/** Altera o perfil de resposta. Devolve o perfil anterior (para auditoria). */
export function definirPerfilResposta(
  id: string,
  perfil: PerfilResposta,
): { ok: true; anterior: PerfilResposta; usuario: Usuario } | { ok: false } {
  const lista = carregar();
  const u = lista.find((x) => x.id === id);
  if (!u) return { ok: false };
  const anterior: PerfilResposta = u.perfilResposta === 'explicativa' ? 'explicativa' : 'completa';
  u.perfilResposta = perfil;
  salvar(lista);
  return { ok: true, anterior, usuario: u };
}

/**
 * Remove o usuario do cadastro. As sessoes vivem dentro do registro, entao todos os tokens
 * dele deixam de valer. Nao toca em logs/casos/consumo (o historico fica).
 */
export function excluirUsuario(id: string): { ok: true; usuario: Usuario } | { ok: false } {
  const lista = carregar();
  const idx = lista.findIndex((x) => x.id === id);
  if (idx < 0) return { ok: false };
  const [usuario] = lista.splice(idx, 1);
  salvar(lista);
  return { ok: true, usuario };
}

/** Auditoria append-only das acoes de admin sobre usuarios. Nunca grava hash, salt nem token. */
export function registrarAuditoriaUsuario(evento: Record<string, string | number | undefined>): void {
  try {
    // caminho lido na hora do uso (nunca no topo do modulo que depende de .env)
    const arq = resolve(process.cwd(), process.env.USUARIOS_AUDITORIA_FILE || './data/usuarios-auditoria.jsonl');
    mkdirSync(dirname(arq), { recursive: true });
    appendFileSync(arq, JSON.stringify({ quando: new Date().toISOString(), ...evento }) + '\n', 'utf-8');
  } catch {
    // auditoria nao pode derrubar a acao; o log do caso user-<id> tambem registra
  }
}

/** Gera senha temporaria aleatoria (sem caracteres ambiguos como 0/O, 1/l/I). */
export function gerarSenhaTemporaria(tamanho = 12): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < tamanho; i++) s += alfabeto[randomInt(alfabeto.length)];
  return s;
}

/**
 * Redefine a senha (uso do admin). Mesmo mecanismo de hash (salt novo + scrypt),
 * derruba as sessoes ativas e marca para troca obrigatoria no proximo login.
 */
export function redefinirSenha(id: string, novaSenha: string): boolean {
  const lista = carregar();
  const u = lista.find((x) => x.id === id);
  if (!u) return false;
  u.senhaSalt = randomBytes(16).toString('hex');
  u.senhaHash = hashSenha(novaSenha, u.senhaSalt);
  u.sessoes = [];
  u.trocarSenha = true;
  salvar(lista);
  return true;
}

export type ResultadoTroca = { ok: true } | { ok: false; motivo: 'credenciais' | 'bloqueado' };

/** Troca de senha pelo proprio usuario (exige a senha atual/temporaria). Limpa a flag de troca. */
export function trocarSenhaPropria(email: string, senhaAtual: string, novaSenha: string): ResultadoTroca {
  const lista = carregar();
  const u = lista.find((x) => x.email.toLowerCase() === email.toLowerCase());
  if (!u || !comparar(u.senhaHash, hashSenha(senhaAtual, u.senhaSalt))) {
    return { ok: false, motivo: 'credenciais' };
  }
  if (u.status === 'bloqueado') return { ok: false, motivo: 'bloqueado' };
  u.senhaSalt = randomBytes(16).toString('hex');
  u.senhaHash = hashSenha(novaSenha, u.senhaSalt);
  u.sessoes = [];
  u.trocarSenha = false;
  salvar(lista);
  return { ok: true };
}

/** Altera o status de um usuario pelo id. */
export function alterarStatus(id: string, status: StatusUsuario): boolean {
  const lista = carregar();
  const u = lista.find((x) => x.id === id);
  if (!u) return false;
  u.status = status;
  // Ao bloquear, derruba as sessoes ativas.
  if (status === 'bloqueado') u.sessoes = [];
  salvar(lista);
  return true;
}
