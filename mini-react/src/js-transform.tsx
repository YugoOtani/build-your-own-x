export function transform(src: string): string {
  const s = new Scanner(src);
  s.scanJs(false);
  return s.out;
}

class Scanner {
  pos = 0;   // 次に読む位置
  out = "";  // 出力（変換後のコード）

  constructor(private src: string) {}

  private eof(): boolean {
    return this.pos >= this.src.length;
  }
  private peek(offset = 0): string {
    return this.src[this.pos + offset] ?? "";
  }
  // 入力から n 文字をそのまま出力に写して進む
  private emit(n = 1): void {
    this.out += this.src.slice(this.pos, this.pos + n);
    this.pos += n;
  }
  private error(msg: string): Error {
    const before = this.src.slice(0, this.pos);
    const line = before.split("\n").length;
    const col = this.pos - before.lastIndexOf("\n");
    return new Error(`${line}:${col} ${msg}`);
  }

  // JS を走査して出力に写す。
  // untilCloseBrace が true なら、深さ0の "}" の手前で止まる（"}" は消費しない）
  scanJs(untilCloseBrace: boolean): void {
    let depth = 0;
    while (!this.eof()) {
      const c = this.peek();
      if (c === '"' || c === "'") { this.copyString(c); continue; }
      if (c === "`") { this.copyTemplate(); continue; }
      if (c === "/" && this.peek(1) === "/") { this.copyLineComment(); continue; }
      if (c === "/" && this.peek(1) === "*") { this.copyBlockComment(); continue; }
      if (this.atJsxStart()) throw this.error("jsx{ はまだ未対応です");
      if (c === "{") depth++;
      if (c === "}") {
        if (depth === 0 && untilCloseBrace) return;
        depth--;
      }
      this.emit();
    }
    if (untilCloseBrace) throw this.error("対応する } がありません");
  }

  private copyString(quote: string): void {
    this.emit(); // 開きクォート
    while (!this.eof()) {
      const c = this.peek();
      if (c === "\\") { this.emit(2); continue; } // エスケープは次の1文字ごと写す
      if (c === quote) { this.emit(); return; }
      if (c === "\n") break;
      this.emit();
    }
    throw this.error("文字列が閉じていません");
  }

  private copyTemplate(): void {
    this.emit(); // 開きバッククォート
    while (!this.eof()) {
      const c = this.peek();
      if (c === "\\") { this.emit(2); continue; }
      if (c === "`") { this.emit(); return; }
      if (c === "$" && this.peek(1) === "{") {
        this.emit(2);      // "${"
        this.scanJs(true); // 中は JS。対応する "}" の手前まで
        this.emit();       // "}"
        continue;
      }
      this.emit();
    }
    throw this.error("テンプレートリテラルが閉じていません");
  }

  private copyLineComment(): void {
    while (!this.eof() && this.peek() !== "\n") this.emit();
  }

  private copyBlockComment(): void {
    const end = this.src.indexOf("*/", this.pos + 2);
    if (end < 0) throw this.error("コメントが閉じていません");
    this.emit(end + 2 - this.pos);
  }

  // "jsx" + 空白* + "{" で始まっているか
  private atJsxStart(): boolean {
    if (!this.src.startsWith("jsx", this.pos)) return false;
    if (isIdentChar(this.src[this.pos - 1] ?? "")) return false; // myjsx{ を除外
    let i = this.pos + 3;
    while (/\s/.test(this.src[i] ?? "")) i++;
    return this.src[i] === "{";
  }
}

function isIdentChar(c: string): boolean {
  return /[A-Za-z0-9_$]/.test(c);
}