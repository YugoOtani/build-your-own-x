# ステップ15：Fiberデバッガ

## 作るもの

mini-reactは、ステップ14で完成しました。

せっかく自作したのに、動かすのがサンプルアプリだけでは、もったいないですよね。そこで、ライブラリに少しだけ手を入れて、**Fiberの木が育っていく様子を観察できるアプリケーション**を作りましょう。画面も、もちろんmini-reactで書きます。

![Fiberデバッガの画面。左に対象アプリ、右にFiberの木がある。濃い青の ul の下に、薄い青の Item が3つできている](./img/debugger.png)

左のアプリでボタンを押すと、その1回の描画が記録されて、右で再生できます。濃い青が今 `performUnitOfWork` に渡されたFiber、薄い青がその結果できたFiberです。この図は、`<ul>` を処理して、`<Item>` のFiberが3つできたところです。

次の順に作ります。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 15-1 | `observe`、`notify` | 計算が1手進むたびに、外で知らせを受け取れる |
| 15-2 | `record.ts` | 1手で木に増えた分を、あとから見られる形で残せる |
| 15-3 | `iframe` と `postMessage` | 記録を、デバッガの画面に送れる |
| 15-4 | `layout.ts` と `Tree` | 好きな手まで育った木を描ける |
| 15-5 | `Player` | 木が育っていく様子を再生できる |

## 1手で何が起きるのか

作り始める前に、何を見る道具なのかをはっきりさせておきます。この資料では、`performUnitOfWork` を1回呼ぶことを「1手」と呼びます。

**1手で作られるのは、処理したFiberの子です。** `<ul>` を処理すると、子の `<Item>` のFiberが3つまとめてできます。`<ul>` 自身は、もっと前の `<section>` の手で、もう作られています。

**木の形は、今回渡されたオブジェクトだけで決まります。** 前回がどんな並びでも、`ぶどう、みかん、りんご` と渡されれば、その順のFiberができます。`moved` などの印は、できたFiberに付くメモです。使うのはcommitのときだけで、木の形には関わりません。

だから、このデバッガでは木の形だけを見ることにします。前回と何が変わったかは扱いません。

## 準備：見られる側のアプリ

観察するには、Fiberの木が小さいほうが見やすいです。専用のアプリを2つ用意しましょう。

```tsx
// ui/Target.mx（新しく作る）
import * as MiniReact from "../src/mini-react";
import { useState, type Component } from "../src/mini-react";

// 数を増やすだけのアプリ
function Counter() {
  const [count, setCount] = useState(0);
  return jsx{
    <section>
      <p>count: {count}</p>
      <button onClick={() => setCount((c) => c + 1)}>+1</button>
    </section>
  };
}

function Item({ text }: { text: string }) {
  return jsx{ <li>{text}</li> };
}

// 並べ替えのアプリ
function List() {
  const [items, setItems] = useState(["りんご", "みかん", "ぶどう"]);
  const [next, setNext] = useState(1);
  const add = () => {
    setItems((xs) => [`項目 ${next}`, ...xs]);
    setNext((n) => n + 1);
  };
  return jsx{
    <section>
      <button onClick={() => setItems((xs) => [...xs].reverse())}>逆順</button>
      <button onClick={add}>足す</button>
      <button onClick={() => setItems((xs) => xs.slice(1))}>消す</button>
      <ul>
        {items.map((x) => jsx{ <Item key={x} text={x} /> })}
      </ul>
    </section>
  };
}

// URL の最後の部分と、アプリの対応表
export const targets: { [name: string]: Component } = { counter: Counter, list: List };
```

次に、これを画面に出すファイルを作ります。どちらのアプリを出すかは、URLで選びます。

```ts
// src/target.ts（新しく作る）
import { targets } from "../ui/Target.mx";
import { createElement } from "./mini-react";
import { render } from "./render";

const name = location.pathname.split("/").pop()!; // "/target/list" → "list"

render(createElement(targets[name], null), document.getElementById("root")!);
```

このファイルを読み込むHTMLも用意します。

```html
<!-- target.html（新しく作る） -->
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>対象アプリ</title>
    <style>
      body { font: 14px/1.6 "Segoe UI", "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", sans-serif; }
      button { font: inherit; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/target.ts"></script>
  </body>
</html>
```

サーバーに、`/target/` と `/debug/` で始まるURLを足します。どちらも、サーバーでは描かずに、HTMLをそのまま返します。

```ts
// server.ts
const server = createServer((req, res) => { // [!code --]
// サーバーでは描かず、HTML をそのまま返すページ // [!code ++]
const STATIC_PAGES = [ // [!code ++]
  { prefix: "/debug/", file: "debug.html" }, // [!code ++]
  { prefix: "/target/", file: "target.html" }, // [!code ++]
]; // [!code ++]

async function sendStatic(url: string, file: string, res: ServerResponse): Promise<void> { // [!code ++]
  const html = await vite.transformIndexHtml(url, readFileSync(file, "utf8")); // [!code ++]
  res.setHeader("Content-Type", "text/html; charset=utf-8"); // [!code ++]
  res.end(html); // [!code ++]
} // [!code ++]

const server = createServer((req, res) => { // [!code ++]
  // JS などは Vite が返す。Vite が知らない URL だけが、2つ目の関数に来る
  vite.middlewares(req, res, () => {
    sendPage(req.url!, res).catch((e) => { // [!code --]
    const page = STATIC_PAGES.find(({ prefix }) => req.url!.startsWith(prefix)); // [!code ++]
    const sent = page ? sendStatic(req.url!, page.file, res) : sendPage(req.url!, res); // [!code ++]
    sent.catch((e) => { // [!code ++]
```

`npm run dev` を動かし直して、`http://localhost:5173/target/list` が動けば、準備完了です。

![りんご、みかん、ぶどうの一覧が、逆順を押すと、ぶどう、みかん、りんごになる](./img/run-15-list.png){.run style="width:514px"}

## 15-1：1手ごとに知らせてもらう

木が育つ途中を見たいのですが、画面に出るのはcommitが終わってからです。途中の木は、どこにあるのでしょうか。

`render.ts` の変数の中です。`wipRoot` から下は、`performUnitOfWork` を1回呼ぶたびに、もう育っています。外から見えないだけなので、1手進んだところで知らせてもらいましょう。

普通のデバッガは、止まってほしい場所の命令を書き換えて、そこで止めます。ここでは自分のライブラリなので、その場所に関数の呼び出しを直接書けます。

### 知らせる仕組みを作る

まず、知らせの中身を `Moment` という型にします。どの場面の知らせかを表す `kind` と、そのときのFiberです。

```ts
// src/render.ts
let pendingDeleted: Fiber[] = []; // 画面から消えたので、後始末をするFiber

// デバッガへの知らせ。fiber は、start と end では ROOT、work では今処理した Fiber // [!code ++]
export type Moment = { kind: "start" | "work" | "end"; fiber: Fiber }; // [!code ++]
```

次に、関数を2つ作ります。知らせを受け取りたい側が登録に使う `observe` と、`render.ts` の中から1手進むたびに呼ぶ `notify` です。

```ts
// src/render.ts
export type Moment = { kind: "start" | "work" | "end"; fiber: Fiber };

// 知らせを受け取る関数。デバッガを使わないときは null のまま // [!code ++]
let observer: ((moment: Moment) => void) | null = null; // [!code ++]

export function observe(fn: (moment: Moment) => void): void { // [!code ++]
  observer = fn; // [!code ++]
} // [!code ++]

function notify(kind: Moment["kind"], fiber: Fiber): void { // [!code ++]
  observer?.({ kind, fiber }); // [!code ++]
} // [!code ++]
```

`render.ts` は、デバッガのことを何も知りません。「1手進んだ」と言うだけです。`observe` を呼ばなければ `observer` は `null` のままなので、いつものページの動きも変わりません。

### 知らせる場所に書く

知らせるのは、計算の始まり、1手ごと、commitの終わりの3か所です。

```ts
// src/render.ts
function startRender(el: MiniElement, container: Element): void {
  // ……
  nextUnitOfWork = wipRoot;
  notify("start", wipRoot); // [!code ++]
}
// ……
function workLoop(): void {
  // ……
    nextUnitOfWork = performUnitOfWork(nextUnitOfWork); // [!code --]
    const fiber: Fiber = nextUnitOfWork; // [!code ++]
    nextUnitOfWork = performUnitOfWork(fiber); // [!code ++]
    notify("work", fiber); // [!code ++]
  }
// ……
function commitRoot(root: Fiber): void {
  // ……
  currentRoot = root; // 今回の木が、次の比較相手になる
  notify("end", root); // [!code ++]
```

`performUnitOfWork` を呼ぶと、`nextUnitOfWork` は次のFiberに変わってしまいます。どのFiberを処理したのかを知らせたいので、呼ぶ前に `fiber` に取っておきます。

受け取った側が木をたどれるように、`childrenOf` も `export` しておきます。

```ts
// src/render.ts
function childrenOf(fiber: Fiber | null): Fiber[] { // [!code --]
export function childrenOf(fiber: Fiber | null): Fiber[] { // [!code ++]
```

### 動かしてみる

それでは、1手ごとの木を全部ためて、最後に見てみましょう。木の大きさが分かるように、Fiberの数を数えます。`target.ts` を、一時的にこう変えます。

```ts
// src/target.ts（全部書き換える）
import { targets } from "../ui/Target.mx";
import { createElement } from "./mini-react";
import { childrenOf, observe, render, type Fiber } from "./render";

const name = location.pathname.split("/").pop()!;

// 木にある Fiber の数
const count = (fiber: Fiber): number => 1 + childrenOf(fiber).reduce((sum, child) => sum + count(child), 0);

let root: Fiber;
const trees: Fiber[] = []; // 1手ごとの木をためる
const seen: number[] = []; // その場で数えた数

observe(({ kind, fiber }) => {
  if (kind === "start") root = fiber;
  trees.push(root);
  seen.push(count(root));
  if (kind !== "end") return;
  console.log("その場で数えた:", seen.join(" "));
  console.log("後から数えた:  ", trees.map(count).join(" "));
});

render(createElement(targets[name], null), document.getElementById("root")!);
```

`http://localhost:5173/target/counter` を開くと、Consoleにこう出ます。

```txt
その場で数えた: 1 2 3 5 7 7 7 8 8 8
後から数えた:   8 8 8 8 8 8 8 8 8 8
```

上の行では、1つだった木が8つまで育っています。途中が見えました！

では、下の行はどうでしょうか。同じ木をためたはずなのに、全部8です。あとから見ると、**どの手も完成した木**になっています。

## 15-2：増えた分だけを写す

全部8になるのは、ためたのが木そのものではなく、木への**参照**だからです。

![trees の10個の要素が、全部同じ1つの ROOT を指している](./img/debugger-refs.svg)

`trees` の10個は、全部同じ `ROOT` を指しています。`ROOT` は1つしかなく、計算が進むと、その下に子が増えていきます。だから、あとで見たいなら、その場で別のデータに写しておく必要があります。

### 何を写すかを決める

1手ごとに、木を丸ごと写す方法もあります。でも、1手で増えるのは、処理したFiberの子だけでした。それなら、**増えた分だけ**を残せば足ります。

```txt
1手目   ROOT       → <List>
2手目   <List>     → <section>
3手目   <section>  → <button>、<button>、<button>、<ul>
```

「3手目が終わったときの木」が見たければ、1手目から3手目までを順に積み重ねれば組み立てられます。

ただ、積み重ねるには、3手目で処理した `<section>` と、2手目で作られた `<section>` が、同じFiberだと分からなければいけません。本物のFiberなら `===` で比べられますが、写しにすると名前しか残りません。`<button>` は3つもあります。

そこで、Fiberに番号を付けて、写しにも書いておきます。Fiber 1つ分の写しが `FiberView`、1手分の写しが `Step` です。

```ts
// src/record.ts（新しく作る）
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
```

### 知らせを受け取って、ためる

次に、`observe` に登録する関数 `record` を作ります。1手ごとに `takeStep` で写しを作り、`steps` にためます。`takeStep` は、このすぐあとに作ります。

`start` が届いたら、`steps` を空にします。計算の途中で `setState` が呼ばれると、描画は最初からやり直しになります（7-3）。そのたびに `start` が届くので、途中で捨てられた分は混ざりません。

```ts
// src/record.ts

let steps: Step[] = []; // [!code ++]

// render.ts から1手ごとに呼ばれる // [!code ++]
export function record({ kind, fiber }: Moment): void { // [!code ++]
  if (kind === "start") steps = []; // [!code ++]
  if (kind === "work") addStep(takeStep(fiber)); // [!code ++]
  if (kind === "end") print(); // [!code ++]
} // [!code ++]
```

`addStep` は、子のあるFiberの手だけを残します。文字のFiberには子がないので、処理しても木は変わりません。残さないでおくと、残った手では必ず木が育ちます。

```ts
// src/record.ts
// 文字のように、子を持たない Fiber の手は、木が変わらないので残さない // [!code ++]
function addStep(step: Step): void { // [!code ++]
  if (step.children.length > 0) steps.push(step); // [!code ++]
} // [!code ++]
```

`end` が届いたら、`print` で、たまった手をConsoleに出します。

```ts
// src/record.ts
// 1手を1行にして、Consoleに出す // [!code ++]
function print(): void { // [!code ++]
  const lines = steps.map(({ name, children }) => `${name} → ${children.map((child) => child.name).join("、")}`); // [!code ++]
  console.log(lines.join("\n")); // [!code ++]
} // [!code ++]
```

### 1手分を写す

`takeStep` は、処理したFiberと、その子を写します。

```ts
// src/record.ts

function takeStep(fiber: Fiber): Step { // [!code ++]
  return { // [!code ++]
    id: idOf(fiber), // [!code ++]
    name: nameOf(fiber), // [!code ++]
    children: childrenOf(fiber).map(viewOf), // [!code ++]
  }; // [!code ++]
} // [!code ++]

function viewOf(fiber: Fiber): FiberView { // [!code ++]
  return { id: idOf(fiber), name: nameOf(fiber) }; // [!code ++]
} // [!code ++]
```

`performUnitOfWork` が終わったところで呼ばれるので、`childrenOf(fiber)` には、今作られたばかりの子が並んでいます。

写しに入れる番号は、`idOf` で付けます。初めて会ったFiberには新しい番号を付け、2回目からは同じ番号を返します。

```ts
// src/record.ts

// Fiber に付けた番号。同じ Fiber なら、いつ聞いても同じ番号になる // [!code ++]
const ids = new WeakMap<Fiber, number>(); // [!code ++]
let lastId = 0; // [!code ++]

function idOf(fiber: Fiber): number { // [!code ++]
  if (!ids.has(fiber)) ids.set(fiber, ++lastId); // [!code ++]
  return ids.get(fiber)!; // [!code ++]
} // [!code ++]
```

番号を `Fiber` の型に足しても動きますが、それだと、デバッガのための情報がmini-reactの側に入り込みます。`WeakMap` に置けば、`record.ts` の中だけで済みます。普通の `Map` にしないのは、使い終わったFiberをつかみ続けて、描画のたびに古い木がメモリに残ってしまうからです。

最後に、画面に出す名前を作る `nameOf` です。`key` があれば、`<Item> ぶどう` のように後ろに付けて、見分けられるようにします。

```ts
// src/record.ts

function nameOf({ type, key, props }: Fiber): string { // [!code ++]
  if (type === "ROOT") return "ROOT"; // [!code ++]
  if (type === "TEXT_ELEMENT") return `"${props.nodeValue}"`; // [!code ++]
  const tag = typeof type === "function" ? type.name : type; // [!code ++]
  return key === null ? `<${tag}>` : `<${tag}> ${key}`; // [!code ++]
} // [!code ++]
```

### 動かしてみる

それでは、`target.ts` を、`record` を渡すだけの形に書き直して動かしてみましょう。

```ts
// src/target.ts（全部書き換える）
import { targets } from "../ui/Target.mx";
import { createElement } from "./mini-react";
import { record } from "./record";
import { observe, render } from "./render";

const name = location.pathname.split("/").pop()!; // "/target/list" → "list"

observe(record);
render(createElement(targets[name], null), document.getElementById("root")!);
```

`/target/list` を開いて「逆順」を押すと、2つ目の記録がこう出ます。

```txt
ROOT → <List>
<List> → <section>
<section> → <button>、<button>、<button>、<ul>
<button> → "逆順"
<button> → "足す"
<button> → "消す"
<ul> → <Item> ぶどう、<Item> みかん、<Item> りんご
<Item> ぶどう → <li>
<li> → "ぶどう"
（みかん、りんごも同じ）
```

左が処理したFiber、右がそこからできたFiberです。計算が終わったあとに出しているのに、1手ずつきちんと残っています！

文字だけだと木の形が見えないので、図にしましょう。ただ、その前に、どこに描くかを決める必要があります。

## 15-3：別の画面に送る

デバッガの画面も、mini-reactの `render` で描きます。対象アプリの隣に、そのまま描けばよさそうですが、**同じページには置けません**。

1. **対象アプリが消える**：`render.ts` の `currentRoot` は1つしかありません。2回目の `render` は1回目の続きだと思われて、前のアプリを消してしまいます。
2. **記録が終わらなくなる**：デバッガ自身の描画も `notify` で届きます。記録が届く、描画する、それがまた記録される、とくり返します。

そこで、対象アプリを `iframe` に入れます。`iframe` の中は別のページなので、`render.ts` がもう一度読み込まれて、変数も別に作られます。間は `postMessage` でつなぎます。

![debug のページと、iframe の中の target のページが、それぞれ render.ts を持ち、記録だけを送る](./img/debugger-frames.svg)

普通のデバッガが、対象とは別のプロセスで動くのと同じ形です。

### 記録を送る

まず、送る側です。`record.ts` で、Consoleに出していた `print` をやめて、`iframe` の外側のページへ送る `send` に替えます。

```ts
// src/record.ts
let steps: Step[] = []; // [!code --]
export const STEPS_MESSAGE = "mini-react-steps"; // [!code ++]

let steps: Step[] = []; // [!code ++]
// ……
export function record({ kind, fiber }: Moment): void {
  // ……
  if (kind === "end") print(); // [!code --]
  if (kind === "end") send(); // [!code ++]
}
// ……
// 1手を1行にして、Consoleに出す // [!code --]
function print(): void { // [!code --]
  const lines = steps.map(({ name, children }) => `${name} → ${children.map((child) => child.name).join("、")}`); // [!code --]
  console.log(lines.join("\n")); // [!code --]
} // [!code --]
// デバッガの画面（iframe の外側）に送る // [!code ++]
function send(): void { // [!code ++]
  window.parent.postMessage({ type: STEPS_MESSAGE, steps }, location.origin); // [!code ++]
} // [!code ++]
```

`postMessage` は、渡したデータを複製して相手に届けます。関数やDOMは複製できないので、本物のFiberを送ろうとするとエラーになります。写しを文字と数だけにしておいたのが、ここで効いています。

### 記録を受け取る

次は、受け取る側の画面です。入口の `debug.ts` は、今までの `main.ts` と同じ形です。

```ts
// src/debug.ts（新しく作る）
import { DebugPage } from "../ui/Debugger.mx";
import { createElement } from "./mini-react";
import { render } from "./render";

render(createElement(DebugPage, { path: location.pathname }), document.getElementById("root")!);
```

画面の中身は、`Debugger.mx` に書いていきます。まず、届いた記録を状態に入れる `useSteps` を作ります。

```tsx
// ui/Debugger.mx（新しく作る）
import * as MiniReact from "../src/mini-react";
import { useEffect, useState } from "../src/mini-react";
import { STEPS_MESSAGE, type Step } from "../src/record";
import { findRoute, Link, usePath, type Params, type Route } from "../src/router";

// 対象アプリから届いた記録と、今見ている手
function useSteps() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [t, setT] = useState(0);
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== STEPS_MESSAGE) return;
      setSteps(e.data.steps);
      setT(0);
    };
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
  }, []);
  return { steps, t, setT };
}
```

1. **`steps` と `t`**：届いた記録の全部と、今見ているのが何番目の手かです。配列の番号なので、`0` から数えます。
2. **`receive`**：記録が届いたときに動く関数です。`message` は、ほかのページやブラウザの拡張機能からも届くことがあります。送り主の `origin` と、合図の `type` を確かめてから使います。
3. **`return`**：コンポーネントが消えたときの後始末です。ステップ13で作った仕組みが、ここで役に立ちます。

次に、画面を作ります。左に対象アプリの `iframe`、右に記録を置きます。まずは、届いた記録を1手1行で並べるだけにしておきましょう。

```tsx
// ui/Debugger.mx

// 記録を、1手1行で並べる // [!code ++]
function Viewer({ steps }: { steps: Step[] }) { // [!code ++]
  return jsx{ // [!code ++]
    <section className="inside"> // [!code ++]
      {steps.map(({ name, children }) => jsx{ <p>{name} → {children.map((child) => child.name).join("、")}</p> })} // [!code ++]
    </section> // [!code ++]
  }; // [!code ++]
} // [!code ++]

function Debugger({ params }: { params: Params }) { // [!code ++]
  const { steps } = useSteps(); // [!code ++]
  return jsx{ // [!code ++]
    <div className="panes"> // [!code ++]
      <section className="app"> // [!code ++]
        <iframe src={`/target/${params.demo}`}></iframe> // [!code ++]
      </section> // [!code ++]
      {steps.length > 0 ? jsx{ <Viewer steps={steps} /> } : ""} // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`params.demo` には、URLの最後の部分が入ります。`/debug/list` を開けば `"list"` なので、`iframe` は `/target/list` を開きます。

その `params` を取り出すところは、ステップ14で作ったルーターを、そのまま使います。

```tsx
// ui/Debugger.mx

function NotFound() { // [!code ++]
  return jsx{ <p>ページが見つかりません</p> }; // [!code ++]
} // [!code ++]

const routes: Route[] = [{ pattern: "/debug/:demo", page: Debugger }]; // [!code ++]

export function DebugPage({ path }: { path: string }) { // [!code ++]
  const current = usePath(path); // [!code ++]
  const { page: Current, params } = findRoute(routes, current) ?? { page: NotFound, params: {} }; // [!code ++]
  return jsx{ // [!code ++]
    <div> // [!code ++]
      <nav> // [!code ++]
        <Link to="/debug/counter">カウンター</Link> <Link to="/debug/list">並べ替え</Link> // [!code ++]
      </nav> // [!code ++]
      <Current key={current} params={params} /> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`Current` に `key` を付けているのは、アプリを切り替えたときに、前のアプリの記録を残さないためです。

最後に、`debug.html` を用意します。ほとんどがCSSなので、写すだけで大丈夫です。

::: details debug.html
```html
<!-- debug.html（新しく作る） -->
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>Fiberデバッガ</title>
    <style>
      body { margin: 0; padding: 20px 24px; background: #eef1f4; color: #17202a;
             font: 14px/1.6 "Segoe UI", "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", sans-serif; }
      nav { display: flex; gap: 16px; margin-bottom: 16px; font-weight: bold; }
      .panes { display: flex; gap: 16px; }
      .app { flex: 0 0 260px; }
      .inside { flex: 1; min-width: 0; min-height: 500px; }
      .app, .inside { padding: 16px; background: #fff; border: 1px solid #cfd6dd; border-radius: 8px; }
      iframe { box-sizing: border-box; width: 100%; height: 260px; border: 2px dashed #a9b4bf; border-radius: 6px; }
      button { min-width: 64px; height: 40px; border: 1px solid #17202a; border-radius: 6px; background: #fff; color: #17202a; font: inherit; }
      .player { display: flex; gap: 6px; align-items: center; }
      .player input { flex: 1; margin-left: 10px; accent-color: #1d56c4; }
      .legend { display: flex; gap: 18px; margin: 12px 0; font-size: 13px; }
      .legend i { display: inline-block; box-sizing: border-box; width: 14px; height: 10px; border: 2px solid #1d56c4; border-radius: 2px; }
      .legend .now { background: #1d56c4; }
      .legend .fresh { background: #d8e5ff; }
      .scroll { overflow-x: auto; }
      .tree { position: relative; margin: 0 auto; }
      .line { position: absolute; background: #8794a1; }
      .line.fresh { background: #1d56c4; }
      .node { position: absolute; box-sizing: border-box; width: 104px; height: 36px; border: 2px solid #a9b4bf; border-radius: 6px;
              background: #fff; line-height: 32px; text-align: center; white-space: nowrap; overflow: hidden; }
      .node.fresh { border-color: #1d56c4; background: #d8e5ff; }
      .node.now { border-color: #1d56c4; background: #1d56c4; color: #fff; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/debug.ts"></script>
  </body>
</html>
```
:::

### 動かしてみる

それでは、`http://localhost:5173/debug/list` を開いて、左のアプリで「逆順」を押してみましょう。

![左に対象アプリ、右に ROOT → List から始まる13行の記録が並ぶ](./img/run-15-names.png){.run style="width:700px"}

さっきConsoleに出ていた記録が、右に並びました！　デバッガ自身の描画は、混ざっていません。

## 15-4：木を描く

記録がデバッガの画面に届いたので、これを木の形に描きます。

### 場所の決め方を考える

今見ている手を `t` とします。`t` までにできた木は、最初の手から `t` までの間に作られたFiberの集まりです。Fiberごとに「何番目の手で作られたか」が分かっていれば、それが `t` 以下のものを出すだけで済みます。

では、画面のどこに置けばよいでしょうか。今あるFiberだけで決めると、子が増えるたびに真ん中がずれて、前からあるFiberまで動いてしまいます。

ここで、記録は最後の手までそろってから届くことを使います。**先に完成した木で場所を決めてしまい、まだ作られていないものは隠しておく**ことができます。場所は、次の2つで決めます。

1. 子のないFiberに、左から順に列を1つずつ渡す
2. 子のあるFiberは、左端の子と右端の子の真ん中に置く

![子のない Fiber に左から 0、1、2 と列が付き、親は左端と右端の子の真ん中の列に置かれる](./img/debugger-layout.svg)

### 場所を決める `layout` を作る

まず、木に置いたFiber 1つ分の型を決めます。

```ts
// src/layout.ts（新しく作る）
// 記録から木を組み立て直し、ノードの場所を決める
import type { FiberView, Step } from "./record";

export type TreeNode = {
  view: FiberView;
  born: number;             // 何手目で作られたか（ROOT は最初からいるので -1）
  depth: number;            // 上から何段目か
  x: number;                // 左から何列目か
  parent: TreeNode | null;
};
```

`born` が「何番目の手で作られたか」、`depth` と `x` が置く場所です。`parent` は、親と線でつなぐときに使います。

次に、記録を受け取って、この `TreeNode` を並べて返す関数 `layout` を作ります。

```ts
// src/layout.ts

export function layout(steps: Step[]): TreeNode[] { // [!code ++]
  const [root] = steps; // [!code ++]
  const indexById = new Map(steps.map((step, i) => [step.id, i])); // [!code ++]
  const nodes: TreeNode[] = []; // [!code ++]
  let columns = 0; // 使った列の数 // [!code ++]

  // view を木に置き、その下も全部置く // [!code ++]
  const place = (view: FiberView, born: number, depth: number, parent: TreeNode | null): TreeNode => { // [!code ++]
    const node: TreeNode = { view, born, depth, x: 0, parent }; // [!code ++]
    nodes.push(node); // [!code ++]
    const i = indexById.get(view.id); // [!code ++]
    const children = i === undefined ? [] : steps[i].children.map((child) => place(child, i, depth + 1, node)); // [!code ++]
    node.x = children.length > 0 ? middle(children) : columns++; // [!code ++]
    return node; // [!code ++]
  }; // [!code ++]

  place({ id: root.id, name: root.name }, -1, 0, null); // [!code ++]
  return nodes; // [!code ++]
} // [!code ++]

// 子の、左端と右端の真ん中 // [!code ++]
function middle(children: TreeNode[]): number { // [!code ++]
  return (children[0].x + children[children.length - 1].x) / 2; // [!code ++]
} // [!code ++]
```

1. **`indexById`**：「この番号のFiberは、何番目の手で処理されたか」を引く `Map` です。
2. **`place`**：Fiberを1つ木に置き、その下も全部置きます。置いたFiberの番号で `indexById` を引くと、そのFiberを処理した手が分かります。その手の `children` が子なので、1段下に続けて置いていきます。
3. **`node.x`**：子を全部置き終わってから決めます。子があれば真ん中、なければ新しい列を1つ使います。

15-2で付けた番号が、ここで親と子をつないでいます。

### 木を画面に出す

場所が決まれば、あとは並べるだけです。ここからは画面のコンポーネントなので、要点だけ説明します。

まず、Fiber 1つ分の箱を出す `NodeBox` と、親とつなぐ線の場所を決める `lineStyles` です。

```tsx
// ui/Debugger.mx
import { useEffect, useState } from "../src/mini-react";
import { layout, type TreeNode } from "../src/layout"; // [!code ++]
import { STEPS_MESSAGE, type Step } from "../src/record";
import { findRoute, Link, usePath, type Params, type Route } from "../src/router";

const COLUMN = 116; // 1列の幅 // [!code ++]
const ROW = 60;     // 1段の高さ // [!code ++]

// 親の下から子の上までを、縦・横・縦の3本でつなぐ // [!code ++]
function lineStyles({ x, depth, parent }: TreeNode): string[] { // [!code ++]
  if (!parent) return []; // [!code ++]
  const from = parent.x * COLUMN + 51; // [!code ++]
  const to = x * COLUMN + 51; // [!code ++]
  const bottom = parent.depth * ROW + 36; // [!code ++]
  return [ // [!code ++]
    `left: ${from}px; top: ${bottom}px; width: 2px; height: 12px`, // [!code ++]
    `left: ${Math.min(from, to)}px; top: ${bottom + 11}px; width: ${Math.abs(to - from) + 2}px; height: 2px`, // [!code ++]
    `left: ${to}px; top: ${bottom + 11}px; width: 2px; height: ${depth * ROW - bottom - 11}px`, // [!code ++]
  ]; // [!code ++]
} // [!code ++]

function NodeBox({ node, name }: { node: TreeNode; name: string }) { // [!code ++]
  return jsx{ // [!code ++]
    <div className={name} style={`left: ${node.x * COLUMN}px; top: ${node.depth * ROW}px`}> // [!code ++]
      {node.view.name} // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている手
function useSteps() {
```

線は、細い `<div>` を縦・横・縦の3本つないで描いています。mini-reactは `document.createElement` でDOMを作るので、SVGの要素は作れないからです。

次に、`t` までにできた木を出す `Tree` です。

```tsx
// ui/Debugger.mx
// t 手目までに作られた Fiber の木 // [!code ++]
function Tree({ steps, t }: { steps: Step[]; t: number }) { // [!code ++]
  const nodes = layout(steps); // [!code ++]
  const shown = nodes.filter((node) => node.born <= t); // [!code ++]
  const width = (Math.max(...nodes.map((node) => node.x)) + 1) * COLUMN; // [!code ++]
  const height = (Math.max(...nodes.map((node) => node.depth)) + 1) * ROW; // [!code ++]
  const linesOf = (node: TreeNode) => lineStyles(node).map((style) => jsx{ // [!code ++]
    <div className={node.born === t ? "line fresh" : "line"} style={style}></div> // [!code ++]
  }); // [!code ++]
  const nameOf = ({ view, born }: TreeNode) => view.id === steps[t].id ? "node now" : born === t ? "node fresh" : "node"; // [!code ++]
  return jsx{ // [!code ++]
    <div className="scroll"> // [!code ++]
      <div className="tree" style={`width: ${width}px; height: ${height}px`}> // [!code ++]
        {shown.flatMap(linesOf)} // [!code ++]
        {shown.map((node) => jsx{ <NodeBox key={node.view.id} node={node} name={nameOf(node)} /> })} // [!code ++]
      </div> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている手
function useSteps() {
```

1. **`shown`**：`born` が `t` 以下のものだけを出します。まだ作られていないFiberは、ここで隠れます。
2. **`width` と `height`**：`shown` ではなく、全部の `nodes` から決めています。木が育っても、大きさと場所が変わらないようにするためです。
3. **`nameOf`**：今処理したFiberなら `now`、今回作られたFiberなら `fresh` というクラス名を付けて、色を変えます。

最後に、`Viewer` で、1行ずつ並べていたところを `Tree` に替えます。「次へ」のボタンも置いて、`t` を進められるようにします。

```tsx
// ui/Debugger.mx
// 記録を、1手1行で並べる // [!code --]
function Viewer({ steps }: { steps: Step[] }) { // [!code --]
// 記録の t 手目を見せる // [!code ++]
function Viewer({ steps, t, setT }: { steps: Step[]; t: number; setT: (next: (t: number) => number) => void }) { // [!code ++]
  return jsx{
    <section className="inside">
      {steps.map(({ name, children }) => jsx{ <p>{name} → {children.map((child) => child.name).join("、")}</p> })} // [!code --]
      <button onClick={() => setT((x) => Math.min(x + 1, steps.length - 1))}>次へ</button> // [!code ++]
      <div className="legend"> // [!code ++]
        <span><i className="now"></i> 今処理したFiber</span> // [!code ++]
        <span><i className="fresh"></i> 今回作られたFiber</span> // [!code ++]
      </div> // [!code ++]
      <Tree steps={steps} t={t} /> // [!code ++]
    </section>
// ……
function Debugger({ params }: { params: Params }) {
  const { steps } = useSteps(); // [!code --]
  const { steps, t, setT } = useSteps(); // [!code ++]
  // ……
      {steps.length > 0 ? jsx{ <Viewer steps={steps} /> } : ""} // [!code --]
      {steps.length > 0 ? jsx{ <Viewer steps={steps} t={t} setT={setT} /> } : ""} // [!code ++]
```

### 動かしてみる

それでは、`/debug/list` で「逆順」を押して、「次へ」を押していきましょう。

![section を処理して、button が3つと ul ができたところ。残りの場所は空いている](./img/run-15-before.png){.run style="width:700px"}

木が育ちました！　`<section>` を処理すると、`<button>` が3つと `<ul>` ができます。まだ作られていないFiberの場所は空けてあるので、前からあるFiberは動きません。

順番にも注目してみてください。`<section>` の子は4つまとめてできますが、そのあとは、1つ目の `<button>` の下を終えてから、2つ目に進みます。ステップ5で作った `nextFiber` の「子 → 兄弟 → 親の兄弟」が、そのまま見えています。

::: info 補足：`ぶどう` は前から画面にあるのに、「今回作られた」になるの？
なります。薄い青は「画面に新しく増えたもの」ではなく、「この手でできたFiber」です。Fiberの木は描画のたびに上から作り直すので、前から画面にある `ぶどう` も、Fiberは毎回新しく作られます。使い回しているのは、DOMと状態のほうです。
:::

最後まで見るには、「次へ」を12回押すことになります。少し大変なので、自動で進むようにしましょう。

## 15-5：再生する

「次へ」のボタンを、再生バー `Player` に替えます。まず、手で動かす操作をまとめます。「前へ」と「次へ」のボタンに、好きなところへ飛べるつまみを付けます。

```tsx
// ui/Debugger.mx
// 再生バー // [!code ++]
function Player({ t, last, setT }: { t: number; last: number; setT: (next: (t: number) => number) => void }) { // [!code ++]
  const go = (to: number) => { // [!code ++]
    setT(() => Math.max(0, Math.min(to, last))); // [!code ++]
  }; // [!code ++]
  return jsx{ // [!code ++]
    <div className="player"> // [!code ++]
      <button onClick={() => go(t - 1)}>前へ</button> // [!code ++]
      <button onClick={() => go(t + 1)}>次へ</button> // [!code ++]
      <input type="range" min="0" max={String(last)} value={String(t)} // [!code ++]
        onInput={(e: Event) => go(Number((e.target as HTMLInputElement).value))} /> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている手
function useSteps() {
```

どの操作も、行き先を決めて `go` を呼ぶだけです。`go` は、行き先が `0` から `last` までに収まるようにしてから、`t` を変えます。

ここに、再生と停止を足します。再生中かどうかを `playing` という状態に持ち、`useEffect` のタイマーで `t` を進めます。

```tsx
// ui/Debugger.mx
function Player({ t, last, setT }: { t: number; last: number; setT: (next: (t: number) => number) => void }) {
  const [playing, setPlaying] = useState(false); // [!code ++]
  const running = playing && t < last; // [!code ++]
  useEffect(() => { // [!code ++]
    if (!running) return; // [!code ++]
    const id = setInterval(() => setT((x) => Math.min(x + 1, last)), 700); // [!code ++]
    return () => clearInterval(id); // [!code ++]
  }, [running, last]); // [!code ++]
  const go = (to: number) => {
    setPlaying(false); // [!code ++]
    setT(() => Math.max(0, Math.min(to, last)));
  };
  const toggle = () => { // [!code ++]
    if (t === last) setT(() => 0); // [!code ++]
    setPlaying(!running); // [!code ++]
  }; // [!code ++]
  return jsx{
    <div className="player">
      <button onClick={() => go(t - 1)}>前へ</button>
      <button onClick={() => go(t + 1)}>次へ</button>
      <button onClick={toggle}>{running ? "止める" : "再生"}</button> // [!code ++]
```

1. **`running`**：本当に進んでいるかどうかです。最後の手まで来たら `false` になるので、そこで自動的に止まります。
2. **`useEffect`**：`running` が `true` になったらタイマーを始め、`false` になったら後始末で止めます。ステップ13の `Timer` と同じ形です。
3. **`go`**：手で動かしたときは、再生を止めます。止めないと、動かしたそばからタイマーに進められてしまいます。
4. **`toggle`**：再生と停止を切り替えます。最後まで見終わっていたら、最初の手に戻ってから始めます。

`Viewer` の「次へ」のボタンを、`Player` に置き換えます。

```tsx
// ui/Debugger.mx
function Viewer({ steps, t, setT }: { steps: Step[]; t: number; setT: (next: (t: number) => number) => void }) {
  // ……
      <button onClick={() => setT((x) => Math.min(x + 1, steps.length - 1))}>次へ</button> // [!code --]
      <Player t={t} last={steps.length - 1} setT={setT} /> // [!code ++]
```

### 動かしてみる

それでは、「逆順」を押してから、「再生」を押してみましょう。

![最後まで再生したところ。いちばん下の「りんご」の文字まで、全部のFiberがそろっている](./img/run-15-play.png){.run style="width:700px"}

`ROOT` から枝が伸びていって、木が完成しました！　つまみを動かせば、好きな手に戻れます。

「足す」や「消す」も試してみてください。どの操作でも、木は `ROOT` から作り直されています。

::: info 補足：計算の途中なのに、どうして画面に出せるの？
ステップ7で、画面が変わるのはcommitのときだけにしました。それは、デバッガでも同じです。`t` が変わるたびに、デバッガは自分の計算からcommitまでを1回やり切っています。対象アプリの「計算の途中」は、デバッガにとっては、もう届いた配列の一部です。だから、好きなところを出せますし、前の手にも戻れます。
:::

## できあがり

どのFiberを処理すると、どのFiberができるのかを、1手ずつ観察できるようになりました！　見られる側も見る側も、自分で作ったライブラリで動いています。

まだ見られないものもあります。改造してみるのも、おもしろいと思います。

1. **commitと `useEffect`**：記録しているのは計算だけです。`commitRoot` と `runEffects` にも `notify` を足せば、続きを記録できます。
2. **途中で捨てられた計算**：`start` のたびに記録を空にしているので、残りません。
3. **前回との違い**：`alternate` と `moved` を一緒に写せば、DOMを動かす、書き換えるといった印も付けられます。
4. **タイマーのあるアプリ**：描画のたびに新しい記録が届いて、見ている手が最初に戻ります。記録を止めるボタンがあるとよさそうです。

本物のReactには、React DevToolsがあります。本体が決まった名前の入口を探して知らせる、という形は `observer` と同じです。ただし、知らせが来るのはcommitごとです。`performUnitOfWork` の1手ずつが見えるのは、自分で作ったからこそです。

次へ：[付録：JSX変換器 minix](./minix)
