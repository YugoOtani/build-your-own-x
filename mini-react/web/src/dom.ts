import type { Props } from "./mini-react";
// DOMの実装方法の詳細を記述するファイル
// 異なるDOM実装でもこのファイル以外は再利用可能

const NO_PROPS: Props = { children: [] };

export function createDom(type: string, props: Props): Node {
  // テキスト：テキストノードにする（中身は最初から「文字」なのでエスケープ不要）
  if (type === "TEXT_ELEMENT") {
    return document.createTextNode(props.nodeValue);
  }
  // 要素：作って、props を付けて、子を再帰で DOM にして入れる
  const dom = document.createElement(type);
  updateDom(dom, NO_PROPS, props);
  return dom;
}

// DOMにイベントをつける(ハイドレーションに使う)
export function attachEvents(dom: Node, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === "function") setProp(dom, key, undefined, value);
  }
}

// props を1つだけ反映する。next が undefined なら、なくなったという意味
function setProp(dom: Node, key: string, prev: any, next: any): void {
  if (key.startsWith("on") && (typeof prev === "function" || typeof next === "function")) {
    // イベント：古い関数を外してから、新しい関数を付ける
    const name = key.slice(2).toLowerCase(); // onClick → "click"
    if (typeof prev === "function") dom.removeEventListener(name, prev);
    if (typeof next === "function") dom.addEventListener(name, next);
  } else if (key in dom) {
    // DOM プロパティにある名前：今の値と違うときだけ代入する。なくなったら空にする
    const value = next ?? "";
    if ((dom as any)[key] !== value) (dom as any)[key] = value;
  } else if (next === false || next === null || next === undefined) {
    // プロパティにない名前：値がなければ属性を外す
    (dom as Element).removeAttribute(key);
  } else {
    // プロパティにない名前（data-*、aria-* など）：HTML の属性として付ける
    (dom as Element).setAttribute(key, next === true ? "" : String(next));
  }
}

export function clearContent(container: Node): void {
    (container as Element).replaceChildren();
}

export function appendChild(parent: Node, child: Node): void {
  parent.appendChild(child);
}

export function removeChild(parent: Node, child: Node): void {
  parent.removeChild(child);
}

// 拾う候補になる最初の子
export function firstChildDom(parent: Node): Node | null {
  return skipComments(parent.firstChild);
}

// 拾う候補になる次の兄弟
export function nextDom(dom: Node): Node | null {
    return skipComments(dom.nextSibling);
}

function skipComments(dom: Node | null): Node | null {
  let d = dom;
  while (d && d.nodeType === Node.COMMENT_NODE) d = d.nextSibling;
  return d;
}

// dom はこの type の要素（またはテキスト）か
export function matchesDom(dom: Node, type: string, props: Props): boolean {
  if (type === "TEXT_ELEMENT") 
    return dom.nodeType === Node.TEXT_NODE && dom.nodeValue === props.nodeValue;
  return dom.nodeName.toLowerCase() === type;  // nodeName は "DIV" のように大文字
}

// parent の中の、before の前に child を入れる（before が null なら末尾）
export function insertBefore(parent: Node, child: Node, before: Node | null): void {
  parent.insertBefore(child, before);
}

// children 以外の props に違いがあるか
export function propsChanged(prev: Props, next: Props): boolean {
  for (const key of Object.keys({ ...prev, ...next })) {
    if (key !== "children" && prev[key] !== next[key]) return true;
  }
  return false;
}

// prev と next で違う props だけを、dom に反映する
export function updateDom(dom: Node, prev: Props, next: Props): void {
  for (const key of Object.keys({ ...prev, ...next })) {
    if (key === "children" || prev[key] === next[key]) continue;
    setProp(dom, key, prev[key], next[key]);
  }
}