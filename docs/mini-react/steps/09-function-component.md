# ステップ9：関数コンポーネント

## このステップでやること

第3部では、**関数コンポーネント**を作りましょう。

今は、画面の全部が `pageView` という1つの関数に入っています。これを `Count` や `Item` のような関数コンポーネントに分けて、`<Count />` と書けるようにします。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 9-1 | `childElements` | 関数が呼ばれる。画面はまだ出ない |
| 9-2 | `domParent` | 関数コンポーネントが、画面に出る |
| 9-3 | `domChild` | 関数コンポーネントが出したものを、消せる |
| 9-4 | `nextDomOnPage` の手直し | 返す要素が変わっても、正しい場所に出る |
| 9-5 | `renderToString` の手直し | サーバーでも関数コンポーネントが使える |

## `<Count />` は、何に変換されるか

minixは、大文字で始まるタグを、文字列ではなく**変数の名前**として出力します。

```tsx
// イメージ
<div id="a" />       // → createElement("div", { id: "a" })
<Count count={1} />  // → createElement(Count, { count: 1 })
```

`Count` は、呼ばれていません。関数そのものを渡しているだけです。できるのは、こういうオブジェクトです。

```ts
{ type: Count, props: { count: 1, children: [] } }
```

「この関数を、この `props` で呼んでください」という**メモ**だと思ってください。呼ぶのは、メモを受け取った `render` の仕事です。

::: info 補足：minixは変えなくていいの？
変えなくて大丈夫です。役割は、こう分かれています。

1. **minix**：`Count` という名前を、そのまま出力する
2. **JavaScript**：`Count` がどの関数を指すかを決める（普通の変数と同じ）
3. **`render`**：`Count` をいつ呼ぶかを決める

このステップで作るのは、3だけです。
:::

## 9-1：順番が来たら、関数を呼ぶ

画面を、関数として書けるようにします。`type` に関数が入ったFiberの順番が来たら、その関数を呼んで、返ってきた要素を子にします。

まず、`type` に関数も入れられるようにします。

```ts
// src/mini-react.ts
export type MiniElement = { type: string; props: Props }; // [!code --]
export type MiniElement = { type: string | Component; props: Props }; // [!code ++]
export type Component = (props: any) => MiniElement; // [!code ++]

// タグの名前・属性・子を受け取って、MiniElement を1つ返す
export function createElement(
  type: string, // タグの名前 // [!code --]
  type: string | Component, // タグの名前か、関数 // [!code ++]
  props: Record<string, any> | null, // 属性。1つもなければ null
```

`Component` は、関数コンポーネントを表す型です。「`props` を1つ受け取って、`MiniElement` を1つ返す関数」という意味です。どんな `props` を受け取るかはコンポーネントごとに違うので、引数の型は `any` にしています。

`type` は、これで2通りになりました。`"div"` のような文字列ならHTMLのタグ、`Component` なら自分で作ったコンポーネントです。

次に、画面のほうです。`pageView` は、もうほとんど関数コンポーネントです。違うのは、引数を `props` 1つにまとめて受け取ることだけです。名前も、大文字で始めます。

```ts
// ui/Page.mx
// 状態を受け取って、画面のオブジェクトを返す // [!code --]
export function pageView(state: State, actions: Actions) { // [!code --]
// 画面全体 // [!code ++]
export function Page({ state, actions }: { state: State; actions: Actions }) { // [!code ++]
```

`main.ts` では、関数を呼ぶのをやめて、関数を渡します。

```ts
// src/main.ts
import { pageView, type Actions, type State } from "../ui/Page.mx"; // [!code --]
import { Page, type Actions, type State } from "../ui/Page.mx"; // [!code ++]
import { createElement } from "./mini-react"; // [!code ++]
import { render } from "./render";
// ……
function update() {
  // ……
  render(pageView(state, actions), root); // [!code --]
  render(createElement(Page, { state, actions }), root); // [!code ++]
// ……
const state: State = {
  // ……
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`), // [!code --]
  items: Array.from({ length: 3 }, (_, i) => `項目 ${i}`), // [!code ++]
```

`main.ts` は `.mx` ではないので、`<Page … />` の代わりに `createElement` を直接書いています。意味は同じです。

最後に `render.ts` です。ひとまず、`Fiber` が `Component` も許容するようにします。

```ts
// src/render.ts
import type { MiniElement, Props } from "./mini-react"; // [!code --]
import type { Component, MiniElement, Props } from "./mini-react"; // [!code ++]

export type Fiber = {
  type: string; // タグの名前 // [!code --]
  type: string | Component; // タグの名前か、関数 // [!code ++]
```

普通のFiberの子は `props.children` に最初から入っていますが、関数の子は**呼んでみて初めて分かります**。違いは、そこだけです。自分の子を返す `childElements` を以下のように定義します。関数が返す要素は1つですが、`props.children` と同じように扱えるよう、配列に入れて返します。

```ts
// src/render.ts
// 子の要素の一覧。関数なら、ここで呼ぶ // [!code ++]
function childElements(fiber: Fiber): MiniElement[] { // [!code ++]
  if (typeof fiber.type === "function") return [fiber.type(fiber.props)]; // [!code ++]
  return fiber.props.children; // [!code ++]
} // [!code ++]
```

`reconcileChildren` を `childElements` 呼び出しに置き換えます。

```ts
// src/render.ts
// props.children と前回の子を比べて、子のFiberを作る。いなくなった子は deleted に入れる // [!code --]
// 今回の子と前回の子を比べて、子のFiberを作る。いなくなった子は deleted に入れる // [!code ++]
function reconcileChildren(fiber: Fiber): void {
  // ……
  for (const childEl of fiber.props.children) { // [!code --]
  for (const childEl of childElements(fiber)) { // [!code ++]
    const same = old !== null && old.type === childEl.type;
```

`old.type === childEl.type` は、そのままで使えます。関数どうしの `===` は「同じ関数か」を調べるので、前回も同じ場所に `Count` がいれば、同じコンポーネントと分かります。

最後に、関数コンポーネントの場合はDOMを作らないよう、`prepareDom` を変更します。DOMを持つのは実行して得られる `children` の方で、関数コンポーネント自身ではないことに注意しましょう。

```ts
// src/render.ts
function prepareDom(fiber: Fiber): void {
  if (fiber.type === "ROOT") return;
  if (typeof fiber.type === "function") return; // 関数はDOMを持たない // [!code ++]
```

`render-to-string.ts` に型のエラーが出ますが、9-5で直します。

### 動かしてみる

それでは、動かしてみましょう。

画面が、真っ白になってしまいました。Consoleを見ると、エラーが出ています。

![時計の行だけの画面と、appendChild のエラー](./img/run-09-blank.png){.run style="width:384px"}

`Page` は呼ばれて、`<div>` も返ってきました。困っているのは、その `<div>` を**どこに足すか**です。

## Fiberの木と、DOMの木がずれた

`Page` というタグはHTMLにないので、`Page` のFiberは、ずっとDOMを持ちません。

![Fiberの木では div の下に Count があり、その下に p がある。DOMの木では、div のすぐ下に p がある](./img/fiber-vs-dom.svg)

これまでは「Fiberの親」と「DOMの親」が同じでした。関数が入ると、ここがずれます。このあとの3つの節は、全部このずれの直しです。

| 探すもの | これまで | これから | 節 |
| --- | --- | --- | --- |
| 入れる先・外す元 | `parent` の `dom` | DOMを持つFiberまで**上**へ | 9-2 |
| 消すDOM | 自分の `dom` | DOMを持つFiberまで**下**へ | 9-3 |
| 入れる場所の目印 | `sibling` の `dom` | **横**を見て、なければ関数の親の横へ | 9-4 |

::: info 補足：関数ごとに、入れ物の `<div>` を1つ作ればずれないのでは？
ずれなくなりますし、実際に動きます。それでも作らないのは、DOMには「何もしない要素」がないからです。

1. `<ul>` の直下は `<li>`、`<tbody>` の直下は `<tr>`、と決まっている。
2. `flex` や `grid` が並べるのは、直下の子だけ。
3. CSSの `ul > li` が当たらなくなる。

コードをコンポーネントに分けただけで、画面が変わってしまいます。そうならないように、ずれをライブラリの側で引き受けます。
:::

## 9-2：入れる先を、上に探す

まず、作ったDOMを、正しい親に足せるようにします。親が関数なら、さらに上へたどって、DOMを持つFiberを探します。この関数を、`domParent` という名前で作ります。

`ROOT` は必ずDOMを持っているので、どこかで必ず見つかります。

```ts
// src/render.ts

// 上にたどって、最初に見つかる、DOMを持つFiber // [!code ++]
function domParent(fiber: Fiber): Fiber { // [!code ++]
  let f = fiber.parent!; // [!code ++]
  while (typeof f.type === "function") f = f.parent!; // [!code ++]
  return f; // [!code ++]
} // [!code ++]
```

これはファイルの最後に足します。使うのは3か所です。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
    removeChild(fiber.parent!.dom!, fiber.dom!); // [!code --]
    removeChild(domParent(fiber).dom!, fiber.dom!); // [!code ++]
  // ……
      insertBefore(fiber.parent!.dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加 // [!code --]
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加 // [!code ++]
// ……
function prepareDom(fiber: Fiber): void {
  // ……
  fiber.dom = createDom(fiber.type, fiber.props);
  if (isNew(fiber.parent!)) { // [!code --]
    appendChild(fiber.parent!.dom!, fiber.dom); // 親は画面の外 // [!code --]
  const parent = domParent(fiber); // [!code ++]
  if (isNew(parent)) { // [!code ++]
    appendChild(parent.dom!, fiber.dom); // 親は画面の外 // [!code ++]
  } else {
```

::: info 補足：`isNew` には、すぐ上の親を渡してはだめ？
`prepareDom` では、`isNew(fiber.parent!)` を `isNew(parent)` に変えました。`parent` は、`domParent` で見つけたFiberです。親が新しいかどうかを聞くだけなら、すぐ上の親のままでもよさそうに見えます。

ですが、それだと間違えます。`isNew` で知りたいのは「**足す先のDOM**が、もう画面にあるか」だからです。最初の表示で `<div>` を作った瞬間を見てみます。

| 聞く相手 | `dom` | `isNew` | 判断 |
| --- | --- | --- | --- |
| すぐ上の `Page` | `null` | `true` | 今すぐ足してよい（**間違い**） |
| DOMを持つ `ROOT` | `<div id="root">` | `false` | あとで足す（正しい） |

`Page` が新しいのは本当ですが、足す先ではありません。`isNew` は、**DOMを持つFiberを入れて呼び出す**必要があります。ここはちょっと変数名と役割が一致してないので、このあとハイドレーションを実装するときに直します。
:::

### 動かしてみる

もう一度、画面を開いてみます。

![count: 1、入力欄に hello、3件の一覧が出ている](./img/run-09-page.png){.run style="width:254px"}

画面が出ました！　`+1` も、「大きさ」も、入力欄も動きます。

全部できたように見えますが、関数はまだ `Page` の1つだけで、いちばん上にいます。途中に出てきたらどうなるでしょうか。

## 9-3：コンポーネントに分けて、消すDOMを下に探す

そこで、コンポーネントを画面の途中でも使ってみます。`Page` を、小さなコンポーネントに分けてみましょう。

```tsx
// ui/Page.mx（全部書き換える）
import * as MiniReact from "../src/mini-react";

// 画面に関係する値
export type State = { count: number; text: string; items: string[]; big: boolean };

// 状態を変える操作
export type Actions = {
  increment: () => void;
  setText: (text: string) => void;
  removeItem: () => void;
  toggleBig: () => void;
};

// 数の表示
function Count({ count, big }: { count: number; big: boolean }) {
  return big
    ? jsx{ <h1>count: {count}</h1> }
    : jsx{ <p>count: {count}</p> };
}

// 名前の入力欄
function NameInput({ text, setText }: { text: string; setText: (text: string) => void }) {
  return jsx{
    <p>
      <input
        value={text}
        onInput={(e: Event) => setText((e.target as HTMLInputElement).value)} />
    </p>
  };
}

// 一覧の1行
function Item({ text }: { text: string }) {
  return jsx{ <li>{text}</li> };
}

// 画面全体
export function Page({ state, actions }: { state: State; actions: Actions }) {
  return jsx{
    <div>
      <Count count={state.count} big={state.big} />
      <button onClick={actions.increment}>+1</button>
      <button onClick={actions.toggleBig}>大きさ</button>
      <button onClick={actions.removeItem}>1件消す</button>
      <NameInput text={state.text} setText={actions.setText} />
      <p>こんにちは、{state.text}</p>
      <ul>
        {state.items.map((x) => jsx{ <Item text={x} /> })}
      </ul>
    </div>
  };
}
```

`Page` が、だいぶ読みやすくなりました。

### 動かしてみる

それでは、動かしてみましょう。表示と `+1` は動きます。次に、「1件消す」を押してみます。

一覧は3件のままです。Consoleには、エラーが出ています。

![一覧は3件のままで、Consoleに removeChild のエラーが出ている](./img/run-09-remove.png){.run style="width:384px"}

`deleted` に入ったのは `Item` のFiberで、DOMを持っていません。外したいのは、その中の `<li>` です。

![Fiberの木では ul の下に Item が3つ、その下に li が1つずつある。DOMの木では ul のすぐ下に li が3つある。deleted に入った3つ目の Item には DOM がなく、domChild で下の li に下りると、外したい DOM に届く](./img/dom-child.svg)

今度は、下へたどってDOMを持つFiberを探す関数、`domChild` を作ります。

```ts
// src/render.ts

// 自分から下にたどって、最初に見つかる、DOMを持つFiber // [!code ++]
function domChild(fiber: Fiber): Fiber { // [!code ++]
  let f = fiber; // [!code ++]
  while (typeof f.type === "function") f = f.child!; // 関数が返す要素は1つなので、子も1つ // [!code ++]
  return f; // [!code ++]
} // [!code ++]
```

`deleted` に入れるときに、先に下りておきます。

```ts
// src/render.ts
function reconcileChildren(fiber: Fiber): void {
  // ……
      if (!same) deleted.push(old); // 1. 種類が違った // [!code --]
      if (!same) deleted.push(domChild(old)); // 1. 種類が違った // [!code ++]
  // ……
  for (; old; old = old.sibling) deleted.push(old); // 2. 余った // [!code --]
  for (; old; old = old.sibling) deleted.push(domChild(old)); // 2. 余った // [!code ++]
```

ページを開き直して、「1件消す」と「大きさ」を押してみます。

![1件消すと2件になる。大きさを押すと、いちばん下に大きな count: 0 が出る](./img/run-09-bottom.png){.run style="width:554px"}

「1件消す」は、ちゃんと消えました。ところが「大きさ」を押すと、`<h1>` が、いちばん下に出てしまいました。ステップ8で一度直したはずの動きです。

## 9-4：入れる場所を、コンポーネントをまたいで探す

コンポーネントが間に入っても、元の場所に入れられるようにします。直すのは、入れる場所を探す `nextDomOnPage` です。

今の `nextDomOnPage` は、`<h1>` の後ろの兄弟を探します。ところが、`<h1>` は `Count` のただ1人の子なので、兄弟がいません。

```txt
<div>
  Count
    <h1>     … ここに兄弟はいない
  <button>   … 目印にしたいのは、これ
```

DOMで見れば、`<h1>` のすぐ後ろは `<button>` です。親が関数なら、**親の兄弟**も同じDOMの中に並びます。だから、上がって続きを探します。親が普通の要素なら、その外は別の場所なので、そこで終わりです。

```ts
// src/render.ts
// 後ろの兄弟のうち、もう画面にある最初のDOM（なければ null） // [!code --]
// 同じDOMの中で後ろに並ぶもののうち、もう画面にある最初のDOM（なければ null） // [!code ++]
function nextDomOnPage(fiber: Fiber): Node | null {
  for (let f = fiber.sibling; f; f = f.sibling) { // [!code --]
    if (!isNew(f)) return f.dom; // [!code --]
  } // [!code --]
  return null; // [!code --]
  for (let f = fiber; ; f = f.parent!) { // [!code ++]
    for (let s = f.sibling; s; s = s.sibling) { // [!code ++]
      const d = domChild(s); // 兄弟が関数なら、中のDOMを見る // [!code ++]
      if (!isNew(d)) return d.dom; // [!code ++]
    } // [!code ++]
    if (typeof f.parent!.type !== "function") return null; // [!code ++]
  } // [!code ++]
}
```

ここでも、`isNew` に聞く前に `domChild` で下りています。`Count` が前回もいたからといって、その**中のDOM**まで前回からあるとは限らないからです。

### 動かしてみる

もう一度、「大きさ」を押してみます。

![大きな count: 0 が、いちばん上に出ている](./img/run-09-place.png){.run style="width:254px"}

「大きさ」を何度押しても、元の場所に出るようになりました！

### タグの中身も受け取れる

`<Section>…</Section>` のように中身を書くと、`props.children` に入って届きます。どこに置くかは、受け取ったコンポーネントが決めます。

```tsx
// 試すだけ
function Section({ title, children }: { title: string; children: any }) {
  return jsx{ <section><h2>{title}</h2>{children}</section> };
}
```

`Page` の `<ul>` を `<Section title="一覧">` で囲むと、こうなります。

![「一覧」という見出しの下に、項目が並んでいる](./img/run-09-section.png){.run style="width:254px"}

このために足すコードは、ありません。ステップ1で子を `flat()` しておいたので、`{children}` という配列も、そのまま並びます。

## 関数は、いつ呼ばれるのか

コンポーネントが動くようになったので、呼ばれ方を整理しておきます。次の3つは、別々の判断です。

| 判断 | 決め方 |
| --- | --- |
| 前回と同じコンポーネントか | `type` が同じ関数か |
| 関数を呼ぶか | 順番が来たら、いつも呼ぶ |
| DOMに触るか | 返ってきた要素が、前回と違うか |

`+1` を押すと、数と関係のない `Item` も全部呼ばれます。ただし、返ってくる `<li>` は前回と同じなので、DOMには触りません。

::: info 補足：`props` が同じでも呼ぶのは、本物のReactも同じ？
基本的には同じです。本物も、親が呼ばれたら子を呼びます。違うのは範囲です。本物は、状態が変わったコンポーネントから下だけを呼びます。`React.memo` を付けると、`props` が同じ子も飛ばせます。
:::

::: info 補足：コンポーネントの中で、コンポーネントを定義してもいい？
やめたほうがよいです。たとえば、`NameInput` を次のように `Page` の中へ移すと、1文字打つたびにフォーカスが外れます。

```tsx
// 試すだけ
export function Page({ state, actions }: { state: State; actions: Actions }) {
  function NameInput() { /* …… */ } // Page が呼ばれるたびに、新しく作られる
  // ……
}
```

原因は、前回と同じコンポーネントかどうかを、`type` で見分けていることです。

```ts
// src/render.ts の reconcileChildren の中
const same = old !== null && old.type === childEl.type;
```

`Page` が呼ばれるたびに、`NameInput` は**新しい関数**になります。すると `same` が `false` になり、「別のコンポーネントに変わった」とみなされて、DOMごと作り直されるからです。
:::

::: info 補足：コンポーネントの中で、通信したり外の変数を書き換えたりしてもいい？
やめたほうがよいです。コンポーネントを呼ぶのは、計算の途中だからです。その計算は、次のクリックが来れば捨てられて、最初からやり直しになります。つまり、**呼ばれたのに画面に出ない**ことも、何度も呼ばれることもあります。

だからコンポーネントは、「`props` を受け取って、オブジェクトを返すだけ」にしておきます。画面に出たあとで何かをしたいときのために、`useEffect` があります。ステップ13で作ります。
:::

## 9-5：`renderToString` も対応させる

最後に、サーバー側の `renderToString` でも、コンポーネントを使えるようにします。関数なら呼んで、返ってきたオブジェクトを文字列にします。

```ts
// src/render-to-string.ts
export function renderToString(el: MiniElement): string {
  if (typeof el.type === "function") { // [!code ++]
    return renderToString(el.type(el.props)); // [!code ++]
  } // [!code ++]
```

`ssr.ts` も、今の画面を出すように書き換えます。

```ts
// src/ssr.ts（全部書き換える）
// Node で実行して、画面を HTML 文字列にして表示する（ブラウザ不要）
import { Page, type Actions, type State } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";

const state: State = { count: 0, text: "", big: false, items: ["りんご", "みかん"] };
const nop = () => {};  // HTML に関数は出ないので、何もしない関数でよい
const actions: Actions = { increment: nop, setText: nop, removeItem: nop, toggleBig: nop };

console.log(renderToString(createElement(Page, { state, actions })));
```

それでは、実行してみましょう。

```sh
sh gen.sh && npx tsx src/ssr.ts
```

コンポーネントを使った画面も、HTMLになりました。

```html
<div><p>count: 0</p><button>+1</button><button>大きさ</button><button>1件消す</button><p><input value=""></p><p>こんにちは、</p><ul><li>りんご</li><li>みかん</li></ul></div>
```

こちらは3行で済みました。`render` で3か所も直したのは、**あとから一部だけを変える**ためです。文字列は1回作って終わりなので、場所を探す必要がありません。

## まだ残っていること

画面をコンポーネントに分けられるようになりました。

ただ、`state` と `actions` は `main.ts` に置いたままで、`Page` に丸ごと渡しています。`Count` の数は、`Count` が自分で持っていてほしいところです。

次は、コンポーネントに状態を持たせます。

本物のReactでいうと、`childElements` は `updateFunctionComponent`、`domParent` は `getHostParentFiber`、`nextDomOnPage` は `getHostSibling` にあたります。

次へ：[ステップ10：useState](./10-use-state)
