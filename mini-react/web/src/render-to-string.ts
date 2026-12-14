import type { MiniElement, Props } from "./mini-react";

// props の名前（DOM プロパティ名）→ HTML の属性名
const ATTR_NAMES: Record<string, string> = {
  className: "class",
  htmlFor: "for",
};

export function renderToString(el: MiniElement): string {
  // テキスト：中身の文字列をそのまま返す
  if (el.type === "TEXT_ELEMENT") {
    return el.props.nodeValue;
  }
  // 要素：子を再帰で文字列にしてつなぎ、タグで挟む
  const children = el.props.children.map(renderToString).join("");
  return `<${el.type}${renderAttrs(el.props)}>${children}</${el.type}>`;
}

// children 以外の props を「 名前="値"」の並びにする
function renderAttrs(props: Props): string {
  let out = "";
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;

    // classNameとhtmlForだけclassとforに変換
    const name = ATTR_NAMES[key] ?? key;
    out += ` ${name}="${escapeHtml(String(value))}"`;
  }
  return out;
}

// XSS対策：HTML で特別な意味を持つ文字を文字参照にする（& を最初に）
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
