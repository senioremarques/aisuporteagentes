/**
 * Campos obrigatorios: mensagem padrao do 400 (mesma frase mostrada pelas telas).
 * Validacao em codigo, antes de gastar IA/credito.
 */
export const PREFIXO_OBRIGATORIOS = 'Não é possível continuar: preencha os campos obrigatórios: ';

export interface CampoObrigatorio {
  chave: string;
  rotulo: string;
}

export function montarErroObrigatorios(faltando: CampoObrigatorio[]): { erro: string; faltando: string[] } {
  return {
    erro: `${PREFIXO_OBRIGATORIOS}${faltando.map((f) => f.rotulo).join(', ')}.`,
    faltando: faltando.map((f) => f.chave),
  };
}
