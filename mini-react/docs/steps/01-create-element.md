# ステップ1：createElement

<Overview :step="1" />

## 書けるようになること

[JSXとminix](./00-jsx)で説明したとおり、JSXから `createElement` 呼び出しへの変換には、用意されたminixを使います。`<h1>Hello</h1>` と書けば、`createElement("h1", null, "Hello")` に書き換わるところまでは、もうできています。

ただ、呼び出される側の `createElement` は、まだどこにもありません。これを作ると、`jsx{ }` と書くだけで、画面の形を表すオブジェクトが手に入ります。画面には、まだ何も出ません。

ここで作るオブジェクトを、この先の全部のステップが受け取って使います。

次の順に作ります。

| 節 | 作るところ | 書けるようになるもの |
| --- | --- | --- |
| 1-1 | `createElement` | `<h1 id="a">…</h1>` |
| 1-2 | `createTextElement` | `Hello`、`{1 + 2}` |
| 1-3 | `createElement` の手直し | `{items.map(…)}` |

まず、`createElement` がどう呼ばれるのかを、実際の変換結果で確かめましょう。

## 変換された結果を見る

試しに、小さな画面を書いてみます。

```tsx
// ui/playground.mx（新しく作る）
import * as MiniReact from "../src/mini-react";

const el = jsx{
  <div id="app">
    <h1>Hello</h1>
    <p>count: {1}</p>
  </div>
};
```

1行目の `MiniReact` は、これから作るライブラリです。`src/mini-react.ts` が公開しているもの全部に、`MiniReact` という名前を付けて読み込んでいます。ファイルは、まだありません。

minixは、タグを `MiniReact.createElement(…)` という呼び出しに変換します。`createElement` の実装は `mini-react` の中にあります。そのため、`jsx{ }` を使うファイルには、いつもこの1行を書きます。

::: info 補足：Reactでは、こんな `import` を書いた覚えがない
今のReactでは、コンポーネントのファイルにこの1行がなくても動きます。変換するときに、必要な `import` も自動で足されるからです。

以前は、Reactでも同じように書いていました。JSXが `React.createElement(…)` に変換されていたので、どのファイルにも `import React from "react"` が必要でした。
:::

では、変換してみましょう。

```sh
sh gen.sh
```

`ui/playground.mx.ts` ができています。中身はこうです（見やすく改行しています）。

```ts
// ui/playground.mx.ts の一部
const el = MiniReact.createElement("div", { "id": "app" },
  MiniReact.createElement("h1", null, "Hello"),
  MiniReact.createElement("p", null, "count: ", 1));
```

タグの中のタグは、引数の中の `createElement` になりました。内側から先に呼ばれるので、外側の `createElement` が呼ばれるときには、子はもうオブジェクトになっています。

渡ってくるのは、順に、タグの名前、属性、残りが子です。

## 作るオブジェクトの形

では、何を返せばよいでしょうか。

いきなりDOMを作ってもよさそうですが、それではブラウザのないサーバーで使えません。Reactと同じように、**画面の形を表す、ただのオブジェクト**を返します。

```ts
{ type: "div", props: { id: "app", children: [ /* 子も同じ形 */ ] } }
```

`type` がタグの名前、`props` が属性です。子は `props.children` に入れます。

## 1-1：オブジェクトを返す

まず、`src/mini-react.ts` に、`createElement` を作ります。タグの名前・属性・子を受け取って、今決めた形のオブジェクトを返す関数です。返すオブジェクトの型も、一緒に決めておきます。

```ts
// src/mini-react.ts（新しく作る）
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
      children: children, // その隣に、子の配列を置く
    },
  };
}
```

上から順に見ていきます。

1. **`MiniElement`**：`createElement` が返すオブジェクトの型です。`<h1>` なら、`type` に `"h1"`、`props` に属性と子が入ります。
2. **`Props`**：その `props` の型です。`id` や `className` など、どんな名前の属性が来るかは分からないので、`[key: string]: any` で何でも受け取れるようにします。`children` だけは、必ずあります。
3. **`createElement`**：受け取ったものを、`MiniElement` の形に並べ直して返します。`<h1>` のように属性がないと `props` は `null` ですが、`...null` は何も並べないだけなので、そのままで大丈夫です。

`Props` の `children` は、`MiniElement` の配列です。`MiniElement` の中に `Props` があり、その中にまた `MiniElement` がある。タグの入れ子が、そのまま型になっています。

### 動かしてみる

これで、`createElement` を呼べるようになりました。それでは、実行してみましょう。返ってきたオブジェクトを見られるように、`playground.mx` の最後に1行足します。

```tsx
// ui/playground.mx
import * as MiniReact from "../src/mini-react";

const el = jsx{
  <div id="app">
    <h1>Hello</h1>
    <p>count: {1}</p>
  </div>
};

console.log(JSON.stringify(el, null, 2)); // [!code ++]
```

変換してから、Node.jsで動かします。

```sh
sh gen.sh && npx tsx ui/playground.mx.ts
```

結果はこうなります（見やすく改行を詰めています）。

```json
{
  "type": "div",
  "props": {
    "id": "app",
    "children": [
      { "type": "h1", "props": { "children": ["Hello"] } },
      { "type": "p", "props": { "children": ["count: ", 1] } }
    ]
  }
}
```

書いたタグが、入れ子のままオブジェクトになりました！　`count: {1}` の子が2つに分かれているのは、`{ }` で区切られるごとに別の引数になるからです。

## 1-2：文字の子も、同じ形にそろえる

これでも使えますが、1つ気になることがあります。`children` に、`MiniElement` と文字列と数値が混ざっています（引数が `any[]` なので、型エラーにはなりません）。

これから、このオブジェクトの中を順にたどる処理をいくつも書くのに、そのたびに「子は文字列？　数値？　それとも要素？」と調べるのは面倒です。文字列や数値も、`MiniElement` に変えてしまいましょう。そのための関数 `createTextElement` を作ります。

```ts
// src/mini-react.ts

function createTextElement(text: string | number): MiniElement { // [!code ++]
  return { // [!code ++]
    type: "TEXT_ELEMENT", // [!code ++]
    props: { nodeValue: String(text), children: [] }, // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

これはファイルの最後に足します。`type` には、本物のタグと重ならない名前 `"TEXT_ELEMENT"` を入れ、文字は `nodeValue` という属性に入れておきます。

次は `createElement` です。受け取った子をそのまま並べていたのを、オブジェクトでない子（文字列と数値）だけ、`createTextElement` で `MiniElement` に置き換えるようにします。

```ts
// src/mini-react.ts
export function createElement(
  // ……
): MiniElement {
  return {
    type,
    props: {
      ...props, // 属性を、そのまま並べる
      children: children, // その隣に、子の配列を置く // [!code --]
      children: children.map((child) => // [!code ++]
        typeof child === "object" ? child : createTextElement(child) // [!code ++]
      ), // [!code ++]
    },
  };
```

子がオブジェクトの場合に変換しないのは、もう `MiniElement` になっているからです。JSXが、`createElement` のネストに変換されていたことを思い出してください。子のタグの `createElement` が先に呼ばれて、その結果が渡ってきています。

これで、どの子を見ても `{ type, props }` の形になりました。

![createElement が返すオブジェクト。div の下に h1 と p、その下に文字の子がある](./img/element-tree.svg)

::: info 補足：本物のReactも、文字をオブジェクトに変えるの？
文字まで `MiniElement` に変えたのは、この先のコードを短くするためでした。

本物の `createElement` は変えません。`children` には、文字列が文字列のまま入っています。
:::

## 1-3：配列で渡された子を、1列に並べる

`createElement` には、もう1つ足りないところがあります。子が、配列で渡されたときです。一覧のある画面を書いて、確かめてみましょう。この画面は、この先のステップでも使います。

```tsx
// ui/App.mx（新しく作る）
import * as MiniReact from "../src/mini-react";

const items = ["りんご", "みかん"];

export const app = jsx{
  <div id="app">
    <h1 className="title">Hello minix</h1>
    <ul>
      {items.map((x) => jsx{ <li>{x}</li> })}
    </ul>
  </div>
};
```

Reactでもおなじみの書き方です。それでは、できたオブジェクトを表示してみましょう。

```sh
sh gen.sh && npx tsx -e 'import { app } from "./ui/App.mx.ts"; console.log(JSON.stringify(app.props.children[1], null, 2))'
```

長いので形だけ書くと、`<ul>` の `children` はこうなっています。

```txt
[ [ li, li ] ]
```

配列が二重になっています。`<li>` が2つ並んでほしいので、文字を `MiniElement` に変える前に、`flat` で配列の中の配列を開きます。

```ts
// src/mini-react.ts
export function createElement(
  // ……
): MiniElement {
  // ……
      children: children.map((child) => // [!code --]
      children: children.flat().map((child) => // [!code ++]
        typeof child === "object" ? child : createTextElement(child)
      ),
```

もう一度表示すると、1列に並びました。

```txt
[ li, li ]
```

::: info 補足：なんで配列が二重になっていたの？
`<ul>` の変換結果を、簡単に書くとこうなっています。

```ts
// イメージ
createElement("ul", null, items.map(…));
//                        └ [li, li]
```

1. `map` は配列を返します。これが**1つの引数**として渡ります。
2. `createElement` は、残りの引数を `...children` で配列にまとめます。引数は1つなので、`[ 引数 ]` になります。
3. その引数が、もともと `[li, li]` という配列でした。だから `[ [li, li] ]` です。

`<li>` を2つ直接書いたときは、引数も2つに分かれるので、`[li, li]` になります。

1-2で足した判定に引っかからないのは、配列も `typeof` で調べると `"object"` だからです。「もう `MiniElement` になっている」と見なされて、そのまま通ってしまいます。
:::

## できあがり

これで `createElement` ができました。`jsx{ }` と書けば、画面の形を表すオブジェクトが手に入ります。

とはいえ、ただのオブジェクトなので、画面には何も出ません。次は、これを目に見えるものに変えます。

本物のReactでいうと、`createElement` は `react` に入っている関数です。`<div>` などの変換は、ReactではなくBabelやTypeScriptの仕事です。

次へ：[ステップ2：renderToString](./02-render-to-string)
