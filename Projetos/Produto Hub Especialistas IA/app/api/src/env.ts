import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Carregador minimo de .env sem dependencia externa.
 * Le pares CHAVE=VALOR (ignora comentarios e linhas vazias) e injeta em
 * process.env, sem sobrescrever variaveis ja definidas no sistema.
 */
export function carregarDotEnv(caminho = resolve(process.cwd(), '.env')): void {
  let conteudo: string;
  try {
    conteudo = readFileSync(caminho, 'utf-8');
  } catch {
    return; // .env e opcional
  }

  for (const linha of conteudo.split(/\r?\n/)) {
    const texto = linha.trim();
    if (!texto || texto.startsWith('#')) continue;
    const igual = texto.indexOf('=');
    if (igual < 0) continue;
    const chave = texto.slice(0, igual).trim();
    let valor = texto.slice(igual + 1).trim();
    // remove aspas envolventes, se houver
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    if (!(chave in process.env)) {
      process.env[chave] = valor;
    }
  }
}
