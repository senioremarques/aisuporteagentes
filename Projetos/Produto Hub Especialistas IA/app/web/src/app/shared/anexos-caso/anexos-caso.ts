import { Component, HostListener, OnDestroy, OnInit, input, model, signal } from '@angular/core';

/** Igual ao backend (services/upload.ts): 10 anexos + 10 imagens, 10 MB por arquivo, .har ate 40 MB. */
const MAX_ARQUIVOS = 10;
const MAX_IMAGENS = 10;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_BYTES_HAR = 40 * 1024 * 1024;
const EXT_IMAGEM = ['png', 'jpg', 'jpeg'];
const EXT_ACEITAS = ['txt', 'md', 'csv', 'log', 'json', 'har', 'pdf', 'docx', 'xlsx', ...EXT_IMAGEM];
const TIPOS_COLAR = ['image/png', 'image/jpeg'];

/** Valor do atributo accept do seletor de arquivos (tambem usado pelo clipe do chat). */
export const ACCEPT_ANEXOS = EXT_ACEITAS.map((e) => '.' + e).join(',');

function extensao(nome: string): string {
  const i = nome.lastIndexOf('.');
  return i < 0 ? '' : nome.slice(i + 1).toLowerCase();
}

export function ehImagemAnexo(arquivo: File): boolean {
  return EXT_IMAGEM.includes(extensao(arquivo.name));
}

/**
 * Separa a lista unica do componente nos campos que o backend espera:
 * imagens (campo 'imagens'), outros (campo 'anexos') e, se pedido, o 1o .har (campo 'har').
 * Sem `separarHar`, os .har ficam em `outros` (o backend le .har tambem em 'anexos').
 */
export function separarAnexos(
  arquivos: File[],
  separarHar = false,
): { imagens: File[]; outros: File[]; har: File | null } {
  const imagens = arquivos.filter((f) => ehImagemAnexo(f));
  let resto = arquivos.filter((f) => !ehImagemAnexo(f));
  let har: File | null = null;
  if (separarHar) {
    har = resto.find((f) => extensao(f.name) === 'har') ?? null;
    resto = resto.filter((f) => f !== har);
  }
  return { imagens, outros: resto, har };
}

interface Previa {
  arquivo: File;
  /** So para imagens. */
  url: string | null;
}

/**
 * Anexos do caso: varios arquivos (texto, planilha, Word, PDF, .har, imagens) escolhidos ou
 * prints colados (Ctrl+V). Os prints que ja estao no PDF do ticket nao precisam ser enviados
 * aqui: o backend os extrai na posicao em que aparecem.
 */
@Component({
  selector: 'app-anexos-caso',
  templateUrl: './anexos-caso.html',
  styleUrl: './anexos-caso.scss',
})
export class AnexosCaso implements OnInit, OnDestroy {
  /** Todos os arquivos escolhidos pelo analista (imagens e demais). */
  arquivos = model<File[]>([]);
  /** Mostra a opcao de enviar as imagens para leitura visual do agente (consome creditos). */
  permitirVisual = input(false);
  enviar = model<boolean>(false);
  rotulo = input('Anexos adicionais (opcional)');

  readonly accept = ACCEPT_ANEXOS;
  readonly maxArquivos = MAX_ARQUIVOS;

  aviso = signal<string | null>(null);
  private previas = signal<Previa[]>([]);
  lista = this.previas.asReadonly();
  private colados = 0;

  /** O formulario e recriado ao voltar de um erro: refaz as previas do que ja estava escolhido. */
  ngOnInit(): void {
    this.previas.set(this.arquivos().map((arquivo) => this.criarPrevia(arquivo)));
    this.colados = this.arquivos().filter((f) => f.name.startsWith('print-colado-')).length;
  }

  onSelecionar(e: Event): void {
    const el = e.target as HTMLInputElement;
    this.adicionar(el.files ? Array.from(el.files) : []);
    el.value = '';
  }

  /** Cola de print em qualquer ponto da tela (Ctrl+V). Texto colado segue normal. */
  @HostListener('window:paste', ['$event'])
  onColar(e: ClipboardEvent): void {
    const itens = Array.from(e.clipboardData?.items ?? []).filter((i) => i.kind === 'file' && TIPOS_COLAR.includes(i.type));
    if (!itens.length) return;
    e.preventDefault();
    const novos = itens
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f)
      .map((f) => {
        this.colados++;
        const ext = f.type === 'image/png' ? 'png' : 'jpg';
        return new File([f], `print-colado-${this.colados}.${ext}`, { type: f.type });
      });
    this.adicionar(novos);
  }

  remover(idx: number): void {
    const atual = this.previas();
    const alvo = atual[idx];
    if (alvo?.url) URL.revokeObjectURL(alvo.url);
    const nova = atual.filter((_, i) => i !== idx);
    this.previas.set(nova);
    this.arquivos.set(nova.map((p) => p.arquivo));
    this.aviso.set(null);
  }

  /** Limpa a lista (chamado pela tela em "Nova analise"). */
  limpar(): void {
    this.previas().forEach((p) => p.url && URL.revokeObjectURL(p.url));
    this.previas.set([]);
    this.arquivos.set([]);
    this.aviso.set(null);
  }

  tamanho(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  temImagem(): boolean {
    return this.previas().some((p) => !!p.url);
  }

  ngOnDestroy(): void {
    this.previas().forEach((p) => p.url && URL.revokeObjectURL(p.url));
  }

  private criarPrevia(arquivo: File): Previa {
    return { arquivo, url: ehImagemAnexo(arquivo) ? URL.createObjectURL(arquivo) : null };
  }

  private adicionar(novosArquivos: File[]): void {
    const atual = this.previas();
    let nImagens = atual.filter((p) => p.url).length;
    let nOutros = atual.length - nImagens;
    const recusados: string[] = [];
    const novos: Previa[] = [];
    for (const f of novosArquivos) {
      const ext = extensao(f.name);
      const imagem = EXT_IMAGEM.includes(ext);
      if (ext === 'doc' || ext === 'xls') recusados.push(`${f.name} (salve como .docx/.xlsx)`);
      else if (!EXT_ACEITAS.includes(ext)) recusados.push(`${f.name} (tipo não permitido)`);
      else if (f.size > (ext === 'har' ? MAX_BYTES_HAR : MAX_BYTES)) {
        recusados.push(`${f.name} (maior que ${ext === 'har' ? 40 : 10} MB)`);
      } else if (imagem && nImagens >= MAX_IMAGENS) recusados.push(`${f.name} (limite de ${MAX_IMAGENS} imagens)`);
      else if (!imagem && nOutros >= MAX_ARQUIVOS) recusados.push(`${f.name} (limite de ${MAX_ARQUIVOS} arquivos)`);
      else {
        if (imagem) nImagens++;
        else nOutros++;
        novos.push(this.criarPrevia(f));
      }
    }
    const lista = [...atual, ...novos];
    this.previas.set(lista);
    this.arquivos.set(lista.map((p) => p.arquivo));
    this.aviso.set(recusados.length ? `Não incluídos: ${recusados.join('; ')}.` : null);
  }
}
