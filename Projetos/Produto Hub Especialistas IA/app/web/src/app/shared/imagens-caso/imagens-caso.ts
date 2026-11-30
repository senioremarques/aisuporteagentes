import { Component, HostListener, OnDestroy, OnInit, model, signal } from '@angular/core';

/** Igual ao backend (MAX_IMAGENS_AVULSAS e limite de 10 MB por arquivo). */
const MAX_IMAGENS = 10;
const MAX_BYTES = 10 * 1024 * 1024;
const TIPOS = ['image/png', 'image/jpeg'];

interface Previa {
  arquivo: File;
  url: string;
}

/**
 * Imagens do caso: prints selecionados ou colados (Ctrl+V) e a opcao de envio
 * visual ao agente. Os prints que ja estao no PDF do ticket nao precisam ser
 * enviados aqui: o backend os extrai na posicao em que aparecem.
 */
@Component({
  selector: 'app-imagens-caso',
  templateUrl: './imagens-caso.html',
  styleUrl: './imagens-caso.scss',
})
export class ImagensCaso implements OnInit, OnDestroy {
  /** Imagens avulsas escolhidas pelo analista. */
  imagens = model<File[]>([]);
  /** Enviar as imagens para leitura visual do agente (consome creditos). */
  enviar = model<boolean>(false);

  aviso = signal<string | null>(null);
  private previas = signal<Previa[]>([]);
  lista = this.previas.asReadonly();
  private colados = 0;

  /** O formulario e recriado ao voltar de um erro: refaz as previas do que ja estava escolhido. */
  ngOnInit(): void {
    this.previas.set(this.imagens().map((arquivo) => ({ arquivo, url: URL.createObjectURL(arquivo) })));
    this.colados = this.imagens().filter((f) => f.name.startsWith('print-colado-')).length;
  }

  onSelecionar(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.adicionar(input.files ? Array.from(input.files) : []);
    input.value = '';
  }

  /** Cola de print em qualquer ponto da tela (Ctrl+V). Texto colado segue normal. */
  @HostListener('window:paste', ['$event'])
  onColar(e: ClipboardEvent): void {
    const itens = Array.from(e.clipboardData?.items ?? []).filter((i) => i.kind === 'file' && TIPOS.includes(i.type));
    if (!itens.length) return;
    e.preventDefault();
    const arquivos = itens
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f)
      .map((f) => {
        this.colados++;
        const ext = f.type === 'image/png' ? 'png' : 'jpg';
        return new File([f], `print-colado-${this.colados}.${ext}`, { type: f.type });
      });
    this.adicionar(arquivos);
  }

  remover(idx: number): void {
    const atual = this.previas();
    URL.revokeObjectURL(atual[idx].url);
    const nova = atual.filter((_, i) => i !== idx);
    this.previas.set(nova);
    this.imagens.set(nova.map((p) => p.arquivo));
    this.aviso.set(null);
  }

  /** Limpa a lista (chamado pela tela em "Nova analise"). */
  limpar(): void {
    this.previas().forEach((p) => URL.revokeObjectURL(p.url));
    this.previas.set([]);
    this.imagens.set([]);
    this.aviso.set(null);
  }

  tamanho(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  ngOnDestroy(): void {
    this.previas().forEach((p) => URL.revokeObjectURL(p.url));
  }

  private adicionar(arquivos: File[]): void {
    const atual = this.previas();
    const recusados: string[] = [];
    const novos: Previa[] = [];
    for (const f of arquivos) {
      if (!TIPOS.includes(f.type)) recusados.push(`${f.name} (use PNG ou JPG)`);
      else if (f.size > MAX_BYTES) recusados.push(`${f.name} (maior que 10 MB)`);
      else if (atual.length + novos.length >= MAX_IMAGENS) recusados.push(`${f.name} (limite de ${MAX_IMAGENS} imagens)`);
      else novos.push({ arquivo: f, url: URL.createObjectURL(f) });
    }
    const lista = [...atual, ...novos];
    this.previas.set(lista);
    this.imagens.set(lista.map((p) => p.arquivo));
    this.aviso.set(recusados.length ? `Não incluídas: ${recusados.join('; ')}.` : null);
  }
}
