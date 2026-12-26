// 記録から木を組み立て直し、ノードの場所を決める
import type { FiberView, Step } from "./record";

export type TreeNode = {
  view: FiberView;
  born: number;             // 何手目で作られたか（ROOT は最初からいるので -1）
  depth: number;            // 上から何段目か
  x: number;                // 左から何列目か
  parent: TreeNode | null;
};

export function layout(steps: Step[]): TreeNode[] {
  const [root] = steps;
  const indexById = new Map(steps.map((step, i) => [step.id, i]));
  const nodes: TreeNode[] = [];
  let columns = 0; // 使った列の数

  // view を木に置き、その下も全部置く
  const place = (view: FiberView, born: number, depth: number, parent: TreeNode | null): TreeNode => {
    const node: TreeNode = { view, born, depth, x: 0, parent };
    nodes.push(node);
    const i = indexById.get(view.id);
    const children = i === undefined ? [] : steps[i].children.map((child) => place(child, i, depth + 1, node));
    node.x = children.length > 0 ? middle(children) : columns++;
    return node;
  };

  place({ id: root.id, name: root.name }, -1, 0, null);
  return nodes;
}

// 子の、左端と右端の真ん中
function middle(children: TreeNode[]): number {
  return (children[0].x + children[children.length - 1].x) / 2;
}
