import { appendChild, createDom, replaceContent } from "./dom";
import type { MiniElement, Props } from "./mini-react";

export type Fiber = {
  type: string; // タグの名前
  props: Props; // 属性と子
  dom: Node | null; // 作ったDOM。まだなら null
  parent: Fiber | null; // 親
  child: Fiber | null; // 最初の子
  sibling: Fiber | null; // 次の兄弟
}

let nextUnitOfWork: Fiber | null = null; // 次に処理するFiber。進み具合は、これ1つ

let wipRoot: Fiber | null = null; // 作業中の木の、いちばん上

let startedAt = 0;

// el を画面に出す。container は描画先の要素
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  scheduleWork();
}

// 最初のFiberを用意する。まだ処理は始めない
function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now();
  wipRoot = {
    type: "ROOT",
    props: { children: [el] },
    dom: container,
    parent: null,
    child: null,
    sibling: null,
  };
  nextUnitOfWork = wipRoot;
}


// 1回に続けて作業する時間（ミリ秒）
const SLICE_MS = 5;

// 締め切りまで、Fiberを1つずつ処理する
function workLoop(): void {
  const deadline = performance.now() + SLICE_MS;
  while (nextUnitOfWork && performance.now() < deadline) {
    nextUnitOfWork = performUnitOfWork(nextUnitOfWork);
  }
  if (nextUnitOfWork) {
    scheduleWork();
  } else if (wipRoot) {
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
    commitRoot(wipRoot);
    wipRoot = null;
  }
}

// できあがった木を、画面に出す
function commitRoot(root: Fiber): void {
  replaceContent(root.dom!, root.child!.dom!);
}

const channel = new MessageChannel();
let scheduled = false; // 予約が、もう列に入っているか

channel.port1.onmessage = () => {
  scheduled = false;
  workLoop();
}

// workLoop の続きを予約する
function scheduleWork(): void {
  if (scheduled) return;
  scheduled = true;
  channel.port2.postMessage(null);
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
    fiber.dom = createDom(fiber.type, fiber.props);
  }
  if (fiber.parent && fiber.parent.type !== "ROOT") {
    appendChild(fiber.parent.dom!, fiber.dom);
  }
}



// props.children から、すぐ下の子のFiberを作る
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
      prev.sibling = newFiber;  // 2番目からは、1つ前の子の兄弟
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
