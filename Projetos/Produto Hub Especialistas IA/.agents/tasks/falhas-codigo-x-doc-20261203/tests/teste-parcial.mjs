// Teste das funcoes puras de services/resposta-parcial.ts (usa o dist; rode `npm run build` antes).
// Uso (a partir da pasta do Hub): node .agents/tasks/falhas-codigo-x-doc-20261203/tests/teste-parcial.mjs
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const aqui = dirname(fileURLToPath(import.meta.url));
const hub = join(aqui, '..', '..', '..', '..');
const mod = await import(pathToFileURL(join(hub, 'app', 'api', 'dist', 'services', 'resposta-parcial.js')).href);
const { extrairParcial, resumirPesquisa, AVISO_PARCIAL } = mod;

let falhas = 0;
const caso = (nome, ok, detalhe = '') => {
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${nome}${ok ? '' : ' -> ' + detalhe}`);
  if (!ok) falhas++;
};

const frase = 'O criterio closingDate valida o ultimo dia permitido para programar propostas no mes. ';
const corpo = (n) => frase.repeat(Math.ceil(n / frase.length)).slice(0, n).replace(/\s+\S*$/, '.');

// 1. titulo + 1.500 chars -> devolve o texto a partir do titulo
{
  const r = extrairParcial(`Vou pesquisar agora.\n\n## Resultado\n${corpo(1500)}`, 600);
  caso('titulo + 1500 chars devolve texto', typeof r === 'string' && r.startsWith('## Resultado'), String(r).slice(0, 40));
  caso('descarta a narracao antes do titulo', typeof r === 'string' && !r.includes('Vou pesquisar'));
}
// 2. sem titulo -> null
caso('sem titulo devolve null', extrairParcial(corpo(1500), 600) === null);
// 3. com 300 chars -> null
caso('300 chars devolve null', extrairParcial(`## T\n${corpo(300)}`, 600) === null);
// 4. tabela cortada no meio perde a ultima linha
{
  const t = `## Tabela\n${corpo(700)}\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | quatro e cin`;
  const r = extrairParcial(t, 600);
  caso('tabela cortada perde a ultima linha', typeof r === 'string' && r.endsWith('| 1 | 2 |') && !r.includes('quatro'), String(r).slice(-40));
}
// 5. frase cortada sem pontuacao perde a ultima linha
{
  const t = `## Texto\n${corpo(700)}\n\nA regra seguinte depende de`;
  const r = extrairParcial(t, 600);
  caso('frase cortada perde a ultima linha', typeof r === 'string' && !r.includes('depende de'), String(r).slice(-40));
}
// 6. ultima linha completa (termina em quebra de linha) e mantida
{
  const t = `## Texto\n${corpo(700)}\n\nFim sem ponto\n`;
  const r = extrairParcial(t, 600);
  caso('linha terminada em quebra e mantida', typeof r === 'string' && r.includes('Fim sem ponto'));
}
// 7. entrada invalida
caso('texto vazio devolve null', extrairParcial('', 600) === null);
// 8. minChars respeitado depois de remover a linha incompleta
caso('minChars apos remover linha incompleta', extrairParcial(`## T\n${corpo(620)}\nlinha cortada sem`, 700) === null);

// 9. AVISO_PARCIAL: pt-BR, sem emoji
caso('AVISO_PARCIAL em pt-BR e sem emoji', /Resposta parcial/.test(AVISO_PARCIAL) && !/\p{Extended_Pictographic}/u.test(AVISO_PARCIAL));

// 10. resumirPesquisa nunca expoe caminho local
{
  const resumo = resumirPesquisa([
    { nome: 'search_graph', descricao: 'Consultou o indice de codigo (search_graph) no projeto C-Users-Evan.Marques-Desktop-Workspace-Projetos-Repositorios-Gestao-de-pessoas-HCM-X-snr-hcm-backend por "Wage"', ok: true },
    { nome: 'get_code_snippet', descricao: 'Consultou o indice de codigo (get_code_snippet) no projeto C-Users-Evan.Marques-Desktop-Workspace-Projetos-Repositorios-Gestao-de-pessoas-HCM-X-snr-remuneracao-backend', ok: true },
    { nome: 'web_fetch', descricao: 'Abriu a pagina https://dev.senior.com.br/apis_publicas/?token=segredo#x', ok: true },
    { nome: 'read_file', descricao: 'Leu o arquivo C:\\Users\\Evan.Marques\\Desktop\\Workspace\\Projetos\\Repositorios\\X\\snr-a\\src\\Foo.java', ok: false },
    { nome: 'read_file', descricao: 'Leu o arquivo /Users/evan/Projetos/snr-b/Bar.java', ok: true },
    { nome: 'list_directory', descricao: 'Listou a pasta C:\\Users\\Evan.Marques\\x', ok: true },
  ]);
  caso('resumo lista os repositorios', resumo.includes('snr-hcm-backend') && resumo.includes('snr-remuneracao-backend'), resumo);
  caso('resumo lista pagina sem query', resumo.includes('dev.senior.com.br/apis_publicas') && !resumo.includes('segredo'), resumo);
  caso('resumo lista arquivos pelo nome', resumo.includes('Foo.java') && resumo.includes('Bar.java'), resumo);
  caso('resumo conta chamadas e falhas', resumo.includes('6 chamada') && resumo.includes('1 com falha'), resumo);
  caso('resumo sem C:\\, C:/ nem /Users/', !/C:\\/i.test(resumo) && !/C:\//i.test(resumo) && !/\/Users\//i.test(resumo), resumo);
}
caso('resumo vazio e informativo', typeof resumirPesquisa([]) === 'string' && resumirPesquisa([]).length > 20);

if (falhas) {
  console.log(`\n${falhas} caso(s) com FALHA`);
  process.exit(1);
}
console.log('\nTodos os casos OK');
