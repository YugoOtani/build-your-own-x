# ステップ5：Fiber化

<Overview :step="5" />

## 書けるようになること

値を変えてもう一度 `render` を呼べば、画面が変わるようになりました。書き方はこれで十分です。

ただ、2万件の一覧では、押すたびに画面が固まりました。`render` が最後まで終わるのを、ブラウザが待っているからです。

途中で一度手を止めて、ブラウザに順番を譲れればよさそうです。ところが、今の `createDom` は途中で止められません。

このステップでは、`render` の中身を**途中で止めて、あとで続きから始められる形**に書き換えます。新しい書き方は増えず、画面の動きも変わりません。実際に止めるのは、次のステップです。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 5-1 | `Fiber`、`nextUnitOfWork`、`performUnitOfWork` | 1つずつたどる。画面は空になる |
| 5-2 | `attachDom` | 画面が元どおりに出る |
| 5-3 | `step` | 手で1つずつ進める |

## なぜ、再帰は途中で止められないのか

`createDom` が `<button>` の中の文字を作っている瞬間を見てみます。

```txt
createDom(<div>)        … 2番目の子のところ
└ createDom(<button>)   … 1番目の子のところ
  └ createDom("+1")     … 今ここ
```

「どこまで進んだか」は、呼び出し中の関数のローカル変数に、ばらばらに入っています。関数から抜けると、全部消えてしまいます。

だから、続きから始めたければ、**進み具合を自分のデータとして持つ**必要があります。

Reactは、`createElement` のオブジェクト1つごとに、**Fiber**という別のオブジェクトを作り、次の行き先をたどれるように、3本のつながりを持たせました。つながったFiberの全体を、これから**Fiberの木**と呼びます。

![div・p・button のFiberが、child・sibling・parent でつながっている](./img/fiber-links.svg)

1. **`child`**：最初の子
2. **`sibling`**：次の兄弟
3. **`parent`**：親

これがあれば、「今のFiber」1つを覚えておくだけで、次の行き先が決まります。

1. 子がいれば、子へ。
2. いなければ、兄弟へ。
3. 兄弟もいなければ、親に戻って、親の兄弟へ。

動かして見てみましょう。「進む」で、Fiberを1つずつ処理します。

<FiberPlayer />

どのコマで止めても、覚えておくのは「次」の1つだけです。再帰と同じ順番で、いつでも止められるようになりました。

## 5-1：1つずつたどる

再帰の代わりに、Fiberを1つずつたどる仕組みを作ります。必要なのは、`Fiber` の型と、Fiberを1つ処理して、次に処理するFiberを返す関数 `performUnitOfWork` です。DOMを作るのは次の節に回して、まずは、たどった順番をConsoleに出すところまで進めます。

ログが2万行になると読めないので、先に一覧を3件に減らしておきます。

```ts
// src/main.ts
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`), // [!code --]
  items: Array.from({ length: 3 }, (_, i) => `項目 ${i}`), // しばらく3件にする // [!code ++]
```

では、`render.ts` を書き換えましょう。`render` は、いちばん上のFiberを1つ作って、ループを回すだけにします。

```ts
// src/render.ts
import type { MiniElement, Props } from "./mini-react";

export type Fiber = { // [!code ++]
  type: string; // タグの名前 // [!code ++]
  props: Props; // 属性と子 // [!code ++]
  dom: Node | null; // 作ったDOM。まだなら null // [!code ++]
  parent: Fiber | null; // 親 // [!code ++]
  child: Fiber | null; // 最初の子 // [!code ++]
  sibling: Fiber | null; // 次の兄弟 // [!code ++]
} // [!code ++]

let nextUnitOfWork: Fiber | null = null; // 次に処理するFiber。進み具合は、これ1つ // [!code ++]

// el を画面に出す。container は描画先の要素
export function render(el: MiniElement, container: Element): void {
  container.replaceChildren(createDom(el)); // [!code --]
  container.replaceChildren(); // [!code ++]
  nextUnitOfWork = { // [!code ++]
    type: "ROOT", // [!code ++]
    props: { children: [el] }, // [!code ++]
    dom: container, // [!code ++]
    parent: null, // [!code ++]
    child: null, // [!code ++]
    sibling: null, // [!code ++]
  }; // [!code ++]
  workLoop(); // [!code ++]
}

// 残りがなくなるまで、Fiberを1つずつ処理する // [!code ++]
function workLoop(): void { // [!code ++]
  while (nextUnitOfWork) { // [!code ++]
    nextUnitOfWork = performUnitOfWork(nextUnitOfWork); // [!code ++]
  } // [!code ++]
} // [!code ++]

// Fiberを1つ処理し、次に処理するFiberを返す // [!code ++]
function performUnitOfWork(fiber: Fiber): Fiber | null { // [!code ++]
  console.log("  ".repeat(depth(fiber)) + label(fiber)); // [!code ++]
  makeChildFibers(fiber); // [!code ++]
  return nextFiber(fiber); // [!code ++]
} // [!code ++]
```

上から順に見ていきます。

1. **`Fiber`**：`type` と `props` は、`createElement` のオブジェクトから写したものです。それに、作ったDOMと、3本のつながりを足しています。
2. **`nextUnitOfWork`**：次に処理するFiberです。`null` なら、もう残っていません。
3. **`workLoop`**：`nextUnitOfWork` を処理しては、次のものに置き換えます。
4. **`performUnitOfWork`**：Fiberを1つ処理します。子のFiberを作り、次に処理するFiberを返します。

`ROOT` は、描画先の `<div id="root">` を表すFiberです。`render` に渡されたオブジェクトを、ただ1人の子として持ちます。`render` を呼ぶたびに、この `ROOT` から順に、全部のFiberを作り直します。

::: info 補足：毎回 `ROOT` からではなく、変わったところのFiberだけを渡せばいいのでは？
`+1` で変わるのは数字1つなのに、`ROOT` から全部を作り直すのは、無駄に見えます。変わったところのFiberを `render` に渡して、その下だけを作り直せば、速くなりそうです。

それも大事な工夫で、本物のReactは行っています。ただ、解いている問題が違います。

1. **どこを更新するか**：全部か、変わったところだけか
2. **一気にやるか、区切るか**：終わるまで止まらないか、途中で譲るか

更新する場所を絞っても、その中が2万件なら、やはり固まります。ここで作っているのは2のほうです。
:::

`performUnitOfWork` の中で呼んでいる関数は、まだ作っていません。まず、子のFiberを作ってつなぐ `makeChildFibers` と、次に処理するFiberを選ぶ `nextFiber` を、ファイルの最後に足します。

```ts
// src/render.ts

// props.children から、すぐ下の子のFiberを作る // [!code ++]
function makeChildFibers(fiber: Fiber): void { // [!code ++]
  let prev: Fiber | null = null; // [!code ++]
  for (const childEl of fiber.props.children) { // [!code ++]
    const newFiber: Fiber = { // [!code ++]
      type: childEl.type, // [!code ++]
      props: childEl.props, // [!code ++]
      dom: null, // [!code ++]
      parent: fiber, // [!code ++]
      child: null, // [!code ++]
      sibling: null, // [!code ++]
    }; // [!code ++]
    if (prev === null) { // [!code ++]
      fiber.child = newFiber;   // 最初の子 // [!code ++]
    } else { // [!code ++]
      prev.sibling = newFiber;  // 2番目からは、1つ前の子の兄弟 // [!code ++]
    } // [!code ++]
    prev = newFiber; // [!code ++]
  } // [!code ++]
} // [!code ++]

// 子 → 兄弟 → 親の兄弟 → 親の親の兄弟 → … // [!code ++]
function nextFiber(fiber: Fiber): Fiber | null { // [!code ++]
  if (fiber.child) return fiber.child; // [!code ++]
  let f: Fiber | null = fiber; // [!code ++]
  while (f) { // [!code ++]
    if (f.sibling) return f.sibling; // [!code ++]
    f = f.parent; // [!code ++]
  } // [!code ++]
  return null;  // ROOT まで戻った // [!code ++]
} // [!code ++]
```

1. **`makeChildFibers`**：`props.children` を前から順に見て、1つずつFiberを作ります。親からつなぐのは最初の子だけで、2番目からは、1つ前の子の `sibling` につなぎます。`prev` は、その「1つ前の子」です。
2. **`nextFiber`**：子がいれば子、いなければ兄弟を返します。兄弟もいなければ、兄弟のいるところまで親をさかのぼります。`ROOT` まで戻っても見つからなければ `null` を返し、`workLoop` が終わります。

::: info 補足：`makeChildFibers` の `for` で、子孫が全部Fiberになるの？
`makeChildFibers` は、次のように `props.children` を全部回しています。

```ts
// src/render.ts の makeChildFibers の中
for (const childEl of fiber.props.children) {
```

そのため、ここで一気に、下のほうまでFiberになりそうに見えます。

ですが、作るのは**すぐ下の子だけ**です。`props.children` は、全部の子孫が並んだ配列ではなく、入れ子になっているからです。

```ts
// <div> の props.children
[
  { type: "p", props: { children: [ /* "count: " と "0" は、この中 */ ] } },
  { type: "button", props: { children: [ /* "+1" は、この中 */ ] } },
]
```

`<div>` を処理すると、`<p>` と `<button>` のFiberができます。`"count: "` のFiberができるのは、`<p>` の順番が来たときです。
:::

もう2つは、たどった順番をConsoleに出すための道具です。`depth` は字下げのために深さを数え、`label` はFiberを1行の文字にします。

```ts
// src/render.ts

// ログ用：深さ // [!code ++]
function depth(fiber: Fiber): number { // [!code ++]
  let d = 0; // [!code ++]
  for (let f = fiber.parent; f; f = f.parent) d++; // [!code ++]
  return d; // [!code ++]
} // [!code ++]

// ログ用：1行で表す // [!code ++]
function label(fiber: Fiber): string { // [!code ++]
  return fiber.type === "TEXT_ELEMENT" // [!code ++]
    ? JSON.stringify(fiber.props.nodeValue) // [!code ++]
    : `<${fiber.type}>`; // [!code ++]
} // [!code ++]
```

### 動かしてみる

それでは、動かしてみましょう。画面は空になりますが、ConsoleにFiberの木が出ます。

```txt
<ROOT>
  <div>
    <p>
      "count: "
      "0"
    <button>
      "+1"
    <p>
      <input>
    <p>
      "こんにちは、"
      ""
    <ul>
      <li>
        "項目 0"
      <li>
        "項目 1"
      <li>
        "項目 2"
```

再帰を使わずに、上から順にたどれました！　`""` は、まだ何も打っていない `{state.text}` の分です。

エディタに「`createDom` が使われていない」と出ますが、次の節で使います。

## 5-2：DOMを作る

順番にたどれるようになったので、今度は、たどりながらDOMを作ります。自分のDOMを作って、親のDOMに足す関数 `attachDom` を用意して、`performUnitOfWork` から呼びます。

今の `createDom` は、子のDOMも再帰で作っています。子は自分の番が来たときに作られるので、`createDom` は1つ分だけにします。

```ts
// src/render.ts
function performUnitOfWork(fiber: Fiber): Fiber | null {
  console.log("  ".repeat(depth(fiber)) + label(fiber)); // [!code --]
  attachDom(fiber); // [!code ++]
  makeChildFibers(fiber);
  return nextFiber(fiber);
}

// 自分の DOM を作り、親の DOM に渡す // [!code ++]
function attachDom(fiber: Fiber): void { // [!code ++]
  if (!fiber.dom) { // [!code ++]
    fiber.dom = createDom(fiber); // [!code ++]
  } // [!code ++]
  if (fiber.parent) { // [!code ++]
    fiber.parent.dom!.appendChild(fiber.dom); // [!code ++]
  } // [!code ++]
} // [!code ++]

// el と、その下の子を、全部DOMに変える // [!code --]
function createDom(el: MiniElement): Node { // [!code --]
  if (el.type === "TEXT_ELEMENT") { // [!code --]
    return document.createTextNode(el.props.nodeValue); // [!code --]
// Fiber1つ分のDOMだけを作る // [!code ++]
function createDom(fiber: Fiber): Node { // [!code ++]
  if (fiber.type === "TEXT_ELEMENT") { // [!code ++]
    return document.createTextNode(fiber.props.nodeValue); // [!code ++]
  }
  const dom = document.createElement(el.type); // [!code --]
  setProps(dom, el.props); // [!code --]
  for (const child of el.props.children) { // [!code --]
    dom.appendChild(createDom(child)); // [!code --]
  } // [!code --]
  const dom = document.createElement(fiber.type); // [!code ++]
  setProps(dom, fiber.props); // [!code ++]
  return dom;
}
```

親は必ず自分より先に処理されているので、`fiber.parent.dom` はもうできています。

### 動かしてみる

もう一度、画面を見てみましょう。

![count: 1、+1 ボタン、入力欄、3件の一覧が出ている](./img/run-05-same.png){.run style="width:254px"}

ステップ4と同じ画面に戻りました。`+1` で数が増え、入力欄は1文字でフォーカスが外れます。困ったところまで、ちゃんと同じです。

## 5-3：手で1つずつ進める

Fiberにしたのは、途中で止められるようにするためでした。本当に止められるのかを、確かめてみましょう。ループの代わりに、呼ぶたびに1つだけ進める関数 `step` を作ります。

先に、`render` を準備とループに分けておきます。`step` を使うときは、準備だけをしたいからです。

```ts
// src/render.ts
export function render(el: MiniElement, container: Element): void {
  startRender(el, container); // [!code ++]
  workLoop(); // [!code ++]
} // [!code ++]

// 最初のFiberを用意する。まだ処理は始めない // [!code ++]
export function startRender(el: MiniElement, container: Element): void { // [!code ++]
  container.replaceChildren();
  nextUnitOfWork = {
  // ……
    sibling: null,
  };
  workLoop(); // [!code --]
}

// 実験用：1つだけ進める // [!code ++]
export function step(): void { // [!code ++]
  if (!nextUnitOfWork) { // [!code ++]
    console.log("作業なし"); // [!code ++]
    return; // [!code ++]
  } // [!code ++]
  const fiber = nextUnitOfWork; // [!code ++]
  nextUnitOfWork = performUnitOfWork(fiber); // [!code ++]
  const next = nextUnitOfWork ? label(nextUnitOfWork) : "なし"; // [!code ++]
  console.log(`処理: ${label(fiber)}（深さ ${depth(fiber)}）→ 次: ${next}`); // [!code ++]
} // [!code ++]
```

`main.ts` では、準備だけをして、Consoleから `step()` を呼べるようにします。この変更は、あとで戻します。

```ts
// src/main.ts
import { render } from "./render"; // [!code --]
import { startRender, step } from "./render"; // [!code ++]
(window as any).step = step; // 実験用 // [!code ++]
// ……
  render(pageView(state, actions), root); // [!code --]
  startRender(pageView(state, actions), root); // [!code ++]
```

### 動かしてみる

それでは、動かしてみましょう。画面は空のままです。Consoleで `step()` を何度か呼んでみましょう。

```txt
処理: <ROOT>（深さ 0）→ 次: <div>
処理: <div>（深さ 1）→ 次: <p>
処理: <p>（深さ 2）→ 次: "count: "
処理: "count: "（深さ 3）→ 次: "0"
処理: "0"（深さ 3）→ 次: <button>
```

画面のほうは、こう変わっていきます。

![step を5回呼ぶと count: 0、7回で +1 ボタン、13回で入力欄とあいさつまで出る](./img/run-05-step.png){.run style="width:700px"}

呼ぶたびに、画面が少しずつできていきます。何分待っても、続きから始まります。途中で止められるようになりました！

ただ、止めている間は**作りかけの画面が見えています**。これは覚えておいてください。ステップ7で直します。

確かめたら、`main.ts` を元に戻します。

```ts
// src/main.ts
import { startRender, step } from "./render"; // [!code --]
(window as any).step = step; // 実験用 // [!code --]
import { render } from "./render"; // [!code ++]
// ……
  startRender(pageView(state, actions), root); // [!code --]
  render(pageView(state, actions), root); // [!code ++]
// ……
  items: Array.from({ length: 3 }, (_, i) => `項目 ${i}`), // しばらく3件にする // [!code --]
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`), // [!code ++]
```

## まだ残っていること

`render` を、いつでも止められる形にできました。

とはいえ、まだ一度も止めていません。2万件で `+1` を連打すると、ステップ4と同じように固まります。Fiberにしただけで、速くなるわけではないからです。

次は、`workLoop` に「時間が来たら手を止める」ことを教えます。

本物のReactでいうと、`Fiber` も `performUnitOfWork` も、`react-reconciler` に同じ名前であります。親を指すつながりだけは、`return` という名前です。

次へ：[ステップ6：作業ループ](./06-work-loop)
