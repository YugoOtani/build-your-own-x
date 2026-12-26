// 対象アプリの1手ごとの様子を、ただのデータに写し取る
import { childrenOf, type Fiber, type Moment } from "./render";

// Fiber 1つ分の写し
export type FiberView = {
  id: number;
  depth: number;
  name: string;        // <ul> など
  state: string;       // useState の値
  position: string;    // 前回は何番目の子だったか（key があるものだけ）
  moved: boolean;
  changed: boolean;    // changed に入っているか
  done: boolean;       // performUnitOfWork が済んだか
};

// 1手分の写し
export type Step = {
  kind: Moment["kind"];
  call: string;        // どこで何をしたか
  id: number | null;   // 今の1手で扱った Fiber
  next: string;        // nextUnitOfWork
  changed: string[];
  deleted: string[];
  fibers: FiberView[]; // 作りかけの木を、上から順に並べたもの
  html: string;        // その瞬間の画面
};

export const STEPS_MESSAGE = "mini-react-steps";

let steps: Step[] = [];
let done = new Set<Fiber>(); // 今回の計算で、処理が済んだ Fiber

// render.ts から1手ごとに呼ばれる
export function record(moment: Moment): void {
  if (moment.kind === "start") reset();
  if (moment.kind === "work") done.add(moment.fiber!);
  steps.push(takeStep(moment));
  if (moment.kind === "end") send();
}

// デバッガの画面（iframe の外側）に送る
function send(): void {
  window.parent.postMessage({ type: STEPS_MESSAGE, steps }, location.origin);
}

// 計算が最初からやり直しになったら、途中までの記録も捨てる
function reset(): void {
  steps = [];
  done = new Set();
}

function takeStep({ kind, fiber, root, next, changed, deleted }: Moment): Step {
  return {
    kind,
    call: callName(kind, fiber),
    id: fiber && idOf(fiber),
    next: next ? labelOf(next) : "null",
    changed: changed.map(labelOf),
    deleted: deleted.map(labelOf),
    fibers: viewTree(root, 0, new Set(changed)),
    html: (root.dom as Element).innerHTML,
  };
}

function callName(kind: Moment["kind"], fiber: Fiber | null): string {
  if (kind === "start") return "startRender()";
  if (kind === "work") return `performUnitOfWork( ${labelOf(fiber!)} )`;
  if (kind === "commit") return `commitRoot() の中： ${labelOf(fiber!)}`;
  return "commitRoot() の終わり";
}

// fiber と、その下にある全部の写しを、上から順に並べる
function viewTree(fiber: Fiber, depth: number, changed: Set<Fiber>): FiberView[] {
  const below = childrenOf(fiber).flatMap((child) => viewTree(child, depth + 1, changed));
  return [viewFiber(fiber, depth, changed), ...below];
}

function viewFiber(fiber: Fiber, depth: number, changed: Set<Fiber>): FiberView {
  return {
    id: idOf(fiber),
    depth,
    name: nameOf(fiber),
    state: stateOf(fiber),
    position: positionOf(fiber),
    moved: fiber.moved,
    changed: changed.has(fiber),
    done: done.has(fiber),
  };
}

// Fiber に付けた番号。同じ Fiber なら、いつ写しても同じ番号になる
const ids = new WeakMap<Fiber, number>();
let lastId = 0;

function idOf(fiber: Fiber): number {
  if (!ids.has(fiber)) ids.set(fiber, ++lastId);
  return ids.get(fiber)!;
}

function nameOf({ type, key, props }: Fiber): string {
  if (type === "ROOT") return "ROOT";
  if (type === "TEXT_ELEMENT") return `"${props.nodeValue}"`;
  const tag = typeof type === "function" ? type.name : type;
  return key === null ? `<${tag}>` : `<${tag} key="${key}">`;
}

// 一覧に出す名前。<li> だけでは区別できないので、中の文字も付ける
function labelOf(fiber: Fiber): string {
  const texts = fiber.props.children.filter((el) => el.type === "TEXT_ELEMENT");
  return [nameOf(fiber), ...texts.map((el) => el.props.nodeValue)].join(" ");
}

function stateOf(fiber: Fiber): string {
  return fiber.hooks.flatMap((hook) => ("state" in hook ? [JSON.stringify(hook.state)] : [])).join(", ");
}

function positionOf({ key, alternate }: Fiber): string {
  if (key === null) return "";
  return alternate ? `前回 ${alternate.index}番目` : "前回なし";
}
