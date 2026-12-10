/**
 * Upload multipart unico do Hub (curadoria, agentes, chat e Criador de Tarefas).
 *
 * Campos de arquivo:
 *   - ticket / ticketOriginal / ticketCuradoria: 1 arquivo cada (txt, md, pdf, png, jpg, jpeg);
 *   - anexos: ate N arquivos extras (EXTENSOES_ANEXO: txt/md/log/csv/json/har/pdf/docx/xlsx/png/jpg/jpeg);
 *   - imagens: ate N prints (png/jpg/jpeg);
 *   - har: 1 arquivo .har/.json (Criador de Tarefas; mantido por compatibilidade).
 *
 * Todo erro de upload (extensao, tamanho, quantidade) vira 400 JSON em portugues, em vez do
 * erro 500 padrao do Express. Limites configuraveis por env, lidos so aqui dentro (nunca no topo):
 *   ANEXOS_MAX_ARQUIVOS (10), ANEXOS_MAX_IMAGENS (10), ANEXOS_MAX_MB_ARQUIVO (10),
 *   ANEXOS_MAX_MB_HAR (40), ANEXOS_MAX_MB_TOTAL (60).
 *
 * Memoria: multer usa memoryStorage; o tamanho total e conferido depois de receber, entao um
 * envio muito acima do teto ainda ocupa memoria durante a leitura (cada arquivo e limitado ao
 * maior teto individual, 40 MB por padrao).
 */
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { EXTENSOES_ACEITAS, extensaoDe } from './extracao.js';
import { EXTENSOES_ANEXO, EXTENSOES_RECUSADAS_ORIENTADAS } from './anexos.js';

class ErroUpload extends Error {}

const num = (chave: string, padrao: number): number => {
  const v = Number(process.env[chave]);
  return Number.isFinite(v) && v > 0 ? v : padrao;
};

export interface LimitesUpload {
  arquivosAnexos: number;
  imagens: number;
  bytesArquivo: number;
  bytesHar: number;
  bytesTotal: number;
}

export function limitesUpload(): LimitesUpload {
  return {
    arquivosAnexos: num('ANEXOS_MAX_ARQUIVOS', 10),
    imagens: num('ANEXOS_MAX_IMAGENS', 10),
    bytesArquivo: num('ANEXOS_MAX_MB_ARQUIVO', 10) * 1048576,
    bytesHar: num('ANEXOS_MAX_MB_HAR', 40) * 1048576,
    bytesTotal: num('ANEXOS_MAX_MB_TOTAL', 60) * 1048576,
  };
}

/** Campos de arquivo que cada rota aceita (maxCount fixo de 1 para ticket*, har). */
export type CampoArquivo = 'ticket' | 'ticketOriginal' | 'ticketCuradoria' | 'anexos' | 'imagens' | 'har';

const ROTULO_CAMPO: Record<CampoArquivo, string> = {
  ticket: 'ticket',
  ticketOriginal: 'ticket original',
  ticketCuradoria: 'ticket de curadoria',
  anexos: 'anexos',
  imagens: 'imagens',
  har: '.har',
};

function extensaoPermitida(campo: string, ext: string): boolean {
  if (campo === 'har') return ext === 'har' || ext === 'json';
  if (campo === 'anexos') return EXTENSOES_ANEXO.includes(ext);
  return EXTENSOES_ACEITAS.includes(ext as never); // ticket*, imagens: como sempre foi
}

function mensagemExtensao(ext: string): string {
  const orientada = EXTENSOES_RECUSADAS_ORIENTADAS[ext];
  if (orientada) return orientada;
  return `Tipo de arquivo não permitido: ${ext ? '.' + ext : 'sem extensão'}. Aceitos nos anexos: ${EXTENSOES_ANEXO.map((e) => '.' + e).join(', ')}.`;
}

function mensagemMulter(err: multer.MulterError, lim: LimitesUpload): string {
  switch (err.code) {
    case 'LIMIT_FILE_SIZE':
      return `Arquivo grande demais. Limite: ${Math.round(lim.bytesArquivo / 1048576)} MB por arquivo (${Math.round(lim.bytesHar / 1048576)} MB para .har).`;
    case 'LIMIT_FILE_COUNT':
    case 'LIMIT_PART_COUNT':
      return 'Arquivos demais nesta requisição. Reduza a quantidade de anexos.';
    case 'LIMIT_UNEXPECTED_FILE':
      return `Quantidade de arquivos acima do permitido${err.field ? ` em "${ROTULO_CAMPO[err.field as CampoArquivo] ?? err.field}"` : ''}: máximo de ${lim.arquivosAnexos} anexos e ${lim.imagens} imagens.`;
    default:
      return 'Não foi possível receber os arquivos enviados.';
  }
}

/**
 * Middleware multipart. `campos` define quais campos de arquivo a rota aceita.
 * Substitui os antigos upload/uploadAgente/uploadTarefa.
 */
export function criarUpload(campos: CampoArquivo[]): RequestHandler {
  let instancia: RequestHandler | undefined;
  let limites: LimitesUpload | undefined;
  const montar = () => {
    limites = limitesUpload();
    const lim = limites;
    instancia = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: Math.max(lim.bytesArquivo, lim.bytesHar), files: lim.arquivosAnexos + lim.imagens + 4 },
      fileFilter: (_req, file, cb) => {
        const ext = extensaoDe(file.originalname);
        if (extensaoPermitida(file.fieldname, ext)) cb(null, true);
        else cb(new ErroUpload(mensagemExtensao(ext)));
      },
    }).fields(
      campos.map((nome) => ({
        name: nome,
        maxCount: nome === 'anexos' ? lim.arquivosAnexos : nome === 'imagens' ? lim.imagens : 1,
      })),
    );
  };

  return (req: Request, res: Response, next: NextFunction) => {
    if (!instancia || !limites) montar();
    const lim = limites as LimitesUpload;
    (instancia as RequestHandler)(req, res, (err?: unknown) => {
      if (err) {
        const msg =
          err instanceof ErroUpload ? err.message : err instanceof multer.MulterError ? mensagemMulter(err, lim) : 'Não foi possível receber os arquivos enviados.';
        return res.status(400).json({ erro: msg });
      }
      // Tamanho por tipo e total da requisicao.
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      let total = 0;
      for (const lista of Object.values(files ?? {})) {
        for (const f of lista) {
          total += f.size;
          const ext = extensaoDe(f.originalname);
          const teto = f.fieldname === 'har' || ext === 'har' ? lim.bytesHar : lim.bytesArquivo;
          if (f.size > teto) {
            return res.status(400).json({
              erro: `O arquivo "${f.originalname}" passa do limite de ${Math.round(teto / 1048576)} MB.`,
            });
          }
        }
      }
      if (total > lim.bytesTotal) {
        return res.status(400).json({ erro: `Os arquivos somam mais de ${Math.round(lim.bytesTotal / 1048576)} MB. Envie menos arquivos.` });
      }
      return next();
    });
  };
}
