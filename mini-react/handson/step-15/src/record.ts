// 計算の1手ごとに、木に増えた分をただのデータに写し取る
import { childrenOf, type Fiber, type Moment } from "./render";

// Fiber 1つ分の写し
export type FiberView = { id: number; name: string };

// 1手分の写し
export type Step = {
  id: number;             // 処理した Fiber の番号
  name: string;
  children: FiberView[];  // 今回作られた子の Fiber
};

export const STEPS_MESSAGE = "mini-react-steps";

let steps: Step[] = [];

// render.ts から1手ごとに呼ばれる
export function record({ kind, fiber }: Moment): void {
  if (kind === "start") steps = [];
  if (kind === "work") addStep(takeStep(fiber));
  if (kind === "end") send();
}

// 文字のように、子を持たない Fiber の手は、木が変わらないので残さない
function addStep(step: Step): void {
  if (step.children.length > 0) steps.push(step);
}

// デバッガの画面（iframe の外側）に送る
function send(): void {
  window.parent.postMessage({ type: STEPS_MESSAGE, steps }, location.origin);
}

function takeStep(fiber: Fiber): Step {
  return {
    id: idOf(fiber),
    name: nameOf(fiber),
    children: childrenOf(fiber).map(viewOf),
  };
}

function viewOf(fiber: Fiber): FiberView {
  return { id: idOf(fiber), name: nameOf(fiber) };
}

// Fiber に付けた番号。同じ Fiber なら、いつ聞いても同じ番号になる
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
  return key === null ? `<${tag}>` : `<${tag}> ${key}`;
}
