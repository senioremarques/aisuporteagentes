import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { carregarDotEnv } from './env.js';
import { carregarConfig, criarAdaptador } from './config.js';
import { criarRouter } from './routes.js';
import { criarRotasAuth } from './auth.js';
import { criarRotasMonitor } from './monitor.js';
import { criarRotasIndexacao, iniciarAquecedorIndice, iniciarVerificacaoAutomatica } from './indexacao.js';
import { iniciarMapaArquivos } from './services/mapa-arquivos.js';
import { caminhoRg } from './services/pistas-codigo.js';

carregarDotEnv();

const config = carregarConfig();
const adaptador = criarAdaptador();

const app = express();

// Atras do nginx (proxy): confia no 1o proxy para o rate-limit ler o IP real
// (X-Forwarded-For) em vez de ver tudo vindo de 127.0.0.1.
app.set('trust proxy', 1);

// ---- Anti-flood (rate limiting) ----
// Limite GERAL por IP: protege as rotas leves (health, agentes, login) de um
// script que dispare milhares de requisicoes para saturar a VM.
const limiteGeral = rateLimit({
  windowMs: 60_000, // 1 min
  limit: Number(process.env.RATE_LIMIT_GERAL || 120), // req/min por IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: 'Muitas requisições. Aguarde um instante e tente de novo.' },
});
// Limite APERTADO para as rotas que disparam analise (custam credito e CPU).
const limiteAnalise = rateLimit({
  windowMs: 60_000,
  limit: Number(process.env.RATE_LIMIT_ANALISE || 20), // req/min por IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: 'Muitas análises em curto intervalo. Aguarde um instante.' },
});

// CORS configuravel. CORS_ORIGIN no .env define as origens permitidas
// (lista separada por virgula). Se nao definido, libera geral (modo dev).
// Em uso compartilhado, defina p.ex.: CORS_ORIGIN=http://10.1.47.185:4200
const origensEnv = (process.env.CORS_ORIGIN || '').trim();
if (origensEnv) {
  const origens = origensEnv.split(',').map((o) => o.trim());
  app.use(cors({ origin: origens }));
} else {
  app.use(cors()); // dev: libera todas as origens
}

// Limite de tamanho do corpo JSON (anti-abuso de memoria). Uploads de arquivo
// nao passam por aqui (sao multipart, limitados pelo multer em 10 MB/arquivo).
app.use(express.json({ limit: process.env.BODY_LIMIT || '1mb' }));

// Rate limit geral em toda a API.
app.use('/api', limiteGeral);
// Rate limit apertado nas rotas que disparam analise (alem do geral).
app.use('/api/curadoria/analisar', limiteAnalise);
app.use('/api/agente', limiteAnalise);
app.use('/api/conversa', limiteAnalise);
app.use('/api/tarefa', limiteAnalise);

// Monitor de execucoes (somente leitura dos logs). Antes das rotas de negocio,
// e fora do rate-limit de analise, para abrir mesmo com a API ocupada.
app.use('/api', criarRotasMonitor());
// Indexacao do codigo pelo proprio Hub (admin): o indice fica no perfil do servico.
app.use('/api', criarRotasIndexacao());
// Mede a partida do codebase-memory e mantem o indice "quente" (ver indexacao.ts).
// Desligavel por CBM_AQUECEDOR=false no .env.
if ((process.env.CBM_AQUECEDOR || 'true').toLowerCase() !== 'false') {
  void iniciarAquecedorIndice();
}
// Indexacao automatica dentro do servico (NAO e tarefa do Windows): a cada 15 min
// enfileira repos novos sem indice e os atualizados desde o indice.
// Desligavel por CBM_AUTO_INDEX=false no .env.
if ((process.env.CBM_AUTO_INDEX || 'true').toLowerCase() !== 'false') {
  iniciarVerificacaoAutomatica();
}
// Mapa de NOMES de arquivos de todos os repos (pistas de codigo sem ler conteudo; ver
// services/mapa-arquivos.ts). Cache em data/lista-arquivos.txt, atualizado a cada 3 h.
// Desligavel por MAPA_ARQUIVOS=false no .env.
iniciarMapaArquivos(caminhoRg());

app.use('/api', criarRotasAuth());
app.use('/api', criarRouter(adaptador));

// Escuta em 0.0.0.0 para aceitar conexoes da rede (nao so localhost),
// permitindo que outra maquina acesse a API pelo IP desta maquina.
app.listen(config.port, '0.0.0.0', () => {
  // eslint-disable-next-line no-console
  console.log(
    `[Hub API] ouvindo em http://0.0.0.0:${config.port} (acessivel pela rede) | adaptador=${adaptador.nome}`,
  );
});
