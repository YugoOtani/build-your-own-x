export type Props = { [key: string]: any; children: MiniElement[] };
export type MiniElement = { type: string; props: Props };

export function createElement(
  type: string,
  props: Record<string, any> | null,
  ...children: any[]
): MiniElement {
  return {
    type,
    props: {
      ...props,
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

// TypeScript に「どんなタグ名でもOK」と教える型定義
declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}