/**
 * Pistas do codigo: busca textual automatica (ripgrep) feita pelo Hub ANTES de chamar o agente.
 *
 * Por que existe: o indice do MCP nao cobre tudo (arquivos grandes e classes faltando) e a
 * busca textual do MCP nao enxerga pastas com acento. O agente gastava chamadas (creditos)
 * procurando e, as vezes, desistia. Aqui, sem custo de IA, o Hub:
 *   1. extrai "ancoras" literais do caso: textos entre aspas, mensagens de erro, classes do
 *      stack trace, codigos de tabela (R046ICO) e identificadores (percentageofachievement);
 *   2. procura essas ancoras nas pastas dos produtos citados (e nas do escopo do produto);
 *   3. quando o achado e um texto de TELA (arquivo de traducao), pega a chave e procura onde
 *      ela e usada (rota tela -> codigo);
 *   4. devolve uma secao curta com caminho:linha para o agente abrir e confirmar.
 * Generico: nada aqui e especifico de produto. Seguro: argumentos em array (sem shell).
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { mapaPronto, reposPorTermo, type OcorrenciaRepo } from './mapa-arquivos.js';
import { arvoreEstrutura, descobrirRepos, repoDoCaminho } from './estrutura-repos.js';

const num = (nome: string, padrao: number) => {
  const n = Number((process.env[nome] || '').trim());
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : padrao;
};

/** ripgrep: RG_BIN no .env ou o que vem junto com o Kiro/VS Code. */
export function caminhoRg(): string | undefined {
  const candidatos = [
    process.env.RG_BIN,
    join(process.env.LOCALAPPDATA || '', 'Programs/Kiro/resources/app/node_modules.asar.unpacked/@vscode/ripgrep-universal/bin/win32-x64/rg.exe'),
    join(process.env.LOCALAPPDATA || '', 'Programs/Kiro/resources/app/node_modules.asar.unpacked/@vscode/ripgrep/bin/rg.exe'),
    join(process.env.LOCALAPPDATA || '', 'Programs/Microsoft VS Code/resources/app/node_modules.asar.unpacked/@vscode/ripgrep/bin/rg.exe'),
  ];
  return candidatos.find((c) => !!c && existsSync(c));
}

/** Raiz dos fontes: KIRO_CWD/Repositorios (sobrescrevivel via FONTES_DIR). A estrutura de pastas
 *  (produto/modulo/submodulo/repo snr-*) e descoberta dinamicamente em services/estrutura-repos.ts. */
function raizFontes(): string {
  const cwd = process.env.KIRO_CWD || process.cwd();
  return resolve(process.env.FONTES_DIR || join(cwd, 'Repositorios'));
}

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

// ---------------------------------------------------------------------------
// 1. Ancoras
// ---------------------------------------------------------------------------
const PALAVRAS_GENERICAS = new Set([
  'exception', 'illegalargumentexception', 'nullpointerexception', 'runtimeexception', 'optional',
  'arraylist', 'string', 'integer', 'boolean', 'thread', 'executors', 'futuretask', 'jdbctemplate',
  'senior', 'seniorx', 'plataforma', 'documentacao', 'avaliacao', 'colaborador', 'colaboradores',
]);

/** Quebra uma frase longa em trechos sem partes variaveis (chaves, numeros, %s). */
function trechosDeFrase(frase: string): string[] {
  const saida: string[] = [];
  for (const seg of frase.split(/[{}()[\]:;,."'“”%]|\b\d[\d;.,/-]*\b/)) {
    const s = seg.replace(/\s+/g, ' ').trim();
    if (s.length < 18) continue;
    const palavras = s.split(' ');
    if (palavras.length <= 7) saida.push(s);
    else {
      // Partes da mensagem costumam ser parametros (%s): usa inicio e fim do trecho.
      saida.push(palavras.slice(0, 6).join(' '), palavras.slice(-6).join(' '));
    }
  }
  return saida;
}

export function extrairAncoras(texto: string, max = 10): string[] {
  const t = texto.slice(0, 20_000);
  const ancoras: string[] = [];
  const add = (a: string) => {
    const s = a.trim();
    if (s.length < 6 || s.length > 160) return;
    if (PALAVRAS_GENERICAS.has(normalizar(s))) return;
    if (!ancoras.some((x) => normalizar(x) === normalizar(s))) ancoras.push(s);
  };

  // Textos entre aspas (labels de tela, mensagens copiadas).
  for (const m of t.matchAll(/["'“‘]([^"'“”‘’\n]{8,200})["'”’]/g)) trechosDeFrase(m[1]).forEach(add);
  // Mensagens de erro: o que vem depois de "Exception:" / "Erro:".
  for (const m of t.matchAll(/(?:Exception|Error|Erro|Falha)\s*:\s*([^\n]{12,240})/gi)) trechosDeFrase(m[1]).forEach(add);
  // Classes do stack trace: com.senior.x.ClassName.metodo(Arquivo.java:123)
  for (const m of t.matchAll(/\b(?:[a-z]\w*\.){2,}([A-Z]\w{5,})\.\w+\(\w+\.(?:java|kt|ts|js):\d+\)/g)) add(m[1]);
  // Codigos de tabela/rotina do legado (R046ICO, FPEN006) e identificadores tecnicos.
  for (const m of t.matchAll(/\b([A-Z]\d{3}[A-Z]{2,4}|[A-Z]{3,5}\d{3})\b/g)) add(m[1]);
  for (const m of t.matchAll(/\b([a-z]+[A-Z]\w{5,}|[A-Z][a-z]+[A-Z]\w{5,}|[a-z]{14,})\b/g)) add(m[1]);
  // snake_case de banco/API (internship_estimated_termination): procura tambem o camelCase,
  // que e como o campo aparece no Java/TS (internshipEstimatedTermination).
  for (const m of t.matchAll(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+){1,})\b/g)) {
    if (m[1].length < 12) continue;
    add(m[1]);
    add(m[1].replace(/_([a-z0-9])/g, (_x, c: string) => c.toUpperCase()));
  }

  return ancoras.slice(0, max);
}

// ---------------------------------------------------------------------------
// 2. Escopo: pastas dos produtos citados
// ---------------------------------------------------------------------------
interface Grupo {
  nome: string;
  caminho: string;
}

/**
 * Escopos possiveis: cada repo (nome da pasta) e cada pasta de estrutura (produto/modulo/submodulo) com
 * ate 80 repos ("Folha X", "Marcacao do Ponto", "Integrador HCM"). Pasta gigante (ex.: o produto com
 * 400 repos soltos) nao serve de escopo: voltaria a varrer tudo. Vem da descoberta dinamica.
 */
function gruposDisponiveis(raiz: string): Grupo[] {
  const grupos: Grupo[] = [];
  try {
    const est = arvoreEstrutura();
    for (const p of est.pastas) {
      if (p.reposTotal > 0 && p.reposTotal <= 80) grupos.push({ nome: p.nome, caminho: join(raiz, ...p.rel.split('/')) });
    }
    for (const r of descobrirRepos()) grupos.push({ nome: r.repo, caminho: r.caminho });
  } catch {
    // raiz inexistente: sem pistas
  }
  return grupos;
}

/** Pastas extras declaradas no escopo-produtos.md ("Pastas de busca textual: A; B"). */
function pastasDoEscopo(textoCaso: string): string[] {
  const arq = join(process.env.KIRO_CWD || process.cwd(), 'Produto Hub Especialistas IA/Agentes/escopo-produtos.md');
  if (!existsSync(arq)) return [];
  const caso = normalizar(textoCaso);
  const extras: string[] = [];
  for (const secao of readFileSync(arq, 'utf-8').split(/^## /m).slice(1)) {
    const sinonimos = secao.match(/Sinonimos[^:]*:([\s\S]*?)\n\s*\n/i)?.[1] ?? secao.split('\n')[0];
    const termos = sinonimos.split(/[,.\n]/).map((s) => normalizar(s).trim()).filter((s) => s.length >= 5);
    if (!termos.some((s) => caso.includes(s))) continue;
    const linha = secao.match(/Pastas de busca textual:\s*(.+)/i)?.[1];
    if (linha) extras.push(...linha.split(';').map((s) => s.trim()).filter(Boolean));
  }
  return extras;
}

function escolherEscopo(raiz: string, textoCaso: string): string[] {
  const grupos = gruposDisponiveis(raiz);
  const caso = normalizar(textoCaso);
  const nomes = new Set<string>();
  for (const g of grupos) {
    const n = normalizar(g.nome);
    // Nome completo citado ("integrador hcm", "painel de gestao", "gestao de desempenho").
    if (n.length >= 6 && caso.includes(n)) nomes.add(g.nome);
  }
  for (const extra of pastasDoEscopo(textoCaso)) {
    const g = grupos.find((x) => normalizar(x.nome) === normalizar(extra));
    if (g) nomes.add(g.nome);
  }
  return grupos.filter((g) => nomes.has(g.nome)).map((g) => g.caminho);
}

// ---------------------------------------------------------------------------
// 3. Busca (ripgrep)
// ---------------------------------------------------------------------------
const EXCLUSOES = [
  '!**/node_modules/**', '!**/dist/**', '!**/target/**', '!**/.angular/**', '!**/coverage/**', '!**/.git/**',
  '!**/test/**', '!**/tests/**', '!**/__tests__/**', '!**/*.spec.ts', '!**/*Test.java', '!**/*.min.js',
  '!**/package-lock.json', '!**/CHANGELOG*', '!**/*.map',
  // Traducoes especificas de tenant repetem as padrao: so geram ruido.
  '!**/pt-BR-*.js', '!**/pt-BR-*.json',
];
const TIPOS = ['java', 'ts', 'js', 'sql', 'json', 'xml', 'html', 'py', 'cs', 'go', 'kotlin', 'yaml'];

interface Achado {
  arquivo: string;
  linha: number;
  texto: string;
}

/** Literal -> regex que ignora acento e espacos repetidos ("media" casa "média"). */
function paraRegex(literal: string): string {
  const classes: Record<string, string> = {
    a: '[aáàâãä]', e: '[eéèêë]', i: '[iíìîï]', o: '[oóòôõö]', u: '[uúùûü]', c: '[cç]', n: '[nñ]',
  };
  return normalizar(literal)
    .replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    .replace(/[aeioucn]/g, (ch) => classes[ch])
    .replace(/ /g, '\\s+');
}

function rg(bin: string, padroes: string[], pastas: string[], prazoMs: number, literal = false): Promise<Achado[]> {
  return new Promise((ok) => {
    if (!padroes.length || !pastas.length) return ok([]);
    // literal: identificadores tecnicos (sem acento) -> -F, MUITO mais rapido que a regex
    // com classes de acento (na raiz inteira: 10 s cortado -> ~1-2 s).
    const args = [
      ...(literal ? ['-F'] : []),
      '-i', '-n', '--no-heading', '--with-filename', '--color', 'never',
      '--max-columns', '240', '--max-count', '4', '--max-filesize', '3M',
      ...TIPOS.flatMap((t) => ['-t', t]),
      '--type-add', 'senior:*.{sdl,pdl,edl,rdbmf,dfm,afm,properties,lsp}', '-t', 'senior',
      ...EXCLUSOES.flatMap((g) => ['-g', g]),
      ...padroes.flatMap((p) => ['-e', literal ? p : paraRegex(p)]),
      '--', ...pastas,
    ];
    const filho = spawn(bin, args, { windowsHide: true });
    let saida = '';
    const timer = setTimeout(() => filho.kill(), prazoMs);
    filho.stdout.on('data', (d) => {
      saida += d.toString('utf-8');
      if (saida.length > 2_000_000) filho.kill();
    });
    filho.on('error', () => ok([]));
    filho.on('close', () => {
      clearTimeout(timer);
      const achados: Achado[] = [];
      for (const l of saida.split(/\r?\n/)) {
        const m = l.match(/^(.*?):(\d+):(.*)$/);
        if (m) achados.push({ arquivo: m[1], linha: Number(m[2]), texto: m[3].trim() });
      }
      ok(achados);
    });
  });
}

const ehTraducao = (arq: string) =>
  /[\\/](i18n|translate|translations?|languages|locales?|messages)[\\/]|pt[-_]br|messages_pt/i.test(arq);

/** Chave de traducao da linha: "hcm.hcm.chave": "Texto" | chave=Texto. */
function chaveDaLinha(linha: string): string | undefined {
  const m = linha.match(/^["']?([\w.-]{4,})["']?\s*[:=]/);
  if (!m) return undefined;
  const ultima = m[1].split('.').pop() || m[1];
  return ultima.length >= 6 ? ultima : undefined;
}

export interface ResultadoPistas {
  secao: string;
  ancoras: number;
  achados: number;
  pastas: number;
  ms: number;
  escopoTodo: boolean;
}

/**
 * Monta a secao de pistas para o prompt. textoCaso = pergunta + produto/modulo +
 * observacoes + pontos + trecho do ticket.
 */
export async function buscarPistas(textoCaso: string): Promise<ResultadoPistas> {
  const inicio = Date.now();
  const vazio = (escopoTodo = false, pastas = 0, ancoras = 0): ResultadoPistas => ({
    secao: '', ancoras, achados: 0, pastas, ms: Date.now() - inicio, escopoTodo,
  });
  if ((process.env.PISTAS_HABILITADAS || 'true').trim().toLowerCase() === 'false') return vazio();
  const bin = caminhoRg();
  const raiz = raizFontes();
  if (!bin || !existsSync(raiz)) return vazio();

  let ancoras = extrairAncoras(textoCaso, 14);
  if (!ancoras.length) return vazio();

  let pastas = escolherEscopo(raiz, textoCaso);
  const escopoTodo = pastas.length === 0;
  // Sem produto identificado: busca SO identificadores tecnicos (sem espaco: campos, classes,
  // tabelas) em TODOS os repos. Com o .ignore (node_modules/target/.git fora) leva ~1 s;
  // frases livres ficariam caras e ruidosas na raiz inteira (caso d11dc039: o campo existia
  // em snr-hcm-replication-* e o agente nao achou por procurar no repo vizinho).
  // Ler o CONTEUDO de todos os repos passa de 120 s nesta VM (antivirus). Por isso, sem
  // produto identificado, os repos sao escolhidos pelo MAPA DE ARQUIVOS (nomes de pastas/
  // classes, instantaneo) e so os 4 melhores tem o conteudo lido.
  const linhasMapa: string[] = [];
  if (escopoTodo) {
    ancoras = ancoras.filter((a) => /^[A-Za-z][A-Za-z0-9_]{5,}$/.test(a));
    if (!ancoras.length || !mapaPronto()) return vazio(true, 0, ancoras.length);
    // Cada identificador indica seus melhores repos; a escolha final e em RODIZIO entre
    // identificadores (um assunto repetido nao toma todas as vagas). snake e camel do mesmo
    // campo contam uma vez so. Frontend vale metade (o arquivo:linha util costuma estar no back).
    const rankings: string[][] = [];
    const vistosNorm = new Set<string>();
    for (const a of ancoras) {
      const norm = a.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (vistosNorm.has(norm)) continue;
      vistosNorm.add(norm);
      const pontos = new Map<string, number>();
      // internship_estimated_termination / InternshipInformationHistory -> palavras.
      const pal = a.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[_\s-]+/).filter(Boolean);
      // Fragmentos: termo inteiro (peso 3), pares de palavras (2) e a 1a palavra, que costuma
      // ser o ASSUNTO ("internship"_estimated_termination; 2, aceita ate 25 repos). Palavras
      // soltas do meio/fim ("termination", "history") sao ingles generico e puxavam ruido.
      const frags: { f: string; peso: number; max: number }[] = [{ f: a, peso: 3, max: 12 }];
      for (let i = 0; i + 1 < pal.length; i++) frags.push({ f: pal[i] + pal[i + 1], peso: 2, max: 12 });
      if (pal.length >= 2 && pal[0].length >= 8) frags.push({ f: pal[0], peso: 2, max: 25 });
      let melhor: OcorrenciaRepo[] = [];
      for (const { f, peso, max } of frags) {
        const occ = reposPorTermo(f);
        if (!occ.length || occ.length > max) continue; // generico (em muitos repos): ignora
        for (const o of occ) {
          const fator = /-frontend$/.test(o.repo) ? 0.5 : 1;
          pontos.set(o.repo, (pontos.get(o.repo) ?? 0) + peso * fator * Math.min(o.qtd, 10));
        }
        if (!melhor.length) melhor = occ;
      }
      const ord = [...pontos.entries()].sort((x, y) => y[1] - x[1]).map(([r]) => r);
      if (ord.length) rankings.push(ord.slice(0, 2));
      if (melhor.length) {
        linhasMapa.push(
          `- "${a}" no NOME de pastas/arquivos: ` +
            melhor.slice(0, 4).map((o) => `${o.repo} (${o.qtd} arq., ex.: ${o.exemplo.slice(o.repo.length + 1).slice(-110)})`).join('; '),
        );
      }
    }
    const escolhidos: string[] = [];
    for (let nivel = 0; nivel < 2 && escolhidos.length < 5; nivel++) {
      for (const r of rankings) {
        const repo = r[nivel];
        if (repo && !escolhidos.includes(repo) && escolhidos.length < 5) escolhidos.push(repo);
      }
    }
    pastas = escolhidos.map((r) => join(raiz, r)).filter((p) => existsSync(p));
    if (!pastas.length) return vazio(true, 0, ancoras.length);
  }
  const prazo = escopoTodo ? num('PISTAS_TEMPO_RAIZ_MS', 8_000) : num('PISTAS_TEMPO_MAX_MS', 25_000);

  const achados = await rg(bin, ancoras, pastas, prazo, escopoTodo);

  // Rota tela -> codigo: texto achado em arquivo de traducao vira busca pela chave.
  // A chave costuma virar camelCase no backend (real_result_x -> realResultX).
  const camel = (k: string) => k.replace(/[_-]+([a-z0-9])/gi, (_m, c: string) => c.toUpperCase());
  const chaves = [
    ...new Set(
      achados
        .filter((a) => ehTraducao(a.arquivo))
        .map((a) => chaveDaLinha(a.texto))
        .filter((c): c is string => !!c)
        .slice(0, 3)
        .flatMap((c) => (camel(c) !== c ? [c, camel(c)] : [c])),
    ),
  ].slice(0, 6);
  const restante = prazo - (Date.now() - inicio);
  const usosChave = chaves.length && restante > 2000
    ? (await rg(bin, chaves, pastas, restante)).filter((a) => !ehTraducao(a.arquivo))
    : [];

  // Organiza: ate 3 achados por ancora/chave, sem repetir arquivo, codigo principal primeiro.
  const peso = (a: Achado) => (/[\\/]src[\\/]main[\\/]/.test(a.arquivo) ? 0 : 1);
  const linhas: string[] = [];
  let total = 0;
  const vistos = new Set<string>();
  const listar = (rotulo: string, termo: string, lista: Achado[]) => {
    const t = normalizar(termo);
    const doTermo = lista
      .filter((a) => normalizar(a.texto).includes(t) && !vistos.has(`${a.arquivo}:${a.linha}`))
      .sort((x, y) => peso(x) - peso(y));
    // Um exemplo por REPO (nao por arquivo): o agente ve em quais repos o termo aparece.
    const repoDe = (arq: string) =>
      repoDoCaminho(arq)?.rel ?? relative(raiz, arq).split(sep).slice(0, -1).join('/');
    const porRepo = new Map<string, Achado>();
    for (const a of doTermo) if (!porRepo.has(repoDe(a.arquivo))) porRepo.set(repoDe(a.arquivo), a);
    if (!porRepo.size) return;
    // Termo em muitos repos (ex.: "getEmployee") e generico: so avisa, sem exemplos.
    if (porRepo.size > 5) {
      linhas.push(`- ${rotulo} "${termo}": GENERICO (aparece em ${porRepo.size}+ repos); nao use como pista.`);
      return;
    }
    const escolhidos = [...porRepo.values()];
    linhas.push(`- ${rotulo} "${termo}" aparece em: ${[...porRepo.keys()].join('; ')}`);
    for (const a of escolhidos) {
      vistos.add(`${a.arquivo}:${a.linha}`);
      total++;
      const rel = relative(resolve(raiz, '..'), a.arquivo).split(sep).join('/');
      // Arquivos enormes encarecem a analise se lidos em blocos: avisa o agente.
      let tam = 0;
      try {
        tam = statSync(a.arquivo).size;
      } catch {
        // ignora
      }
      const marca = tam > 100_000 ? ` [GRANDE ${Math.round(tam / 1024)} KB]` : '';
      linhas.push(`  ${rel}:${a.linha}${marca}  ${a.texto.slice(0, 160)}`);
    }
  };
  for (const a of ancoras) listar('Texto', a, achados);
  for (const c of chaves) listar('Uso da chave de tela', c, usosChave);
  if (!total && !linhasMapa.length) return { ...vazio(escopoTodo, pastas.length, ancoras.length) };

  const secao = [
    '',
    '### PISTAS DO CODIGO (busca textual automatica feita pelo Hub antes da analise)',
    `Ancoras procuradas: ${ancoras.map((a) => `"${a}"`).join(', ')}.`,
    `Escopo do conteudo lido: ${pastas.map((p) => relative(raiz, p).split(sep).join('/')).join('; ')}.`,
    'Caminhos relativos a raiz do workspace (abra com fs_read). Sao PONTOS DE PARTIDA REAIS (busca',
    'nos fontes): abra o arquivo e confirme antes de afirmar. Use-as ANTES do indice e va aos repos',
    'citados aqui mesmo que nao estejam nos REPOSITORIOS-ALVO. A ausencia de pista nao prova ausencia.',
    ...(linhasMapa.length ? ['Onde os identificadores aparecem nos NOMES de pastas/arquivos (todos os ${descobrirRepos().length} repos):', ...linhasMapa] : []),
    ...(linhas.length ? ['Onde aparecem no CONTEUDO (arquivo:linha):', ...linhas] : []),
  ].join('\n');
  return { secao, ancoras: ancoras.length, achados: total, pastas: pastas.length, ms: Date.now() - inicio, escopoTodo };
}
