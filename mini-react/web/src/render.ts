import { appendChild, attachEvents, clearContent, createDom, firstChildDom, insertBefore, matchesDom, nextDom, propsChanged, removeChild, updateDom } from "./dom";
import { callComponent, type Cleanup, type Component, type Deps, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react";

export type Fiber = {
  type: string | Component;
  key: string | null;
  index: number;
  props: Props;
  dom: Node | null;
  parent: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null; // 前回の画面で同じ場所にいたFiber. nullなら新しい要素
  hooks: Hook[];
  moved: boolean; // もとからあるFiberで順番が入れ替わっているかどうか
  adopted: boolean; // 今回サーバーのDOMを見つけられたか
  rest: Node | null; // 自分の DOM の子のうち、まだ拾われていない最初のもの
}

type StateHook = { state: any };
type EffectHook = { deps: Deps, cleanup: Cleanup | void };
export type Hook = StateHook | EffectHook;

type EffectCall = { hook: EffectHook; run: Effect; deps: Deps };

let nextUnitOfWork: Fiber | null = null;

let wipRoot: Fiber | null = null;

let startedAt = 0;

let currentRoot: Fiber | null = null;

// 計算中に見つけた、画面に反映すること（どちらも、DOM を持つ Fiber だけを入れる）
let changed: Fiber[] = []; // 追加か書き換えが要る Fiber（新しい木のもの）
let deleted: Fiber[] = []; // 消す Fiber（前回の木にだけあったもの）
let effects: EffectCall[] = [];
// 次の回で動かす処理: commit時にeffectを実行するとそれがuseStateだった場合に
// commit直後のworkRoot = nullで書き換えたRootを上書きしてしまう
let pendingEffects: EffectCall[] = []; 

// 画面から消えた分の
let pendingDeleted: Fiber[] = [];

// renderは準備だけなのですぐ終わる
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  scheduleWork();
}

// ハイドレーション(サーバーのDOMを拾っているか, 初回のみtrueになる)
let hydrating = false;
let adopted: Fiber[] = []; // サーバーのDOMを拾ったFiber

// containerの中にあるサーバーのDOMを拾ってelの画面に引き継ぐ
export function hydrate(el: MiniElement, container: Element): void {
  hydrating = true;
  render(el, container);
}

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
  if (currentRoot) currentRoot.alternate = null; // GCで回収されるよう前々回の木を切り離す
  // 途中で捨てた作業の分が残っていると、それまで反映してしまうので空にする
  changed = [];
  deleted = [];
  adopted = [];
  effects = [];
  hydrationMismatch = null;
  nextUnitOfWork = wipRoot;
  notify("start", wipRoot);
}

// 1回に続けて作業する時間（ミリ秒）
const SLICE_MS = 5;

function workLoop(): void {
  const deadline = performance.now() + SLICE_MS;
  while (nextUnitOfWork && performance.now() < deadline) {
    const fiber: Fiber = nextUnitOfWork;
    nextUnitOfWork = performUnitOfWork(fiber);
    notify("work", fiber);
  }
  if (nextUnitOfWork) {
    scheduleWork();
  } else if (wipRoot) {
    if (hydrating && findMismatch(wipRoot)) {
      giveUpHydration();
    } else {
      console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
      commitRoot(wipRoot);
      wipRoot = null;
    }
  }
}

function findMismatch(root: Fiber): Fiber | null {
  return hydrationMismatch ?? [root, ...adopted].find((f) => f.rest) ?? null;
}

// サーバーの DOM を引き継ぐのをあきらめ、普通の最初の描画としてやり直す
function giveUpHydration(): void {
  const { type, props } = findMismatch(wipRoot!)!;
  console.warn("サーバーの HTML と食い違ったので、全部作り直します:", type, props);
  hydrating = false;
  rerender();
}

function commitRoot(root: Fiber): void {
  console.log(`拾った: ${adopted.length} 件、変更: ${changed.length} 件、削除: ${deleted.length} 件`);
  if (!currentRoot && !hydrating) clearContent(root.dom!);
  // 拾えたイベントに対してはハンドラをつける
  for (const fiber of adopted) {
    attachEvents(fiber.dom!, fiber.props);
  }
  for (const fiber of deleted) {
    removeChild(domParent(fiber).dom!, domChild(fiber).dom!);
  }
  for (const fiber of changed) {
    if (fiber.alternate) {
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props);
    }
    if (!isPlaced(fiber)) {
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextPlacedDomOnPage(fiber));
    }
  }
  // 反映が済んだので、次の回で動かす（空にする前に移す）
  pendingEffects = effects;
  pendingDeleted = deleted;
  changed = [];
  deleted = [];
  effects = [];
  adopted = [];
  hydrating = false;
  currentRoot = root;
  notify("end", root);
  scheduleWork();
}

function runEffects() {
  const calls = pendingEffects;
  const removed = pendingDeleted;
  pendingEffects = [];
  pendingDeleted = [];
  for (const fiber of removed) stopAncestorEffects(fiber);
  for (const { hook } of calls) stopEffect(hook);
  for (const call of calls) startEffect(call);
}

function startEffect({ hook, run, deps }: EffectCall): void {
  hook.deps = deps;
  hook.cleanup = run();
}

function stopEffect(hook: EffectHook): void {
  hook.cleanup?.();
  hook.cleanup = undefined;
}

// 消えた Fiber と、その下にある全部の useEffect を後始末する
function stopAncestorEffects(fiber: Fiber): void {
  for (const hook of fiber.hooks) if ("cleanup" in hook) stopEffect(hook);
  for (const child of childrenOf(fiber)) stopAncestorEffects(child);
}

// 後ろの兄弟のうち、もう画面にある最初の DOM（なければ null）
// たとえばpの子に関数コンポーネントfと通常のFiber n がある場合、
// nと兄弟になるのはfではなくfの子になる
// 内側のfor文のdomChildはnからfを探している
// 外側のfor文はfからnを探している
function nextPlacedDomOnPage(fiber: Fiber): Node | null {
  for (let f = fiber; ; f = f.parent!) {
    for (let s = f.sibling; s; s = s.sibling) {
      const d = domChild(s); // 兄弟が関数コンポーネントなら、中の DOM を見る
      if (isPlaced(d)) return d.dom;
    }
    // 親が関数コンポーネントなら、親の後ろの兄弟も同じ DOM の親に並ぶので、上ってさがす
    if (typeof f.parent!.type !== "function") return null;
  }
}

const channel = new MessageChannel();
let scheduled = false;

channel.port1.onmessage = () => {
  scheduled = false;
  runEffects(); // 前回のeffectを反映させる
  workLoop();
}

function scheduleWork(): void {
  if (scheduled) return;
  scheduled = true;
  channel.port2.postMessage(null);
}

// Fiberを1つ処理し、次に処理するFiberを返す
function performUnitOfWork(fiber: Fiber): Fiber | null {
  if (hydrating) hydrateDom(fiber);
  else prepareDom(fiber);
  makeChildFibers(fiber);
  return nextFiber(fiber);
}

// 今関数(コンポーネント)を呼んでいる Fiber
let currentFiber: Fiber | null = null;

let hookIndex = 0;

function childElements(fiber: Fiber): MiniElement[] {
  // 関数コンポーネントの場合は呼び出して初めて子が確定する
  if (typeof fiber.type === "function") {
    currentFiber = fiber;
    hookIndex = 0;
    return [callComponent(fiber.type, fiber.props, browserHooks)];
  }
  return fiber.props.children;
}

// 今回の呼び出しに対応する入れ物を返す。初めて呼ばれたときだけ、initial を入れて作る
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

function useFiberEffect(run: Effect, deps: Deps): void {
  const hook = nextHook<EffectHook>({ deps: undefined, cleanup: undefined });
  if (depsChanged(hook.deps, deps)) effects.push({ hook, run, deps});
}

// 動かす必要があるか。どちらかが undefined なら（初めて、または deps なし）、いつも動かす
function depsChanged(prev: Deps, next: Deps): boolean {
  if (!prev || !next) return true;
  return next.some((value, i) => !Object.is(value, prev[i]));
}

const browserHooks: HookImpl = { useState: useFiberState, useEffect: useFiberEffect};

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

// 今回の子1つ分の行
type NewChild = {
  el: MiniElement;     // 今回の要素
  old: Fiber | null;   // 引き継ぐ前回の Fiber（null なら新しい子）
  moved: boolean;      // 引き継ぐ DOM を動かすか
};

// 前回の子1つ分の行
type OldChild = {
  fiber: Fiber;        // 前回の Fiber
  used: boolean;       // 今回の子に引き継がれたか（false なら消す）
};

// 子の Fiber を作る
function makeChildFibers(parent: Fiber): void {
  const news: NewChild[] = childElements(parent).map((el) => ({ el, old: null, moved: false }));
  const olds: OldChild[] = childrenOf(parent.alternate).map((fiber) => ({ fiber, used: false }));

  matchChildren(news, olds);
  markMoved(parent, news);

  linkChildren(parent, news.map((n, i) => createFiber(n, i, parent)));
  for (const o of olds) if (!o.used) deleted.push(o.fiber);
  for (const o of olds) o.fiber.alternate = null;  // 前々回の木を切り離す
}

// 自分より前に、「前回自分より後ろにいた子」がいれば、動かす
function markMoved(parent: Fiber, news: NewChild[]): void {
  // 親が関数コンポーネントでmovedなら子もmoved
  // 子を展開してから調べる方法もあるが、Fiberを上から少しずつ処理する思想に合わないのでやらない
  const parentMoved = typeof parent.type === "function" && parent.moved;
  if (parentMoved) {
    for (const n of news) {
      if (n.old) n.moved = true;
    }
    return;
  }

  let maxIndex = -1;
  for (const n of news) {
    if (n.old) {
      if (n.old.index < maxIndex) {
        n.moved = true;
      } else {
        maxIndex = n.old.index
      }
    }
  }
}

// keyと type が同じものどうしを結び付ける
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

// 子の Fiber を、配列にして返す
export function childrenOf(fiber: Fiber | null): Fiber[] {
  const children: Fiber[] = [];
  for (let f = fiber?.child ?? null; f; f = f.sibling) children.push(f);
  return children;
}

// 子の Fiber を、child と sibling でつなぐ
function linkChildren(parent: Fiber, children: Fiber[]): void {
  parent.child = children[0] ?? null;
  children.forEach((f, i) => { f.sibling = children[i + 1] ?? null; });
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
    // movedなものはpropsと同時に、commit時に位置も変更する
    if (fiber.moved || propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber);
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

// ハイドレーション中の prepareDom。サーバーの DOM を拾い、拾えなければ普段どおり作る
function hydrateDom(fiber: Fiber): void {
  if (fiber.type === "ROOT") return;
  if (typeof fiber.type === "function") return; // Component: DOMを持たない
  if (adoptDom(fiber)) return;
  prepareDom(fiber);
}

let hydrationMismatch: Fiber | null = null; // サーバーのDOMと食い違った最初のFiber

// サーバーの DOM のうち、この Fiber に合うものを拾う。拾えたら true を返す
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

function isEmptyText(fiber: Fiber): boolean {
  return fiber.type === "TEXT_ELEMENT" && fiber.props.nodeValue === "";
}

// 今回初めて出てきた Fiber か（ROOT のコンテナは、いつも画面にある）
function isNew(fiber: Fiber): boolean {
  return fiber.type !== "ROOT" && fiber.alternate === null && !fiber.adopted;
}

// もう画面にあって、場所も変わらない Fiber か（DOM を持つ Fiber にだけ聞く）
function isPlaced(fiber: Fiber): boolean {
  return !isNew(fiber) && !fiber.moved;
}

// デバッガ用 ------------------------------------------------
// デバッガへの知らせ。fiber は、start と end では ROOT、work では今処理した Fiber
export type Moment = { kind: "start" | "work" | "end"; fiber: Fiber };

// 知らせを受け取る関数。デバッガを使わないときは null のまま
let observer: ((moment: Moment) => void) | null = null;

export function observe(fn: (moment: Moment) => void): void {
  observer = fn;
}

function notify(kind: Moment["kind"], fiber: Fiber): void {
  observer?.({ kind, fiber });
}
