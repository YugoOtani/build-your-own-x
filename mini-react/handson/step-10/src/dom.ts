import type { Props } from "./mini-react";

// 1ノード分のDOMだけを作る（子は作らない）
export function createDom(type: string, props: Props): Node {
  if (type === "TEXT_ELEMENT") {
    return document.createTextNode(props.nodeValue);
  }
  const dom = document.createElement(type);
  updateDom(dom, { children: [] }, props); // 前回は空、とみなして全部付ける
  return dom;
}

// props を1つだけ反映する。next が undefined なら、なくなったという意味
function setProp(dom: Node, key: string, prev: any, next: any): void {
  if (key.startsWith("on") && (typeof prev === "function" || typeof next === "function")) {
    const name = key.slice(2).toLowerCase();
    if (typeof prev === "function") dom.removeEventListener(name, prev);
    if (typeof next === "function") dom.addEventListener(name, next);
  } else if (key in dom) {
    const value = next ?? "";
    if ((dom as any)[key] !== value) (dom as any)[key] = value;
  } else if (next === false || next === null || next === undefined) {
    (dom as Element).removeAttribute(key);
  } else {
    (dom as Element).setAttribute(key, next === true ? "" : String(next));
  }
}

export function appendChild(parent: Node, child: Node): void {
  parent.appendChild(child);
}


// children 以外の props に違いがあるか
export function propsChanged(prev: Props, next: Props): boolean {
  for (const key of Object.keys({ ...prev, ...next })) {
    if (key !== "children" && prev[key] !== next[key]) return true;
  }
  return false;
}

// 前回と今回で違う props だけを、dom に反映する
export function updateDom(dom: Node, prev: Props, next: Props): void {
  for (const key of Object.keys({ ...prev, ...next })) {
    if (key === "children" || prev[key] === next[key]) continue;
    setProp(dom, key, prev[key], next[key]);
  }
}

export function removeChild(parent: Node, child: Node): void {
  parent.removeChild(child);
}

// parent の中の、before の前に child を入れる（before が null なら末尾）
export function insertBefore(parent: Node, child: Node, before: Node | null): void {
  parent.insertBefore(child, before);
}
