/** Mesma frase do back (app/api/src/domain/obrigatorios.ts). */
export function textoAlertaObrigatorios(rotulos: string[]): string {
  return `Não é possível continuar: preencha os campos obrigatórios: ${rotulos.join(', ')}.`;
}
