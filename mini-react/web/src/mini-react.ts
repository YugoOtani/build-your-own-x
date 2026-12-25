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

// 画面に反映したあとに動かす処理
export type Effect = () => void | Cleanup;
export type Deps = unknown[] | undefined; 
export type UseEffect = (run: Effect, deps?: Deps) => void;
export type Cleanup = () => void;
// hooks の中身をまとめた表。描画する側（ブラウザ用とサーバー用）が1つずつ用意する
export type HookImpl = { useState: UseState; useEffect: UseEffect };

// 今使う hooks の中身。描画する側が、関数を呼ぶ間だけ入れる
let hookImpl: HookImpl | null = null;

function currentImpl(): HookImpl {
  if (!hookImpl) throw new Error("hooks は、関数コンポーネントの中でだけ呼べます");
  return hookImpl;
}
export function useState<T>(initial: T): [T, SetState<T>] {
  return currentImpl().useState(initial);
}

export function useEffect(run: Effect, deps?: Deps): void {
  currentImpl().useEffect(run, deps);
} 

// コンポーネントを呼ぶ。その間だけ、hooks の中身を impl にする
export function callComponent(component: Component, props: Props, impl: HookImpl): MiniElement {
  hookImpl = impl;
  try {
    return component(props);
  } finally {
    hookImpl = null;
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