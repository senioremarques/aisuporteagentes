// Teste do corte de tempo do adaptador do kiro-cli com um kiro-cli FALSO (sem IA, sem credito).
// Uso (a partir da pasta do Hub, depois de `npm run build` em app/api):
//   node .agents/tasks/falhas-codigo-x-doc-20261203/tests/teste-adaptador.mjs
// O "kiro-cli" falso e o proprio node executando o arquivo `chat` (sem extensao) de uma pasta temporaria.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const aqui = dirname(fileURLToPath(import.meta.url));
const hub = join(aqui, '..', '..', '..', '..');
const pasta = mkdtempSync(join(tmpdir(), 'kiro-falso-'));

// Ambiente do teste ANTES de importar o dist (o log le LOG_DIR ao carregar).
process.env.LOG_DIR = join(pasta, 'logs');
// Teto de teste de 30 s (TETO_TESTE_S): o node falso leva de 1 a 13 s para subir nesta VM (antivirus/carga), entao um teto curto
// cortaria antes de ele escrever e os cenarios de "graca" nao teriam como ser alcancados.
const TETO = Number(process.env.TETO_TESTE_S || 30);
// Tolerancia (s) sobre o teto: spawn e taskkill levam segundos sob carga nesta VM (a de 1,5 s falhou com 31,7 s).
const TOLERANCIA = 4;
process.env.KIRO_TIMEOUT_MS = String(TETO * 1000);
delete process.env.KIRO_TIMEOUT_LOGS_MS;
delete process.env.KIRO_ENCERRAMENTO_GRACIOSO_MS;
delete process.env.KIRO_RUNFINISHED_GRACA_MS;
delete process.env.KIRO_PARCIAL_MIN_CHARS;

const adaptMod = await import(pathToFileURL(join(hub, 'app', 'api', 'dist', 'adapters', 'kiro-cli-adapter.js')).href);
const { KiroCliAdapter, TimeoutKiroError, TIMEOUT_TAG } = adaptMod;
const { AVISO_PARCIAL } = await import(pathToFileURL(join(hub, 'app', 'api', 'dist', 'services', 'resposta-parcial.js')).href);

// --- kiro-cli falso (CommonJS, sem extensao) ---
writeFileSync(
  join(pasta, 'chat'),
  `
const fs = require('fs');
const path = require('path');
const c = process.env.FAKE_CENARIO;
fs.writeFileSync(path.join(__dirname, 'pid-' + process.env.FAKE_ID + '.txt'), String(process.pid));
process.stdin.resume();
const ev = (u) => console.log(JSON.stringify({ type: 'sessionUpdate', data: { sessionId: 'sess_x', update: u } }));
const tool = (id, nome, args) => {
  ev({ sessionUpdate: 'tool_call', toolCallId: id, title: 'Running: ' + nome, rawInput: args, _meta: { kiro: { toolName: nome } } });
  ev({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed', rawInput: args, _meta: { kiro: { toolName: nome } } });
};
const msg = (t) => ev({ sessionUpdate: 'agent_message_chunk', content: { text: t } });
const fim = (t) => console.log(JSON.stringify({ type: 'runFinished', data: { sessionId: 'sess_x', finalText: t } }));
const frase = 'O criterio closingDate valida o ultimo dia permitido para programar propostas no mes. ';
const corpo = (n) => frase.repeat(Math.ceil(n / frase.length)).slice(0, n).replace(/\\s+\\S*$/, '.');
const dormir = () => setInterval(() => {}, 1000);

if (c === 'normal') {
  tool('t1', 'search_graph', { project: 'X-snr-hcm-backend', name: 'Wage' });
  tool('t2', 'read_file', { path: 'C:\\\\Fake\\\\Pasta\\\\Arquivo.java' });
  msg('## Resposta\\n' + corpo(900));
  fim('## Resposta\\n' + corpo(900));
} else if (c === 'parcial') {
  tool('t1', 'search_graph', { project: 'X-snr-hcm-backend', name: 'Wage' });
  msg('Vou escrever a resposta.\\n\\n## Resposta\\n' + corpo(1200) + '\\n\\nUma ultima frase cortada no mei');
  dormir();
} else if (c === 'sem_texto') {
  tool('t1', 'search_graph', { project: 'X-snr-hcm-backend', name: 'Wage' });
  tool('t2', 'web_fetch', { url: 'https://dev.senior.com.br/apis_publicas/?x=1' });
  tool('t3', 'read_file', { path: 'C:\\\\Fake\\\\Pasta\\\\Arquivo.java' });
  dormir();
} else if (c === 'runfinished_sem_close') {
  tool('t1', 'search_graph', { project: 'X-snr-hcm-backend', name: 'Wage' });
  msg('## Resposta\\n' + corpo(900));
  fim('## Resposta\\n' + corpo(900));
  dormir();
} else if (c === 'runfinished_exit2') {
  tool('t1', 'search_graph', { project: 'X-snr-hcm-backend', name: 'Wage' });
  msg('## Resposta\\n' + corpo(900));
  fim('## Resposta\\n' + corpo(900));
  setTimeout(() => process.exit(2), 300);
} else if (c === 'exit1') {
  console.error('boom');
  process.exitCode = 1;
}
`,
);

const opts = { bin: process.execPath, apiKey: 'x', cwd: pasta };
let falhas = 0;
const ok = (nome, cond, detalhe = '') => {
  console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${cond ? '' : ' -> ' + detalhe}`);
  if (!cond) falhas++;
};
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const vivo = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const eventos = (caso) => {
  const arq = join(process.env.LOG_DIR, 'casos', `${caso}.jsonl`);
  return existsSync(arq) ? readFileSync(arq, 'utf-8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const CASOS_KILL = ['tstparcial', 'tstsemtexto', 'tstrunfin', 'tstgraca', 'tstgracalonga', 'tstcriador'];
const pidDe = (caso) => {
  const f = join(pasta, `pid-${caso}.txt`);
  return existsSync(f) ? Number(readFileSync(f, 'utf-8')) : 0;
};

async function rodar(cenario, caso, agenteId = 'codigo-x-documentacao') {
  process.env.FAKE_CENARIO = cenario;
  process.env.FAKE_ID = caso;
  const adaptador = new KiroCliAdapter(opts);
  const t0 = Date.now();
  let resultado;
  let erro;
  try {
    resultado = await adaptador.executarAgente({ caseId: caso, agenteId, agenteKiro: 'x', prompt: 'ping' });
  } catch (e) {
    erro = e;
  }
  return { resultado, erro, seg: (Date.now() - t0) / 1000 };
}

try {
  // 1. normal: resolve sem parcial
  {
    const { resultado, erro, seg } = await rodar('normal', 'tstnormal');
    ok('normal: resolve sem erro', !erro && !!resultado, String(erro));
    ok('normal: sem parcial e sem aviso', resultado && !resultado.parcial && !resultado.texto.includes('Resposta parcial'));
    ok('normal: termina antes do teto (sem esperar o corte)', seg < TETO - 1, `${seg}s`);
    const ev = eventos('tstnormal');
    ok('normal: evento partida registrado uma vez', ev.filter((e) => e.status === 'partida').length === 1);
    ok('normal: sem timeout nem timeout_kill', !ev.some((e) => ['timeout', 'timeout_kill', 'resposta_parcial'].includes(e.status)));
    await dorme(500);
    ok('normal: consumo registrado uma vez', eventos('tstnormal').filter((e) => e.status === 'consumo').length === 1);
  }

  // 2. parcial: resolve em ~3 s com parcial=true
  {
    const { resultado, erro, seg } = await rodar('parcial', 'tstparcial');
    ok('parcial: resolve sem erro', !erro && !!resultado, String(erro));
    ok('parcial: resolve no teto + ate 4 s', seg >= TETO - 0.5 && seg <= TETO + TOLERANCIA, `${seg}s`);
    ok('parcial: parcial=true', resultado?.parcial === true);
    ok('parcial: texto inicia no titulo Markdown', resultado?.texto.startsWith('## Resposta'), resultado?.texto.slice(0, 40));
    ok('parcial: sem a narracao anterior', resultado && !resultado.texto.includes('Vou escrever'));
    ok('parcial: AVISO_PARCIAL no fim', resultado?.texto.endsWith(AVISO_PARCIAL));
    ok('parcial: frase cortada removida', resultado && !resultado.texto.includes('cortada no mei'));
    ok('parcial: sessionId devolvido', resultado?.sessionId === 'sess_x');
    const ev = eventos('tstparcial');
    const rp = ev.find((e) => e.status === 'resposta_parcial');
    ok('parcial: evento resposta_parcial com chars', !!rp && Number(rp.chars) > 600, JSON.stringify(rp));
    ok('parcial: evento timeout com partidaSeg', ev.some((e) => e.status === 'timeout' && e.partidaSeg !== undefined));
    ok('parcial: concluido com parcial=sim', ev.some((e) => e.status === 'concluido' && e.parcial === 'sim'));
  }

  // 3. sem_texto: rejeita com TimeoutKiroError
  {
    const { resultado, erro, seg } = await rodar('sem_texto', 'tstsemtexto');
    ok('sem_texto: rejeita', !resultado && !!erro);
    ok('sem_texto: mensagem inicia por KIRO_TIMEOUT', String(erro?.message).startsWith(TIMEOUT_TAG), String(erro?.message));
    ok('sem_texto: e TimeoutKiroError', erro instanceof TimeoutKiroError);
    ok('sem_texto: sessionId preenchido', erro?.sessionId === 'sess_x', String(erro?.sessionId));
    ok('sem_texto: pesquisa preenchida', typeof erro?.pesquisa === 'string' && erro.pesquisa.includes('snr-hcm-backend'), String(erro?.pesquisa));
    const p = String(erro?.pesquisa || '');
    ok('sem_texto: pesquisa sem caminho local', !/C:\\/i.test(p) && !/C:\//i.test(p) && !/\/Users\//i.test(p), p);
    ok('sem_texto: rejeita no teto + ate 4 s (sem esperar o close)', seg <= TETO + TOLERANCIA, `${seg}s`);
  }

  // 4. runfinished_sem_close (padrao: o teto de 3 s chega antes da graca de 5 s)
  {
    const { resultado, erro, seg } = await rodar('runfinished_sem_close', 'tstrunfin');
    ok('runfinished_sem_close: resolve', !erro && !!resultado, String(erro));
    ok('runfinished_sem_close: ate o teto + 4 s, sem esperar o processo sair', seg <= TETO + TOLERANCIA, `${seg}s`);
    ok('runfinished_sem_close: resposta completa (nao parcial)', resultado && !resultado.parcial && resultado.texto.startsWith('## Resposta'));
    const ev = eventos('tstrunfin');
    // Graca padrao (5 s) < teto de teste (12 s): quem entrega e a graca.
    ok('runfinished_sem_close: entregue pela graca padrao', ev.some((e) => e.status === 'runfinished_sem_close'));
  }
  // 4a. graca longa (60 s): quem entrega e o timer do teto (timeout_ignorado)
  {
    process.env.KIRO_RUNFINISHED_GRACA_MS = '60000';
    const { resultado, erro, seg } = await rodar('runfinished_sem_close', 'tstgracalonga');
    delete process.env.KIRO_RUNFINISHED_GRACA_MS;
    ok('graca longa: resolve com a resposta completa', !erro && !!resultado && !resultado.parcial, String(erro));
    ok('graca longa: no teto + ate 4 s', seg <= TETO + TOLERANCIA, `${seg}s`);
    ok('graca longa: evento timeout_ignorado', eventos('tstgracalonga').some((e) => e.status === 'timeout_ignorado'));
  }
  // 4b. com graca curta (1 s): entrega antes do teto
  {
    process.env.KIRO_RUNFINISHED_GRACA_MS = '1000';
    const { resultado, erro, seg } = await rodar('runfinished_sem_close', 'tstgraca');
    delete process.env.KIRO_RUNFINISHED_GRACA_MS;
    ok('graca 1 s: resolve', !erro && !!resultado, String(erro));
    ok('graca 1 s: entrega antes do teto (partida do processo + 1 s)', seg < TETO - 1, `${seg}s`);
    ok('graca 1 s: evento runfinished_sem_close', eventos('tstgraca').some((e) => e.status === 'runfinished_sem_close'));
  }

  // 5. exit1: comportamento antigo
  {
    const { resultado, erro } = await rodar('exit1', 'tstexit1');
    ok('exit1: rejeita', !resultado && !!erro);
    ok('exit1: mensagem "kiro-cli saiu com codigo 1"', String(erro?.message).includes('kiro-cli saiu com codigo 1'), String(erro?.message));
    ok('exit1: nao e TimeoutKiroError', !(erro instanceof TimeoutKiroError));
  }

  // 5b. runFinished com texto completo e saida com codigo != 0 dentro da graca: entrega a resposta pronta
  {
    const { resultado, erro } = await rodar('runfinished_exit2', 'tstexit2');
    ok('runfinished+exit2: resolve com a resposta pronta', !erro && !!resultado, String(erro));
    ok('runfinished+exit2: resposta completa (nao parcial, sem aviso)', resultado && !resultado.parcial && resultado.texto.startsWith('## Resposta') && !resultado.texto.includes('Resposta parcial'));
    ok('runfinished+exit2: evento runfinished_exit_erro com exit=2', eventos('tstexit2').some((e) => e.status === 'runfinished_exit_erro' && String(e.exit) === '2'));
    ok('runfinished+exit2: sem evento de erro', !eventos('tstexit2').some((e) => e.status === 'erro'));
  }

  // 6. criador-tarefas com texto parcial: nunca devolve parcial
  {
    const { resultado, erro } = await rodar('parcial', 'tstcriador', 'criador-tarefas');
    ok('criador-tarefas+parcial: rejeita', !resultado && !!erro);
    ok('criador-tarefas+parcial: KIRO_TIMEOUT', String(erro?.message).startsWith(TIMEOUT_TAG), String(erro?.message));
    ok('criador-tarefas+parcial: sem evento resposta_parcial', !eventos('tstcriador').some((e) => e.status === 'resposta_parcial'));
  }

  // 7. logs sem caminho local nem texto da resposta
  {
    const geral = readFileSync(join(process.env.LOG_DIR, 'eventos.log'), 'utf-8');
    // So os eventos NOVOS desta entrega (os de ferramenta ja descreviam o arquivo lido antes).
    const novos = geral
      .split(/\r?\n/)
      .filter((l) => /status=(partida|timeout|timeout_kill|timeout_ignorado|resposta_parcial|runfinished_sem_close)\b/.test(l))
      .join('\n');
    ok('eventos novos existem no log', novos.length > 0);
    ok('eventos novos sem C:\\ nem /Users/', !/C:\\/i.test(novos) && !/\/Users\//i.test(novos), novos.slice(0, 200));
    ok('logs sem texto da resposta', !geral.includes('closingDate') && !geral.includes('Vou escrever'));
  }

  // 8. a arvore de processos do kiro-cli falso foi encerrada (aguarda a conferencia de 3 s)
  // (o taskkill chegou a levar mais de 15 s nesta VM: espera ate 45 s, conferindo a cada 1 s)
  for (let i = 0; i < 45 && CASOS_KILL.some((c) => pidDe(c) > 0 && vivo(pidDe(c))); i++) await dorme(1000);
  for (const c of CASOS_KILL) {
    const pid = pidDe(c);
    ok(`processo falso encerrado (${c})`, pid > 0 && !vivo(pid), `pid=${pid}`);
  }
  const ev = eventos('tstsemtexto');
  const kill = ev.filter((e) => e.status === 'timeout_kill');
  ok('timeout_kill registrado com ok/exit', kill.some((e) => e.ok !== undefined && e.exit !== undefined), JSON.stringify(kill));
} finally {
  // limpeza: garante que nenhum processo falso fique vivo
  for (const c of [...CASOS_KILL, 'tstnormal', 'tstexit1', 'tstexit2']) {
    const pid = pidDe(c);
    if (pid && vivo(pid)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {}
    }
  }
  try {
    rmSync(pasta, { recursive: true, force: true });
  } catch {}
}

if (falhas) {
  console.log(`\n${falhas} verificacao(oes) com FALHA`);
  process.exit(1);
}
console.log('\nTodos os cenarios OK');
process.exit(0);
