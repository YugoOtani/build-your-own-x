import type { Props } from "./mini-react";

// 1ノード分のDOMだけを作る（子は作らない）
export function createDom(type: string, props: Props): Node {
  if (type === "TEXT_ELEMENT") {
    return document.createTextNode(props.nodeValue);
  }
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
