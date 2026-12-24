import { appendChild, createDom, insertBefore, propsChanged, removeChild, replaceContent, updateDom } from "./dom";
import type { MiniElement, Props } from "./mini-react";

export type Fiber = {
  type: string;
  props: Props;
  dom: Node | null;
  parent: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null; // 前回の画面で同じ場所にいたFiber. nullなら新しい要素
}

let nextUnitOfWork: Fiber | null = null;

let wipRoot: Fiber | null = null;

let startedAt = 0;

let currentRoot: Fiber | null = null;

let changed: Fiber[] = []

let deleted: Fiber[] = [] // 消す Fiber (前回の木にだけあったもの)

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
    sibling: null,
    alternate: currentRoot
  };
  if (currentRoot) currentRoot.alternate = null; // GCで回収されるよう前々回の木を切り離す
  // 途中で捨てた作業の分が残っていると、それまで反映してしまうので空にする
  changed = [];
  deleted = [];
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
  console.log(`変更: ${changed.length} 件、削除: ${deleted.length} 件`);
  for (const fiber of deleted) { 
    removeChild(fiber.parent!.dom!, fiber.dom!);
  }
  for (const fiber of changed) {
    if (fiber.alternate) {
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props);
    } else {
      insertBefore(fiber.parent!.dom!, fiber.dom!, nextDomOnPage(fiber));
    }
  }
  changed = [];
  deleted = [];
  currentRoot = root;
}

// 後ろの兄弟のうち、もう画面にある最初の DOM（なければ null）
function nextDomOnPage(fiber: Fiber): Node | null {
  for (let f = fiber.sibling; f; f = f.sibling) {
    if (!isNew(f)) return f.dom; // f.alternateって書いてもここは同じ
  }
  return null;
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
  prepareDom(fiber);
  makeChildFibers(fiber);
  return nextFiber(fiber);
}

// children Props から子の Fiber を作る
function makeChildFibers(fiber: Fiber): void {
  let prev: Fiber | null = null;
  let old: Fiber | null = fiber.alternate ? fiber.alternate.child : null; // 前回の自分の最初の子
  for (const childEl of fiber.props.children) {
    const same = old !== null && old.type === childEl.type;
    const dom = same ? old!.dom : null;

    const newFiber: Fiber = {
      type: childEl.type,
      props: childEl.props,
      dom,
      parent: fiber,
      child: null,
      sibling: null,
      alternate: same ? old : null,
    };
    if (old) {
      old.alternate = null; // 前々回の木がGCで回収されるよう切り離す
      if (!same) deleted.push(old); // 前の子が存在して、いまと違う場合は消す
      old = old.sibling; // for文と同時に進むよう、次の兄弟に進める
    }
    if (prev === null) {
      fiber.child = newFiber;   // 最初の子
    } else {
      prev.sibling = newFiber;  // 2番目以降は、1つ前の子の兄弟
    }
    prev = newFiber;
  }
  // 前回の子が余ったら、消す
  for (; old; old = old.sibling) deleted.push(old);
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

// 自分の DOM を用意する。画面にある DOM には触らず、することを changed に書いておく
function prepareDom(fiber: Fiber): void {
  if (fiber.type === "ROOT") return;
  if (fiber.alternate) {
    // 前回もあった：DOM は使い回す。props が違えば、commit で書き換える
    if (propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber);
    return;
  }
  // 新しい: DOM を作る
  fiber.dom = createDom(fiber.type, fiber.props);
  if (isNew(fiber.parent!)) {
    appendChild(fiber.parent!.dom!, fiber.dom);  // 親もまだ画面にないので、今足してよい
  } else {
    changed.push(fiber);                         // 親は画面にあるので、commit で入れる
  }
}

// 今回初めて出てきた Fiber か（ROOT のコンテナは、いつも画面にある）
function isNew(fiber: Fiber): boolean {
  return fiber.type !== "ROOT" && fiber.alternate === null;
}