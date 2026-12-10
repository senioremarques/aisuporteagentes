// Teste do circuit breaker da indexacao (sem IA, sem tocar em data/ real).
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const RAIZ = 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos/Produto Hub Especialistas IA/app/api';
const m = await import(pathToFileURL(join(RAIZ, 'dist/services/indexacao-falhas.js')).href);
const dir = mkdtempSync(join(tmpdir(), 'idxfalhas-'));
let falhou = false;
const ok = (nome, cond) => { console.log(`${cond ? 'OK' : 'FALHOU'} - ${nome}`); if (!cond) falhou = true; };

try {
  const a = join(dir, 'a.json');
  m.registrarFalha('repo-x', 'crash', a);
  ok('1 falha nao suspende', m.deveReenfileirarAuto('repo-x', 2, a) === true && m.listarSuspensos(2, a).length === 0);
  m.registrarFalha('repo-x', 'crash', a);
  ok('2 falhas suspendem', m.deveReenfileirarAuto('repo-x', 2, a) === false);
  const s = m.listarSuspensos(2, a);
  ok('listarSuspensos traz repo/falhas/desde/motivo', s.length === 1 && s[0].repo === 'repo-x' && s[0].falhas === 2 && !!s[0].desde && s[0].motivo === 'crash');
  ok('outro repo nao e afetado', m.deveReenfileirarAuto('repo-y', 2, a) === true);
  ok('max=0 desliga', m.deveReenfileirarAuto('repo-x', 0, a) === true && m.listarSuspensos(0, a).length === 0);
  m.registrarSucesso('repo-x', a);
  ok('sucesso zera', m.deveReenfileirarAuto('repo-x', 2, a) === true && m.listarSuspensos(2, a).length === 0);

  const c = join(dir, 'c.json');
  writeFileSync(c, '{ isto nao e json', 'utf-8');
  let lancou = false;
  try {
    m.deveReenfileirarAuto('r', 2, c); m.listarSuspensos(2, c); m.registrarFalha('r', 'x', c); m.registrarSucesso('r', c);
  } catch { lancou = true; }
  ok('arquivo corrompido nao lanca', !lancou && m.deveReenfileirarAuto('r', 2, c) === true);

  let lancou2 = false;
  try { m.registrarFalha('r', 'x', join(dir, 'a.json', 'impossivel', 'b.json')); } catch { lancou2 = true; }
  ok('falha de I/O nao lanca', !lancou2);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(falhou ? 1 : 0);
