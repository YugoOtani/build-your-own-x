import { callComponent, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react";

// 閉じタグを書かない要素
const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "source", "track", "wbr",
]);

// MiniElement を1つ、HTMLの文字列に変える
export function renderToString(el: MiniElement): string {
  if (typeof el.type === "function") {
    return renderToString(callComponent(el.type, el.props, serverHooks));
  }
  // 文字：中身をそのまま返す
  if (el.type === "TEXT_ELEMENT") {
    return escapeHtml(el.props.nodeValue);
  }
  if (VOID_ELEMENTS.has(el.type)) {
    return `<${el.type}${renderAttrs(el.props)}>`;
  }
  // 要素：子を文字列にしてつなぎ、タグで挟む
  const children = renderChildren(el.props.children);
  return `<${el.type}${renderAttrs(el.props)}>${children}</${el.type}>`;
}

// 子をつなぐ。文字が隣り合うところには、1つに混ざらないように区切りを入れる
function renderChildren(children: MiniElement[]): string {
  let out = "";
  for (const [i, child] of children.entries()) {
    const afterText = i > 0 && children[i - 1].type === "TEXT_ELEMENT";
    if (afterText && child.type === "TEXT_ELEMENT") out += "<!-- -->";
    out += renderToString(child);
  }
  return out;
}

// props の名前 → HTMLの属性名
const ATTR_NAMES: Record<string, string> = {
  className: "class",
  htmlFor: "for",
};

// 属性を、開きタグの中に書く形に並べる
function renderAttrs(props: Props): string {
  let out = "";
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === "function") continue;
    const name = ATTR_NAMES[key] ?? key;
    if (value === true) {
      out += ` ${name}`;
    } else {
      out += ` ${name}="${escapeHtml(String(value))}"`;
    }
  }
  return out;
}

// HTMLで特別な意味を持つ文字を置き換える
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// useState の中身（サーバー用）。1回しか描画しないので、最初の値を返すだけ
function useInitialState<T>(initial: T): [T, SetState<T>] {
  return [initial, () => {}];
}

const serverHooks: HookImpl = { useState: useInitialState, useEffect: () => {} };
