import { appendChild, createDom, insertBefore, propsChanged, removeChild, updateDom } from "./dom";
import { callComponent, type Component, type MiniElement, type Props, type SetState } from "./mini-react";

export type Fiber = {
  type: string | Component; // タグの名前か、関数
  props: Props; // 属性と子
  dom: Node | null; // 作ったDOM。まだなら null
  parent: Fiber | null; // 親
  child: Fiber | null; // 最初の子
  sibling: Fiber | null; // 次の兄弟
  alternate: Fiber | null; // 前回の画面で、同じ場所にいたFiber。なければ null
  hooks: Hook[]; // コンポーネントの状態。useState を呼んだ順に並ぶ
}

// 状態を入れる箱。前回のFiberから引き継ぐ
export type Hook = { state: any };

let nextUnitOfWork: Fiber | null = null; // 次に処理するFiber。進み具合は、これ1つ

let wipRoot: Fiber | null = null; // 作業中の木の、いちばん上

let startedAt = 0;

let currentRoot: Fiber | null = null; // 今の画面の木

let changed: Fiber[] = []; // 追加か書き換えが要るFiber
let deleted: Fiber[] = []; // 消すFiber（前回の木のもの）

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
    alternate: currentRoot,
    hooks: [],
  };
  if (currentRoot) currentRoot.alternate = null; // 前々回の木は、もう要らない
  changed = [];
  deleted = [];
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
  console.log(`変更: ${changed.length} 件、削除: ${deleted.length} 件`);
  for (const fiber of deleted) {
    removeChild(domParent(fiber).dom!, fiber.dom!);
  }
  for (const fiber of changed) {
    if (fiber.alternate) {
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props); // 書き換え
    } else {
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加
    }
  }
  changed = [];
  deleted = [];
  currentRoot = root; // 今回の木が、次の比較相手になる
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
  prepareDom(fiber);
  reconcileChildren(fiber);
  return nextFiber(fiber);
}

// 自分のDOMを用意する。画面にあるDOMには触らず、することを changed に書いておく
function prepareDom(fiber: Fiber): void {
  if (fiber.type === "ROOT") return;
  if (typeof fiber.type === "function") return; // 関数はDOMを持たない
  if (fiber.alternate) {
    // 前回もいた。違いがあればメモ
    if (propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber);
    return;
  }
  fiber.dom = createDom(fiber.type, fiber.props);
  const parent = domParent(fiber);
  if (isNew(parent)) {
    appendChild(parent.dom!, fiber.dom); // 親は画面の外
  } else {
    changed.push(fiber);                        // 親は画面にある
  }
}

// DOMがまだ画面の外にあるか
function isNew(fiber: Fiber): boolean {
  return fiber.type !== "ROOT" && fiber.alternate === null;
}



let currentFiber: Fiber | null = null; // 今、関数を呼んでいるFiber
let hookIndex = 0; // その中で、次の useState が何番目か

// 子の要素の一覧。関数なら、ここで呼ぶ
function childElements(fiber: Fiber): MiniElement[] {
  if (typeof fiber.type === "function") {
    currentFiber = fiber;
    hookIndex = 0;
    return [callComponent(fiber.type, fiber.props, useFiberState)];
  }
  return fiber.props.children;
}

// useState の中身（ブラウザ用）。値を Fiber に置き、変えたら描画し直す
function useFiberState<T>(initial: T): [T, SetState<T>] {
  const hooks = currentFiber!.hooks;
  const i = hookIndex++;
  if (i === hooks.length) hooks.push({ state: initial }); // 初めて呼ばれたときだけ作る
  const hook = hooks[i];
  const setState: SetState<T> = (next) => {
    hook.state = typeof next === "function"
      ? (next as (prev: T) => T)(hook.state)
      : next;
    rerender();
  };
  return [hook.state, setState];
}


// 今と同じ要素で、ROOT から描画し直す
function rerender(): void {
  const root = (wipRoot ?? currentRoot)!;
  render(root.props.children[0], root.dom as Element);
}

// 今回の子と前回の子を比べて、子のFiberを作る。いなくなった子は deleted に入れる
function reconcileChildren(fiber: Fiber): void {
  let prev: Fiber | null = null;
  let old: Fiber | null = fiber.alternate ? fiber.alternate.child : null; // 前回の最初の子
  for (const childEl of childElements(fiber)) {
    const same = old !== null && old.type === childEl.type;
    const newFiber: Fiber = {
      type: childEl.type,
      props: childEl.props,
      dom: same ? old!.dom : null,
      parent: fiber,
      child: null,
      sibling: null,
      alternate: same ? old : null,
      hooks: same ? old!.hooks : [],
    };
    if (old) {
      old.alternate = null; // ここでも前々回の木を切り離す
      if (!same) deleted.push(domChild(old)); // 1. 種類が違った
      old = old.sibling;    // 前回の子も1つ進める
    }
    if (prev === null) {
      fiber.child = newFiber;   // 最初の子
    } else {
      prev.sibling = newFiber;  // 2番目からは、1つ前の子の兄弟
    }
    prev = newFiber;
  }
  for (; old; old = old.sibling) deleted.push(domChild(old)); // 2. 余った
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

// 同じDOMの中で後ろに並ぶもののうち、もう画面にある最初のDOM（なければ null）
function nextDomOnPage(fiber: Fiber): Node | null {
  for (let f = fiber; ; f = f.parent!) {
    for (let s = f.sibling; s; s = s.sibling) {
      const d = domChild(s); // 兄弟が関数なら、中のDOMを見る
      if (!isNew(d)) return d.dom;
    }
    if (typeof f.parent!.type !== "function") return null;
  }
}

// 上にたどって、最初に見つかる、DOMを持つFiber
function domParent(fiber: Fiber): Fiber {
  let f = fiber.parent!;
  while (typeof f.type === "function") f = f.parent!;
  return f;
}

// 自分から下にたどって、最初に見つかる、DOMを持つFiber
function domChild(fiber: Fiber): Fiber {
  let f = fiber;
  while (typeof f.type === "function") f = f.child!; // 関数が返す要素は1つなので、子も1つ
  return f;
}
