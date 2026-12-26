import type { MiniElement, Props } from "./mini-react";

// el を画面に出す。container は描画先の要素
export function render(el: MiniElement, container: Element): void {
  container.replaceChildren(createDom(el));
}

// el と、その下の子を、全部DOMに変える
function createDom(el: MiniElement): Node {
  if (el.type === "TEXT_ELEMENT") {
    return document.createTextNode(el.props.nodeValue);
  }
  const dom = document.createElement(el.type);
  setProps(dom, el.props);
  for (const child of el.props.children) {
    dom.appendChild(createDom(child));
  }
  return dom;
}

// children 以外の props を付ける
function setProps(dom: HTMLElement, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;
    if (key.startsWith("on") && typeof value === "function") {
      dom.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in dom) {
      (dom as any)[key] = value;
    } else if (value !== false && value !== null && value !== undefined) {
      dom.setAttribute(key, value === true ? "" : String(value));
    }
  }
}
