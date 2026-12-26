import { appendChild, attachEvents, clearContent, createDom, firstChildDom, insertBefore, matchesDom, nextDom, propsChanged, removeChild, updateDom } from "./dom";
import { callComponent, type Cleanup, type Component, type Deps, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react";

export type Fiber = {
  type: string | Component; // タグの名前か、関数
  key: string | null;
  index: number; // 兄弟の中で何番目か
  props: Props; // 属性と子
  dom: Node | null; // 作ったDOM。まだなら null
  parent: Fiber | null; // 親
  child: Fiber | null; // 最初の子
  sibling: Fiber | null; // 次の兄弟
  alternate: Fiber | null; // 前回の画面で、同じ場所にいたFiber。なければ null
  hooks: Hook[]; // コンポーネントの状態。useState を呼んだ順に並ぶ
  moved: boolean; // 前回もいたが、DOMを動かす必要があるか
  adopted: boolean; // 今回、サーバーのDOMを拾ったか
  rest: Node | null; // 自分のDOMの子のうち、まだ拾われていない最初のもの
}

// hooks の呼び出し1回につき1つの箱。前回のFiberから引き継ぐ
type StateHook = { state: any };   // useState 用
type EffectHook = {                // useEffect 用
  deps: Deps;                      // 最後に動かしたときの deps
  cleanup: Cleanup | void;         // 最後に動かしたときに返ってきた後始末
};
export type Hook = StateHook | EffectHook;

// 動かすことになった useEffect 1回分
type EffectCall = { hook: EffectHook; run: Effect; deps: Deps };

let nextUnitOfWork: Fiber | null = null; // 次に処理するFiber。進み具合は、これ1つ

let wipRoot: Fiber | null = null; // 作業中の木の、いちばん上

let startedAt = 0;

let currentRoot: Fiber | null = null; // 今の画面の木

let changed: Fiber[] = []; // 追加か書き換えが要るFiber
let deleted: Fiber[] = []; // 消すFiber（前回の木のもの）
let effects: EffectCall[] = []; // 画面に出したあとに動かす処理
let pendingEffects: EffectCall[] = []; // 画面に出し終わって、次の回で動かす処理
let pendingDeleted: Fiber[] = []; // 画面から消えたので、後始末をするFiber

// デバッガに見せる、その瞬間の変数
export type Moment = {
  kind: "start" | "work" | "commit" | "end";
  fiber: Fiber | null;   // 今の1手で扱った Fiber
  root: Fiber;           // 作りかけの木（wipRoot）
  next: Fiber | null;    // nextUnitOfWork
  changed: Fiber[];
  deleted: Fiber[];
};

// 1手ごとに呼ぶ関数。デバッガを使わないときは null のまま
let observer: ((moment: Moment) => void) | null = null;

export function observe(fn: (moment: Moment) => void): void {
  observer = fn;
}

function notify(kind: Moment["kind"], fiber: Fiber | null): void {
  observer?.({ kind, fiber, root: wipRoot!, next: nextUnitOfWork, changed, deleted });
}

// el を画面に出す。container は描画先の要素
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  scheduleWork();
}

let hydrating = false; // サーバーのDOMを拾っている間（最初の1回）だけ true
let adopted: Fiber[] = []; // サーバーのDOMを拾ったFiber
let hydrationMismatch: Fiber | null = null; // サーバーのDOMと食い違った、最初のFiber

// container の中にあるサーバーのDOMを拾って、el の画面として引き継ぐ
export function hydrate(el: MiniElement, container: Element): void {
  hydrating = true;
  render(el, container);
}

// 最初のFiberを用意する。まだ処理は始めない
function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now();
  wipRoot = {
    type: "ROOT",
    key: null,
    index: 0,
    props: { children: [el] },
    dom: container,
    parent: null,
    child: null,
    sibling: null,
    alternate: currentRoot,
    hooks: [],
    moved: false,
    adopted: false,
    rest: hydrating ? firstChildDom(container) : null,
  };
  if (currentRoot) currentRoot.alternate = null; // 前々回の木は、もう要らない
  pendingDeleted = deleted; // 次の行で空にする前に、移しておく
  changed = [];
  deleted = [];
  effects = [];
  adopted = [];
  hydrationMismatch = null;
  nextUnitOfWork = wipRoot;
  notify("start", null);
}


// 1回に続けて作業する時間（ミリ秒）
const SLICE_MS = 5;

// 締め切りまで、Fiberを1つずつ処理する
function workLoop(): void {
  const deadline = performance.now() + SLICE_MS;
  while (nextUnitOfWork && performance.now() < deadline) {
    const fiber: Fiber = nextUnitOfWork;
    nextUnitOfWork = performUnitOfWork(fiber);
    notify("work", fiber);
  }
  if (nextUnitOfWork) {
    scheduleWork();
  } else if (wipRoot && hydrating && findMismatch(wipRoot)) {
    giveUpHydration();
  } else if (wipRoot) {
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
    commitRoot(wipRoot);
    wipRoot = null;
  }
}

// 食い違ったFiberを返す（なければ null）。DOMが余っていれば、その親を返す
function findMismatch(root: Fiber): Fiber | null {
  return hydrationMismatch ?? [root, ...adopted].find((f) => f.rest) ?? null;
}

// サーバーのDOMを引き継ぐのをあきらめ、普通の最初の描画としてやり直す
function giveUpHydration(): void {
  const { type, props } = findMismatch(wipRoot!)!;
  console.warn("サーバーの HTML と食い違ったので、全部作り直します:", type, props);
  hydrating = false;
  rerender();
}

// できあがった木を、画面に出す
function commitRoot(root: Fiber): void {
  console.log(`変更: ${changed.length} 件、削除: ${deleted.length} 件`);
  if (!currentRoot && !hydrating) clearContent(root.dom!); // 最初の描画。もとの中身を捨てる
  for (const fiber of adopted) attachEvents(fiber.dom!, fiber.props);
  for (const fiber of deleted) {
    removeChild(domParent(fiber).dom!, domChild(fiber).dom!);
    notify("commit", fiber);
  }
  for (const fiber of changed) {
    if (fiber.alternate) {
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props); // 書き換え
    }
    if (!isPlaced(fiber)) {
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextPlacedDomOnPage(fiber)); // 追加か移動
    }
    notify("commit", fiber);
  }
  changed = [];
  deleted = [];
  adopted = [];
  hydrating = false; // 次からは、普通の描画
  currentRoot = root; // 今回の木が、次の比較相手になる
  notify("end", root);
  pendingEffects = effects;
  effects = [];
  scheduleWork();
}

// 画面に出し終わった useEffect を動かす
function runEffects(): void {
  const calls = pendingEffects;
  const removed = pendingDeleted;
  pendingEffects = [];
  pendingDeleted = [];
  for (const fiber of removed) stopAllEffects(fiber);
  for (const { hook } of calls) stopEffect(hook);
  for (const call of calls) startEffect(call);
}

function startEffect({ hook, run, deps }: EffectCall): void {
  hook.deps = deps;
  hook.cleanup = run();
}

// 箱に入っている後始末を呼ぶ。なければ何もしない
function stopEffect(hook: EffectHook): void {
  hook.cleanup?.();
  hook.cleanup = undefined;
}

const channel = new MessageChannel();
let scheduled = false; // 予約が、もう列に入っているか

channel.port1.onmessage = () => {
  scheduled = false;
  runEffects(); // 次の計算を始める前に、前回の分を済ませる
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
  if (hydrating) hydrateDom(fiber);
  else prepareDom(fiber);
  reconcileChildren(fiber);
  return nextFiber(fiber);
}

// 自分のDOMを用意する。画面にあるDOMには触らず、することを changed に書いておく
function prepareDom(fiber: Fiber): void {
  if (fiber.type === "ROOT") return;
  if (typeof fiber.type === "function") return; // 関数はDOMを持たない
  if (fiber.alternate) {
    // 前回もいた。違いがあればメモ
    if (fiber.moved || propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber);
    return;
  }
  fiber.dom = createDom(fiber.type, fiber.props);
  const parent = domParent(fiber);
  if (isOffscreen(parent)) {
    appendChild(parent.dom!, fiber.dom); // 親は画面の外
  } else {
    changed.push(fiber);                        // 親は画面にある
  }
}

// DOMがまだ画面の外にあるか
function isOffscreen(fiber: Fiber): boolean {
  return fiber.type !== "ROOT" && fiber.alternate === null && !fiber.adopted;
}



let currentFiber: Fiber | null = null; // 今、関数を呼んでいるFiber
let hookIndex = 0; // その中で、次の useState が何番目か

// 子の要素の一覧。関数なら、ここで呼ぶ
function childElements(fiber: Fiber): MiniElement[] {
  if (typeof fiber.type === "function") {
    currentFiber = fiber;
    hookIndex = 0;
    return [callComponent(fiber.type, fiber.props, browserHooks)];
  }
  return fiber.props.children;
}

// 今回の呼び出しの箱を返す。初めて呼ばれたときだけ、initial で作る
function nextHook<H extends Hook>(initial: H): H {
  const hooks = currentFiber!.hooks;
  const i = hookIndex++;
  if (i === hooks.length) hooks.push(initial);
  return hooks[i] as H;
}

// useState の中身（ブラウザ用）。値を Fiber に置き、変えたら描画し直す
function useFiberState<T>(initial: T): [T, SetState<T>] {
  const hook = nextHook<StateHook>({ state: initial });
  const setState: SetState<T> = (next) => {
    hook.state = typeof next === "function"
      ? (next as (prev: T) => T)(hook.state)
      : next;
    rerender();
  };
  return [hook.state, setState];
}


// useEffect の中身（ブラウザ用）。ここでは動かさず、effects にメモする
function useFiberEffect(run: Effect, deps: Deps): void {
  const hook = nextHook<EffectHook>({ deps: undefined, cleanup: undefined });
  if (depsChanged(hook.deps, deps)) effects.push({ hook, run, deps });
}

// 動かす必要があるか。初めてか、deps がなければ、いつも動かす
function depsChanged(prev: Deps, next: Deps): boolean {
  if (!prev || !next) return true;
  return next.some((value, i) => !Object.is(value, prev[i]));
}

const browserHooks: HookImpl = { useState: useFiberState, useEffect: useFiberEffect };

// 今と同じ要素で、ROOT から描画し直す
function rerender(): void {
  const root = (wipRoot ?? currentRoot)!;
  render(root.props.children[0], root.dom as Element);
}

// 今回の子と前回の子を比べて、子のFiberを作る。いなくなった子は deleted に入れる
function reconcileChildren(parent: Fiber): void {
  const news: NewChild[] = childElements(parent).map((el) => ({ el, old: null, moved: false }));
  const olds: OldChild[] = childrenOf(parent.alternate).map((fiber) => ({ fiber, used: false }));
  matchChildren(news, olds);
  markMoved(parent, news);
  linkChildren(parent, news.map((n, i) => createFiber(n, i, parent)));
  for (const o of olds) if (!o.used) deleted.push(o.fiber);
  for (const o of olds) o.fiber.alternate = null;  // 前々回の木を切り離す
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

// 同じDOMの中で後ろに並ぶもののうち、場所が決まっている最初のDOM（なければ null）
function nextPlacedDomOnPage(fiber: Fiber): Node | null {
  for (let f = fiber; ; f = f.parent!) {
    for (let s = f.sibling; s; s = s.sibling) {
      const d = domChild(s); // 兄弟が関数なら、中のDOMを見る
      if (isPlaced(d)) return d.dom;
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

// 今回の子1つと、その相手
type NewChild = {
  el: MiniElement;     // createElement が作ったオブジェクト
  old: Fiber | null;   // 引き継ぐ前回の Fiber（null なら新しい子）
  moved: boolean;      // 引き継ぐ DOM を動かすか
};

// 前回の子1つと、引き継がれたかどうか
type OldChild = {
  fiber: Fiber;        // 前回の Fiber
  used: boolean;       // 今回の子に引き継がれたか（false なら消す）
};

// 子の Fiber を、配列にして返す
export function childrenOf(fiber: Fiber | null): Fiber[] {
  const children: Fiber[] = [];
  for (let f = fiber?.child ?? null; f; f = f.sibling) children.push(f);
  return children;
}

// 目印（key。なければ何番目か）と type が同じものどうしを、結び付ける
function matchChildren(news: NewChild[], olds: OldChild[]): void {
  const oldsByKey = new Map(olds.map((o, i) => [o.fiber.key ?? i, o] as const));
  for (const [i, n] of news.entries()) {
    const o = oldsByKey.get(n.el.key ?? i);
    if (o && !o.used && o.fiber.type === n.el.type) {
      n.old = o.fiber;
      o.used = true;
    }
  }
}

// 今回の子から Fiber を作る。前回の Fiber があれば、DOM と状態を引き継ぐ
function createFiber({ el, old, moved }: NewChild, index: number, parent: Fiber): Fiber {
  return {
    type: el.type,
    key: el.key,
    props: el.props,
    dom: old ? old.dom : null,
    parent,
    child: null,
    sibling: null,
    index,
    moved,
    alternate: old,
    hooks: old ? old.hooks : [],
    adopted: false,
    rest: null,
  };
}

// 子の Fiber を、child と sibling でつなぐ
function linkChildren(parent: Fiber, children: Fiber[]): void {
  parent.child = children[0] ?? null;
  children.forEach((f, i) => { f.sibling = children[i + 1] ?? null; });
}

// 自分より前に、「前回は自分より後ろにいた子」がいれば、動かす
function markMoved(parent: Fiber, news: NewChild[]): void {
  // 動かすと決まった関数コンポーネントの子なら、代わりに動く（関数コンポーネントはDOMを持たない）
  if (typeof parent.type === "function" && parent.moved) {
    for (const n of news) if (n.old) n.moved = true;
    return;
  }

  let maxIndex = -1; // ここまでに見た子の、前回の番号の最大
  for (const n of news) {
    if (!n.old) continue;
    if (n.old.index < maxIndex) n.moved = true;
    else maxIndex = n.old.index;
  }
}

// もう画面にあって、場所も変わらないか（DOM を持つ Fiber にだけ聞く）
function isPlaced(fiber: Fiber): boolean {
  return !isOffscreen(fiber) && !fiber.moved;
}

// ハイドレーション中の prepareDom。サーバーのDOMを拾い、拾えなければ普段どおり作る
function hydrateDom(fiber: Fiber): void {
  if (fiber.type === "ROOT") return;
  if (typeof fiber.type === "function") return;
  if (adoptDom(fiber)) return;
  prepareDom(fiber);
}

// サーバーのDOMのうち、このFiberに合うものを拾う。拾えたら true を返す
function adoptDom(fiber: Fiber): boolean {
  if (isEmptyText(fiber)) return false;
  const parent = domParent(fiber);
  const dom = parent.rest;
  if (!dom || !matchesDom(dom, fiber.type as string, fiber.props)) {
    hydrationMismatch ??= fiber;
    return false;
  }
  parent.rest = nextDom(dom);  // 次の子は、この隣から探す
  fiber.dom = dom;
  fiber.rest = firstChildDom(dom);  // 自分の子は、この中から探す
  fiber.adopted = true;
  adopted.push(fiber);
  return true;
}

// 空の文字は、HTMLに出ない。拾えないのが当然なので、食い違いに数えない
function isEmptyText(fiber: Fiber): boolean {
  return fiber.type === "TEXT_ELEMENT" && fiber.props.nodeValue === "";
}

// 消えたFiberと、その下にある全部の useEffect を後始末する
function stopAllEffects(fiber: Fiber): void {
  for (const hook of fiber.hooks) if ("cleanup" in hook) stopEffect(hook);
  for (const child of childrenOf(fiber)) stopAllEffects(child);
}
