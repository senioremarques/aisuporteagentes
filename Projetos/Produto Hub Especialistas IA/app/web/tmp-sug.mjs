import { sugerirRepos } from './dist/services/sugestao-repos.js';
import { readFileSync } from 'node:fs';
const l = JSON.parse(readFileSync('C:/Users/Evan.Marques/Desktop/Workspace/Projetos/Repositorios/github-repos-cache.json','utf-8').replace(/^\uFEFF/,''));
for (const n of ['snr-platform-authorization','snr-hcm-sgu-sync','snr-remuneration-backend','zzz-qualquer-coisa']) {
  console.log('==', n);
  for (const s of sugerirRepos(n, l)) console.log('  ', s.nome, '|', s.descricao);
}