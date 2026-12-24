import { appendChild, createDom, insertBefore, propsChanged, removeChild, updateDom } from "./dom";
import { callComponent, type Component, type MiniElement, type Props, type SetState } from "./mini-react";

export type Fiber = {
  type: string | Component;
  props: Props;
  dom: Node | null;
  parent: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null; // 前回の画面で同じ場所にいたFiber. nullなら新しい要素
  hooks: Hook[];
}

// 前回の Fiber から引き継がれる状態の入れ物。useStateで使う。
export type Hook = { state: any };

let nextUnitOfWork: Fiber | null = null;

let wipRoot: Fiber | null = null;

let startedAt = 0;

let currentRoot: Fiber | null = null;

// 計算中に見つけた、画面に反映すること（どちらも、DOM を持つ Fiber だけを入れる）
let changed: Fiber[] = []; // 追加か書き換えが要る Fiber（新しい木のもの）
let deleted: Fiber[] = []; // 消す Fiber（前回の木にだけあったもの）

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
    alternate: currentRoot,
    hooks: []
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
    removeChild(domParent(fiber).dom!, fiber.dom!);
  }
  for (const fiber of changed) {
    if (fiber.alternate) {
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props);
    } else {
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextDomOnPage(fiber));
    }
  }
  changed = [];
  deleted = [];
  currentRoot = root;
}

// 後ろの兄弟のうち、もう画面にある最初の DOM（なければ null）
// たとえばpの子に関数コンポーネントfと通常のFiber n がある場合、
// nと兄弟になるのはfではなくfの子になる
// 内側のfor文のdomChildはnからfを探している
// 外側のfor文はfからnを探している
function nextDomOnPage(fiber: Fiber): Node | null {
  for (let f = fiber; ; f = f.parent!) {
    for (let s = f.sibling; s; s = s.sibling) {
      const d = domChild(s); // 兄弟が関数コンポーネントなら、中の DOM を見る
      if (!isNew(d)) return d.dom;
    }
    // 親が関数コンポーネントなら、親の後ろの兄弟も同じ DOM の親に並ぶので、上ってさがす
    if (typeof f.parent!.type !== "function") return null;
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

// Fiberを1つ処理し、次に処理するFiberを返す
function performUnitOfWork(fiber: Fiber): Fiber | null {
  prepareDom(fiber);
  makeChildFibers(fiber);
  return nextFiber(fiber);
}

// 今関数(コンポーネント)を呼んでいる Fiber
let currentFiber: Fiber | null = null;

let hookIndex = 0;

function childElements(fiber: Fiber): MiniElement[] {
  // 関数コンポーネントの場合は呼び出して初めて子が確定する
  if (typeof fiber.type === "function" ) {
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
  if (i === hooks.length) hooks.push({ state: initial });  // 初めて呼ばれたときだけ作る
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

function domParent(fiber: Fiber): Fiber {
  let f = fiber.parent!;
  while (typeof f.type === "function") f = f.parent!;
  return f;
}

// 自分から下にたどって、最初に見つかる DOM を持つ Fiber（自分が持っていれば自分）
function domChild(fiber: Fiber): Fiber {
  let f = fiber;
  while (typeof f.type === "function") f = f.child!;  // 関数は要素を1つ返すので、子は必ず1つ
  return f;
}

// children Props から子の Fiber を作る
function makeChildFibers(fiber: Fiber): void {
  let prev: Fiber | null = null;
  let old: Fiber | null = fiber.alternate ? fiber.alternate.child : null; // 前回の自分の最初の子
  for (const childEl of childElements(fiber)) {
    // 関数コンポーネントどうしの === は同じ関数かを比べる
    const same = old !== null && old.type === childEl.type;
    const dom = same ? old!.dom : null;
    const hooks = same ? old!.hooks : []

    const newFiber: Fiber = {
      type: childEl.type,
      props: childEl.props,
      dom,
      parent: fiber,
      child: null,
      sibling: null,
      alternate: same ? old : null,
      hooks
    };
    if (old) {
      old.alternate = null; // 前々回の木がGCで回収されるよう切り離す
      // 前の子が存在して、いまと違う場合は消す
      // なくなったのが関数コンポーネントの場合、画面から外すのはその中のDOMなので、domChildで下りてから入れる
      if (!same) deleted.push(domChild(old));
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
  for (; old; old = old.sibling) deleted.push(domChild(old));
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
  if (typeof fiber.type === "function") return; // Component: DOMを持たない
  if (fiber.alternate) {
    // 前回もあった：DOM は使い回す。props が違えば、commit で書き換える
    if (propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber);
    return;
  }
  // 新しい: DOM を作る
  fiber.dom = createDom(fiber.type, fiber.props);
  const parent = domParent(fiber);
  // 親が新しく作られた DOM なら、まだ画面に反映されてないので DOM ツリーに足す
  // ただし親が関数コンポーネントの場合にはDOMツリーがないので、実際に足されるFiberを探してからそのFiberに聞く
  if (isNew(parent)) {
    appendChild(parent.dom!, fiber.dom);  // 親もまだ画面にないので、今足してよい
  } else {
    changed.push(fiber);                         // 親は画面にあるので、commit で入れる
  }
}

// 今回初めて出てきた Fiber か（ROOT のコンテナは、いつも画面にある）
function isNew(fiber: Fiber): boolean {
  return fiber.type !== "ROOT" && fiber.alternate === null;
}