import { appendChild, createDom, replaceContent } from "./dom";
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

let wipRoot: Fiber | null = null;

let startedAt = 0;

// renderは準備だけなのですぐ終わる
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  scheduleWork();
}

function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now();
  wipRoot = {
    type: "ROOT",
    props: { children: [el] },
    dom: container,
    parent: null,
    child: null,
    sibling: null
  };
  nextUnitOfWork = wipRoot; 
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
  } else if (wipRoot) {
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
    commitRoot(wipRoot);
    wipRoot = null;
  }
}

function commitRoot(root: Fiber): void {
  replaceContent(root.dom!, root.child!.dom!);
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