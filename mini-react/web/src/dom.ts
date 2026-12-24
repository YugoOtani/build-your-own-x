import type { Props } from "./mini-react";
// DOMの実装方法の詳細を記述するファイル
// 異なるDOM実装でもこのファイル以外は再利用可能

export function createDom(type: string, props: Props): Node {
  // テキスト：テキストノードにする（中身は最初から「文字」なのでエスケープ不要）
  if (type === "TEXT_ELEMENT") {
    return document.createTextNode(props.nodeValue);
  }
  // 要素：作って、props を付けて、子を再帰で DOM にして入れる
  const dom = document.createElement(type);
  setProps(dom, props);
  return dom;
}

function setProps(dom: HTMLElement, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;
    if (key.startsWith("on") && typeof value === "function") {
      // イベント：onClick → "click"
      dom.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in dom) {
      // DOM プロパティにある名前：そのまま代入（className、htmlFor、checked など）
      (dom as any)[key] = value;
    } else if (value !== false && value !== null && value !== undefined) {
      // プロパティにない名前（data-*、aria-* など）：HTML の属性として付ける
      dom.setAttribute(key, value === true ? "" : String(value));
    }
  }
}

export function appendChild(parent: Node, child: Node): void {
  parent.appendChild(child);
}

export function replaceContent(container: Node, child: Node): void {
  (container as Element).replaceChildren(child);
}