// 属性と子。属性の名前は何でもよく、children だけは必ずある
export type Props = { [key: string]: any; children: MiniElement[] };

// createElement が返すオブジェクト。タグ1つにつき、1つできる
export type MiniElement = { type: string; props: Props };

// タグの名前・属性・子を受け取って、MiniElement を1つ返す
export function createElement(
  type: string, // タグの名前
  props: Record<string, any> | null, // 属性。1つもなければ null
  ...children: any[] // 残りの引数。全部まとめて、1つの配列になる
): MiniElement {
  return {
    type,
    props: {
      ...props, // 属性を、そのまま並べる
      children: children.flat().map((child) =>
        typeof child === "object" ? child : createTextElement(child)
      ),
    },
  };
}

function createTextElement(text: string | number): MiniElement {
  return {
    type: "TEXT_ELEMENT",
    props: { nodeValue: String(text), children: [] },
  };
}
