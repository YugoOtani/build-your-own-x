import type { MiniElement, Props } from "./mini-react";

export type Fiber = {
  type: string;
  props: Props;
  dom: Node | null;
  parent: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
}

let nextUnitOfWork: Fiber | null = null;

// el を container の中身にする
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  scheduleWork();
}

// 今の作業を始めた時刻（計測用。6-2）
let startedAt = 0;

export function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now();
  container.replaceChildren();
  nextUnitOfWork = {
    type: "ROOT",
    props: { children: [el] },
    dom: container,
    parent: null,
    child: null,
    sibling: null
  };
}

// 1回に続けて作業する時間（ミリ秒）
const SLICE_MS = 5;

function workLoop(): void {
  const deadline = performance.now() + SLICE_MS;
  while (nextUnitOfWork && performance.now() < deadline) {
    nextUnitOfWork = performUnitOfWork(nextUnitOfWork);
  }
  if (nextUnitOfWork) {
    scheduleWork();
  } else {
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
  }
}

const channel = new MessageChannel();
let scheduled = false;

channel.port1.onmessage = () => {
  scheduled = false;
  workLoop();
}

function scheduleWork(): void {
  if (scheduled) return;
  scheduled = true;
  channel.port2.postMessage(null);
}

export function step(): void {
  if (!nextUnitOfWork) {
    console.log("作業なし");
    return;
  }
  const fiber = nextUnitOfWork;
  nextUnitOfWork = performUnitOfWork(fiber);
  const next = nextUnitOfWork ? label(nextUnitOfWork) : "なし";
  console.log(`処理: ${label(fiber)}（深さ ${depth(fiber)}）→ 次: ${next}`);
}

// Fiberを1つ処理し、次に処理するFiberを返す
function performUnitOfWork(fiber: Fiber): Fiber | null {
  attachDom(fiber);
  makeChildFibers(fiber);
  return nextFiber(fiber);
}

// 自分の DOM を作り、親の DOM に渡す
function attachDom(fiber: Fiber): void {
  if (!fiber.dom) {
    fiber.dom = createDom(fiber);
  }
  if (fiber.parent) {
    fiber.parent.dom!.appendChild(fiber.dom);
  }
}


// children Props から子の Fiber を作る
function makeChildFibers(fiber: Fiber): void {
  let prev: Fiber | null = null;
  for (const childEl of fiber.props.children) {
    const newFiber: Fiber = {
      type: childEl.type,
      props: childEl.props,
      dom: null,
      parent: fiber,
      child: null,
      sibling: null,
    };
    if (prev === null) {
      fiber.child = newFiber;   // 最初の子
    } else {
      prev.sibling = newFiber;  // 2番目以降は、1つ前の子の兄弟
    }
    prev = newFiber;
  }
}

// 子 → 兄弟 → 親の兄弟 → 親の親の兄弟 → …
function nextFiber(fiber: Fiber): Fiber | null {
  if (fiber.child) return fiber.child;
  let f: Fiber | null = fiber;
  while (f) {
    if (f.sibling) return f.sibling;
    f = f.parent;
  }
  return null;  // ROOT まで戻った
}

function depth(fiber: Fiber): number {
  let d = 0;
  for (let f = fiber.parent; f; f = f.parent) d++;
  return d;
}

function label(fiber: Fiber): string {
  return fiber.type === "TEXT_ELEMENT"
    ? JSON.stringify(fiber.props.nodeValue)
    : `<${fiber.type}>`;
}


function createDom(fiber: Fiber): Node {
  // テキスト：テキストノードにする（中身は最初から「文字」なのでエスケープ不要）
  if (fiber.type === "TEXT_ELEMENT") {
    return document.createTextNode(fiber.props.nodeValue);
  }
  // 要素：作って、props を付けて、子を再帰で DOM にして入れる
  const dom = document.createElement(fiber.type);
  setProps(dom, fiber.props);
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