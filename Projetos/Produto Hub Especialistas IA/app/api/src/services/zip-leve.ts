/**
 * Leitor minimo de ZIP (docx e xlsx sao ZIP), sem dependencia externa. SEM IA.
 *
 * Le o diretorio central e descompacta so as entradas pedidas (stored ou deflate) com
 * node:zlib. Defesas contra zip-bomb: teto de bytes por entrada (checado no tamanho
 * declarado E na descompactacao real, via maxOutputLength), teto de entradas e
 * validacao dos limites do buffer. Nunca grava nada em disco.
 */
import { inflateRawSync } from 'node:zlib';

export interface EntradaZip {
  nome: string;
  metodo: number;
  tamanhoCompactado: number;
  tamanhoDescompactado: number;
  offsetLocal: number;
}

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const MAX_ENTRADAS = 5000;

export class ZipInvalidoError extends Error {}

export class ZipLeve {
  readonly entradas: EntradaZip[];

  constructor(private readonly buf: Buffer) {
    this.entradas = this.lerDiretorio();
  }

  private lerDiretorio(): EntradaZip[] {
    const b = this.buf;
    if (b.length < 22) throw new ZipInvalidoError('arquivo ZIP muito pequeno');
    // EOCD fica nos ultimos 22 bytes + comentario (ate 65535).
    let eocd = -1;
    const minimo = Math.max(0, b.length - 22 - 65535);
    for (let i = b.length - 22; i >= minimo; i--) {
      if (b.readUInt32LE(i) === SIG_EOCD) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ZipInvalidoError('arquivo nao e um ZIP valido (docx/xlsx corrompido?)');
    const total = b.readUInt16LE(eocd + 10);
    const offsetCentral = b.readUInt32LE(eocd + 16);
    if (total > MAX_ENTRADAS) throw new ZipInvalidoError('ZIP com entradas demais');
    if (offsetCentral >= b.length) throw new ZipInvalidoError('diretorio central fora do arquivo');

    const lista: EntradaZip[] = [];
    let p = offsetCentral;
    for (let i = 0; i < total; i++) {
      if (p + 46 > b.length || b.readUInt32LE(p) !== SIG_CENTRAL) throw new ZipInvalidoError('diretorio central invalido');
      const metodo = b.readUInt16LE(p + 10);
      const tamanhoCompactado = b.readUInt32LE(p + 20);
      const tamanhoDescompactado = b.readUInt32LE(p + 24);
      const nomeLen = b.readUInt16LE(p + 28);
      const extraLen = b.readUInt16LE(p + 30);
      const comentLen = b.readUInt16LE(p + 32);
      const offsetLocal = b.readUInt32LE(p + 42);
      if (p + 46 + nomeLen > b.length) throw new ZipInvalidoError('diretorio central truncado');
      const nome = b.toString('utf-8', p + 46, p + 46 + nomeLen);
      lista.push({ nome, metodo, tamanhoCompactado, tamanhoDescompactado, offsetLocal });
      p += 46 + nomeLen + extraLen + comentLen;
    }
    return lista;
  }

  tem(nome: string): boolean {
    return this.entradas.some((e) => e.nome === nome);
  }

  /** Descompacta uma entrada como texto UTF-8. Devolve undefined se nao existir. */
  lerTexto(nome: string, maxBytes: number): string | undefined {
    const e = this.entradas.find((x) => x.nome === nome);
    if (!e) return undefined;
    if (e.tamanhoDescompactado > maxBytes) {
      throw new ZipInvalidoError(`entrada "${nome}" descompactada passa de ${Math.round(maxBytes / 1048576)} MB`);
    }
    const b = this.buf;
    if (e.offsetLocal + 30 > b.length || b.readUInt32LE(e.offsetLocal) !== SIG_LOCAL) {
      throw new ZipInvalidoError(`cabecalho local invalido em "${nome}"`);
    }
    const nomeLen = b.readUInt16LE(e.offsetLocal + 26);
    const extraLen = b.readUInt16LE(e.offsetLocal + 28);
    const ini = e.offsetLocal + 30 + nomeLen + extraLen;
    const fim = ini + e.tamanhoCompactado;
    if (fim > b.length) throw new ZipInvalidoError(`dados truncados em "${nome}"`);
    const dados = b.subarray(ini, fim);
    if (e.metodo === 0) return dados.toString('utf-8');
    if (e.metodo !== 8) throw new ZipInvalidoError(`metodo de compressao ${e.metodo} nao suportado`);
    try {
      // maxOutputLength barra zip-bomb mesmo que o tamanho declarado minta.
      return inflateRawSync(dados, { maxOutputLength: maxBytes }).toString('utf-8');
    } catch (err) {
      const m = err instanceof Error ? err.message : '';
      if (/larger than|maxOutputLength|ERR_BUFFER_TOO_LARGE/i.test(m)) {
        throw new ZipInvalidoError(`entrada "${nome}" descompactada passa de ${Math.round(maxBytes / 1048576)} MB`);
      }
      throw new ZipInvalidoError(`falha ao descompactar "${nome}"`);
    }
  }
}
