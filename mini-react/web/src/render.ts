import type { MiniElement, Props } from "./mini-react";

// el から DOM を作り、container の末尾に足す
export function render(el: MiniElement, container: Element): void {
  container.replaceChildren(createDom(el)); 
}

function createDom(el: MiniElement): Node {
  // テキスト：テキストノードにする（中身は最初から「文字」なのでエスケープ不要）
  if (el.type === "TEXT_ELEMENT") {
    return document.createTextNode(el.props.nodeValue);
  }
  // 要素：作って、props を付けて、子を再帰で DOM にして入れる
  const dom = document.createElement(el.type);
  setProps(dom, el.props);
  for (const child of el.props.children) {
    dom.appendChild(createDom(child));
  }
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