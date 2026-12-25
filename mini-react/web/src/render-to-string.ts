import { callComponent, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react";

/**
 * .mx.tsファイルが出力するオブジェクト(MiniElement)をHTMLに変換するモジュール
 * 基本的には同じ構造(S式)なので一対一変換できるが、属性の扱いなどコーナーケースがいくつかある
 * コーナーケースは無視して本質的な処理の部分だけ読んでもよい(★をつけている場所)
 */

// props の名前（DOM プロパティ名）→ HTML の属性名
const ATTR_NAMES: Record<string, string> = {
  className: "class",
  htmlFor: "for",
};

// 閉じタグを持たない要素（void 要素）
const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "source", "track", "wbr",
]);

export function renderToString(el: MiniElement): string {
  if (typeof el.type === "function") {
    return renderToString(callComponent(el.type, el.props, serverHooks));
  }
  // ★ テキスト：中身の文字列をエスケープして返す
  if (el.type === "TEXT_ELEMENT") {
    return escapeHtml(el.props.nodeValue);
  }
  // voidエレメント(<br>など)は開きタグのみ
  if (VOID_ELEMENTS.has(el.type)) {
    return `<${el.type}${renderAttrs(el.props)}>`;
  }
  // ★ 子を再帰で文字列にしてつなぎ、タグで挟む
  const children = renderChildren(el.props.children);
  return `<${el.type}${renderAttrs(el.props)}>${children}</${el.type}>`;
}

// 子をつなぐ。テキストが隣り合うところには、1つに混ざらないよう区切りを入れる
function renderChildren(children: MiniElement[]): string {
  let out = "";
  for (const [i, child] of children.entries()) {
    const afterText = i > 0 && children[i - 1].type === "TEXT_ELEMENT";
    if (afterText && child.type === "TEXT_ELEMENT") out += "<!-- -->";
    out += renderToString(child);
  }
  return out;
}

// useState の中身（サーバー用）。1回しか描画しないので、最初の値を返すだけ
function useInitialState<T>(initial: T): [T, SetState<T>] {
  return [initial, () => {}];
}

const serverHooks: HookImpl = { useState: useInitialState, useEffect: () => {} };

// propsを属性の文字列にする
//   例: { id: "a", disabled: true, onClick: f, children: [...] }
//     → ' id="a" disabled'
// 各属性の前に半角スペースを付けるので、`<${type}${renderAttrs(props)}>` とそのままつなげられる
function renderAttrs(props: Props): string {
  let out = "";
  for (const [key, value] of Object.entries(props)) {
    // children は属性ではなく子要素なので、ここでは書かない
    if (key === "children") continue;

    // null / undefined / false は「属性なし」として扱い、何も書かない
    //   例: disabled={false} → 属性を付けない（disabled="false" と書くと有効になってしまう）
    if (value === null || value === undefined || value === false) continue;

    // 関数（onClick などのイベントハンドラ）は文字列にできないので書かない
    if (typeof value === "function") continue;

    // HTML の属性名に直す（className → class、htmlFor → for。それ以外はそのまま）
    const name = ATTR_NAMES[key] ?? key;

    if (value === true) {
      // true は値なしの属性にする　例: disabled={true} → disabled
      out += ` ${name}`;
    } else {
      // ★ それ以外は文字列にして、エスケープしてから "" で囲む　例: id="a"
      out += ` ${name}="${escapeHtml(String(value))}"`;
    }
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
