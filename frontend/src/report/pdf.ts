// A very small PDF writer: A4 pages with text, lines and boxes, two fonts with Cyrillic inside.
// The text stays text (with a ToUnicode map), so it can be searched, copied and read by an AI.
export type Glyphs = Record<string, [glyph: number, width: number]>; // width in 1/1000 of the size
export interface FontData { file: Uint8Array; glyphs: Glyphs }

export const PAGE = { width: 595, height: 842, margin: 36 };
type Rgb = [number, number, number];
const hex = (n: number) => n.toString(16).padStart(4, '0').toUpperCase();
const num = (n: number) => String(Math.round(n * 100) / 100);

export class Pdf {
  private pages: string[][] = [];
  private fonts: FontData[];
  constructor(regular: FontData, bold: FontData) {
    this.fonts = [regular, bold];
  }

  get pageCount() { return this.pages.length; }
  newPage() { this.pages.push([]); }
  private add(op: string, page = this.pages.length - 1) { this.pages[page].push(op); }

  private glyph(ch: string, bold: boolean) {
    const { glyphs } = this.fonts[bold ? 1 : 0];
    return glyphs[ch] ?? (/\s/.test(ch) ? glyphs[' '] : glyphs['?']);
  }

  width(text: string, size: number, bold = false): number {
    return ([...text].reduce((w, ch) => w + this.glyph(ch, bold)[1], 0) * size) / 1000;
  }

  // y is the baseline, from the top of the page.
  text(x: number, y: number, text: string, size: number, o: { bold?: boolean; color?: Rgb; page?: number } = {}) {
    const [r, g, b] = o.color ?? [0.08, 0.09, 0.12];
    const codes = [...text].map((ch) => hex(this.glyph(ch, !!o.bold)[0])).join('');
    this.add(`BT /F${o.bold ? 2 : 1} ${num(size)} Tf ${num(r)} ${num(g)} ${num(b)} rg ${num(x)} ${num(PAGE.height - y)} Td <${codes}> Tj ET`, o.page);
  }

  box(x: number, y: number, w: number, h: number, [r, g, b]: Rgb) {
    this.add(`${num(r)} ${num(g)} ${num(b)} rg ${num(x)} ${num(PAGE.height - y - h)} ${num(w)} ${num(h)} re f`);
  }

  // Splits a text into lines of at most `max` points; a word that is too long is cut.
  wrap(text: string, max: number, size: number, bold = false): string[] {
    const lines: string[] = [];
    let line = '';
    for (let word of text.split(/\s+/)) {
      if (line && this.width(`${line} ${word}`, size, bold) <= max) { line += ` ${word}`; continue; }
      if (line) lines.push(line);
      while (this.width(word, size, bold) > max && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && this.width(word.slice(0, n), size, bold) > max) n--;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    return [...lines, line];
  }

  save(title: string): Uint8Array<ArrayBuffer> {
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [];
    const offsets: number[] = [];
    let length = 0;
    const put = (p: string | Uint8Array) => {
      const bytes = typeof p === 'string' ? enc.encode(p) : p;
      parts.push(bytes);
      length += bytes.length;
    };
    const obj = (id: number, body: string, stream?: Uint8Array) => {
      offsets[id] = length;
      put(`${id} 0 obj\n${stream ? body.replace('>>', `/Length ${stream.length} >>`) : body}\n`);
      if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
      put('endobj\n');
    };
    const firstPage = 14; // 1 catalog, 2 pages, 3 info, 4 to 8 and 9 to 13 the fonts
    put('%PDF-1.7\n');
    put(new Uint8Array([37, 226, 227, 207, 211, 10])); // tells transfer programs that the file is binary
    obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (bg-BG) >>');
    obj(2, `<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ')}] >>`);
    obj(3, `<< /Title <FEFF${Array.from(title, (c) => hex(c.charCodeAt(0))).join('')}> >>`);
    this.fonts.forEach(({ file, glyphs }, i) => {
      const id = 4 + i * 5;
      const name = `/RazhodiReport-${i ? 'Bold' : 'Regular'}`;
      const used = Object.entries(glyphs).sort((a, b) => a[1][0] - b[1][0]);
      obj(id, `<< /Type /Font /Subtype /Type0 /BaseFont ${name} /Encoding /Identity-H /DescendantFonts [${id + 1} 0 R] /ToUnicode ${id + 4} 0 R >>`);
      obj(id + 1, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont ${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${id + 2} 0 R /CIDToGIDMap /Identity /W [${used.map(([, [g, w]]) => `${g} [${w}]`).join(' ')}] >>`);
      obj(id + 2, `<< /Type /FontDescriptor /FontName ${name} /Flags 32 /FontBBox [-1000 -300 1500 1100] /ItalicAngle 0 /Ascent 928 /Descent -236 /CapHeight 729 /StemV ${i ? 140 : 80} /FontFile2 ${id + 3} 0 R >>`);
      obj(id + 3, `<< /Length1 ${file.length} >>`, file);
      const maps: string[] = [];
      for (let n = 0; n < used.length; n += 100) {
        const some = used.slice(n, n + 100);
        maps.push(`${some.length} beginbfchar\n${some.map(([ch, [g]]) => `<${hex(g)}> <${hex(ch.charCodeAt(0))}>`).join('\n')}\nendbfchar`);
      }
      obj(id + 4, '<< >>', enc.encode(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U def /CMapType 2 def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n${maps.join('\n')}\nendcmap end end`));
    });
    this.pages.forEach((ops, i) => {
      const id = firstPage + i * 2;
      obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 4 0 R /F2 9 0 R >> >> /Contents ${id + 1} 0 R >>`);
      obj(id + 1, '<< >>', enc.encode(ops.join('\n')));
    });
    const start = length;
    const count = firstPage + this.pages.length * 2;
    put(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    const out = new Uint8Array(length);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
}
