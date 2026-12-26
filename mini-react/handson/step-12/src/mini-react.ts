// 属性と子。属性の名前は何でもよく、children だけは必ずある
export type Props = { [key: string]: any; children: MiniElement[] };

// createElement が返すオブジェクト。タグ1つにつき、1つできる
export type MiniElement = {
  type: string | Component;
  key: string | null; // 兄弟の中での目印。なければ null
  props: Props;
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

// タグの名前・属性・子を受け取って、MiniElement を1つ返す
export function createElement(
  type: string | Component, // タグの名前か、関数
  props: Record<string, any> | null, // 属性。1つもなければ null
  ...children: any[] // 残りの引数。全部まとめて、1つの配列になる
): MiniElement {
  const { key, ...rest } = props ?? {}; // key だけを抜き取る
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
