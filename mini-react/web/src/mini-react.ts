export type Props = { [key: string]: any; children: MiniElement[] };
export type MiniElement = { 
  type: string | Component; 
  key: string | null;
  props: Props 
};
export type Component = (props: any) => MiniElement;

// 次の値か、「今の値を受け取って次の値を返す関数」を渡す
export type SetState<T> = (next: T | ((prev: T) => T)) => void;
export type UseState = <T>(initial: T) => [T, SetState<T>];

// 今使う useState の中身。描画する側が、関数を呼ぶ間だけ入れる
let useStateImpl: UseState | null = null;

export function useState<T>(initial: T): [T, SetState<T>] {
  if (!useStateImpl) throw new Error("useState は、関数コンポーネントの中でだけ呼べます");
  return useStateImpl(initial);
}

// コンポーネントを呼ぶ。その間だけ、useState の中身を impl にする
export function callComponent(component: Component, props: Props, impl: UseState): MiniElement {
  useStateImpl = impl;
  try {
    return component(props);
  } finally {
    useStateImpl = null;
  }
}
export function createElement(
  type: string | Component,
  props: Record<string, any> | null,
  ...children: any[]
): MiniElement {
  const { key, ...rest } = props ?? {};
  return {
    type,
    key: key === undefined ? null : String(key),
    props: {
      ...rest,
      children: children.flat().map((child) =>
        typeof child === "object" ? child : createTextElement(child)
      ),
    },
  };
}

function createTextElement(text: string | number): MiniElement {
  return {
    type: "TEXT_ELEMENT",
    key: null,
    props: { nodeValue: String(text), children: [] },
  };
}

// TypeScript に「どんなタグ名でもOK」と教える型定義
declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}