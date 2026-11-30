#!/usr/bin/env node
/**
 * Benchmark dos agentes do Hub: roda os casos de casos.json pela API (como a tela faz),
 * confere os criterios do gabarito e junta creditos/tempo do log de cada caso.
 *
 * Uso (com a API no ar):
 *   node benchmark/rodar.mjs <rotulo> [idDoCaso ...]
 *   ex.: node benchmark/rodar.mjs baseline
 *        node benchmark/rodar.mjs depois cod-integrador-demonstrativo
 *
 * Saida: benchmark/resultados/<rotulo>/ (uma resposta por caso + resumo.md + resultados.json).
 * Le ADMIN_SECRET de app/api/.env (nao imprime o valor).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, openAsBlob } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = dirname(fileURLToPath(import.meta.url));
const API_DIR = join(RAIZ, '..', 'app', 'api');
const BASE = process.env.HUB_API || 'http://localhost:3333/api';
const args = process.argv.slice(2);
// --reavaliar <rotulo>: recalcula as notas das respostas ja salvas com os criterios atuais
// (sem chamar a API nem gastar creditos). Util quando um criterio do gabarito e corrigido.
const reavaliar = args[0] === '--reavaliar';
const [rotulo, ...filtro] = reavaliar ? args.slice(1) : args;
if (!rotulo) {
  console.error('Informe o rotulo da rodada. Ex.: node benchmark/rodar.mjs baseline');
  process.exit(2);
}

const env = readFileSync(join(API_DIR, '.env'), 'utf-8');
const segredo = (env.match(/^ADMIN_SECRET=(.+)$/m) || [])[1]?.trim();
if (!segredo) throw new Error('ADMIN_SECRET ausente em app/api/.env');

const { casos } = JSON.parse(readFileSync(join(RAIZ, 'casos.json'), 'utf-8'));
const selecionados = filtro.length ? casos.filter((c) => filtro.includes(c.id)) : casos;
const saida = join(RAIZ, 'resultados', rotulo);
mkdirSync(saida, { recursive: true });

let token = '';
if (!reavaliar) {
  const login = await fetch(`${BASE}/auth/admin-login`, { method: 'POST', headers: { 'x-admin-secret': segredo } });
  if (!login.ok) throw new Error(`Login admin falhou: HTTP ${login.status}`);
  ({ token } = await login.json());
}
const anteriores = reavaliar && existsSync(join(saida, 'resultados.json'))
  ? JSON.parse(readFileSync(join(saida, 'resultados.json'), 'utf-8'))
  : [];

/** Ultimo evento 'concluido' do caso no log da API (creditos e tempo). */
function consumo(caseId) {
  const arq = join(API_DIR, 'logs', 'casos', `${caseId}.jsonl`);
  if (!caseId || !existsSync(arq)) return {};
  const eventos = readFileSync(arq, 'utf-8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const fim = eventos.filter((e) => e.status === 'concluido').pop() || {};
  const img = eventos.find((e) => e.status === 'imagens_processadas') || {};
  return { creditos: Number(fim.creditos) || null, tempoAgente: fim.tempo, contextoPct: fim.contextoPct, promptChars: fim.promptChars, ocrMs: img.ocrMs };
}

function avaliar(caso, texto) {
  const itens = caso.criterios.map((c) => {
    const achou = new RegExp(c.regex, 'i').test(texto);
    return { ...c, ok: c.negativo ? !achou : achou };
  });
  const ok = itens.filter((i) => i.ok).length;
  return { itens, nota: Math.round((ok / itens.length) * 100) };
}

const resultados = [];
for (const caso of selecionados) {
  process.stdout.write(`> ${caso.id} (${caso.agente}) ... `);
  if (reavaliar) {
    const arq = join(saida, `${caso.id}.md`);
    const antes = anteriores.find((r) => r.id === caso.id);
    if (!existsSync(arq) || !antes) {
      console.log('sem resposta salva');
      continue;
    }
    const texto = readFileSync(arq, 'utf-8').split('\n---\n').slice(1).join('\n---\n');
    const { itens, nota } = avaliar(caso, texto);
    const r = { ...antes, nota, falhas: itens.filter((i) => !i.ok).map((i) => i.descricao) };
    resultados.push(r);
    console.log(`nota=${nota}%${r.falhas.length ? ` faltou: ${r.falhas.join('; ')}` : ''}`);
    continue;
  }
  const form = new FormData();
  let url;
  if (caso.agente === 'criador-tarefas') {
    url = `${BASE}/tarefa/gerar`;
    form.append('tipo', caso.tipo);
    form.append('ticket', await openAsBlob(caso.ticket), basename(caso.ticket));
  } else {
    url = `${BASE}/agente/${caso.agente}/analisar`;
    for (const [k, v] of Object.entries(caso.campos || {})) form.append(k, String(v));
  }
  const ini = Date.now();
  let corpo;
  let status;
  try {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(720_000) });
    status = r.status;
    corpo = await r.json();
  } catch (e) {
    corpo = { erro: e.message };
  }
  const segundos = Math.round((Date.now() - ini) / 1000);
  const texto = corpo?.texto ?? (corpo?.rascunho ? JSON.stringify(corpo.rascunho, null, 2) : JSON.stringify(corpo));
  const caseId = corpo?.caseId;
  const { itens, nota } = avaliar(caso, texto);
  const r = {
    id: caso.id, agente: caso.agente, produto: caso.produto, http: status, segundos, caseId,
    nota, ...consumo(caseId),
    scoreTarefa: corpo?.rascunho?.score, statusTarefa: corpo?.rascunho?.status,
    formatoOk: caso.agente === 'criador-tarefas' ? !!corpo?.rascunho : /^## /.test(texto || ''),
    falhas: itens.filter((i) => !i.ok).map((i) => i.descricao),
  };
  resultados.push(r);
  writeFileSync(join(saida, `${caso.id}.md`), `# ${caso.id} (${caso.agente})\n\nGabarito: ${caso.gabarito}\n\nNota: ${nota}% | ${segundos}s | creditos ${r.creditos}\n\n---\n\n${texto}\n`, 'utf-8');
  console.log(`HTTP ${status} nota=${nota}% creditos=${r.creditos ?? '?'} ${segundos}s${r.falhas.length ? ` faltou: ${r.falhas.join('; ')}` : ''}`);
}

writeFileSync(join(saida, 'resultados.json'), JSON.stringify(resultados, null, 2), 'utf-8');
const soma = (k) => resultados.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const linhas = [
  `# Benchmark ${rotulo} (${new Date().toLocaleString('pt-BR')})`,
  '',
  '| Caso | Agente | Nota | Créditos | Tempo | Formato | Faltou |',
  '|---|---|---|---|---|---|---|',
  ...resultados.map((r) => `| ${r.id} | ${r.agente} | ${r.nota}%${r.scoreTarefa !== undefined ? ` (tarefa ${r.scoreTarefa}, ${r.statusTarefa})` : ''} | ${r.creditos ?? '?'} | ${r.segundos}s | ${r.formatoOk ? 'ok' : 'NAO'} | ${r.falhas.join('; ') || '-'} |`),
  '',
  `Total: nota média ${Math.round(soma('nota') / (resultados.length || 1))}%, ${soma('creditos').toFixed(2)} créditos, ${soma('segundos')}s.`,
];
writeFileSync(join(saida, 'resumo.md'), linhas.join('\n'), 'utf-8');
console.log(`\n${linhas.slice(-1)[0]}\nResultados em ${saida}`);
