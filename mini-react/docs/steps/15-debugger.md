# ステップ15：Fiberデバッガ

## 作るもの

mini-reactは、ステップ14で完成しました。

せっかく自作したのに、動かすのがサンプルアプリだけでは、もったいないですよね。そこで、ライブラリに少しだけ手を入れて、**Fiberが変わっていく様子を観察できるアプリケーション**を作りましょう。画面も、もちろんmini-reactで書きます。

![Fiberデバッガの画面。左に対象アプリ、右に1手の前と後の変数とFiberの木が並ぶ](./img/debugger.png)

左のアプリを操作すると、そのときの計算の様子が右に出ます。右の2列は、1手の前と後です。この図は、`<ul>` を処理して、その下に3つのFiberができたところです。

1手ずつ見るといっても、動いているのを途中で止めるわけではありません。**全部記録しておいて、あとから再生**します。前の手に戻れますし、`workLoop` の動きも変えなくて済みます。

次の順に作ります。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 15-1 | `observe`、`notify` | 計算の途中の変数を、外から見られる |
| 15-2 | `record.ts` | 1手ごとの様子を、あとから見返せる |
| 15-3 | `iframe` と `postMessage` | 記録を、自分で作った画面に出せる |
| 15-4 | `BeforeAfter` | 1手で変わったところが、ひと目で分かる |
| 15-5 | `Player` | 記録を、動画のように再生できる |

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

## 15-1：覗き窓を開ける

まず、計算の途中の変数を、外から見られるようにします。

`nextUnitOfWork` も `changed` も、`render.ts` の中だけの変数です。画面が変わるのはcommitのあとですが、**値そのものは1手ごとに変わっています**。変わった直後に、外へ知らせればよいだけです。

知らせる中身を、`Moment` という型にまとめます。その瞬間の変数を、1つのオブジェクトにしたものです。

```ts
// src/render.ts
let pendingDeleted: Fiber[] = []; // 画面から消えたので、後始末をするFiber

// デバッガに見せる、その瞬間の変数 // [!code ++]
export type Moment = { // [!code ++]
  kind: "start" | "work" | "commit" | "end"; // [!code ++]
  fiber: Fiber | null;   // 今の1手で扱った Fiber // [!code ++]
  root: Fiber;           // 作りかけの木（wipRoot） // [!code ++]
  next: Fiber | null;    // nextUnitOfWork // [!code ++]
  changed: Fiber[]; // [!code ++]
  deleted: Fiber[]; // [!code ++]
}; // [!code ++]
```

`kind` は、どの場面の知らせかを表します。`start` は計算の始まり、`work` はFiberを1つ処理したところ、`commit` は画面に1つ反映したところ、`end` は反映の終わりです。

次に、関数を2つ作ります。知らせを受け取りたい側が登録に使う `observe` と、`render.ts` の中から1手進むたびに呼ぶ `notify` です。

```ts
// src/render.ts
  deleted: Fiber[];
};

// 1手ごとに呼ぶ関数。デバッガを使わないときは null のまま // [!code ++]
let observer: ((moment: Moment) => void) | null = null; // [!code ++]

export function observe(fn: (moment: Moment) => void): void { // [!code ++]
  observer = fn; // [!code ++]
} // [!code ++]

function notify(kind: Moment["kind"], fiber: Fiber | null): void { // [!code ++]
  observer?.({ kind, fiber, root: wipRoot!, next: nextUnitOfWork, changed, deleted }); // [!code ++]
} // [!code ++]
```

`render.ts` は、デバッガのことを何も知りません。`observe` を呼ばなければ `observer` は `null` のままなので、ふだんの動きも変わりません。

あとは、4つの場面に `notify` を入れていきます。まず、計算の始まりと、Fiberを1つ処理したところです。

```ts
// src/render.ts
  nextUnitOfWork = wipRoot;
  notify("start", null); // [!code ++]
}
// ……
    nextUnitOfWork = performUnitOfWork(nextUnitOfWork); // [!code --]
    const fiber: Fiber = nextUnitOfWork; // [!code ++]
    nextUnitOfWork = performUnitOfWork(fiber); // [!code ++]
    notify("work", fiber); // [!code ++]
  }
```

`performUnitOfWork` を呼ぶと、`nextUnitOfWork` は次のFiberに変わってしまいます。今どれを処理したのかを知らせたいので、呼ぶ前に `fiber` に取っておきます。

次は `commitRoot` です。DOMを1つ消すたび、1つ書き換えるたびに知らせ、全部終わったら `end` を知らせます。

```ts
// src/render.ts
    removeChild(domParent(fiber).dom!, domChild(fiber).dom!);
    notify("commit", fiber); // [!code ++]
  }
// ……
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextPlacedDomOnPage(fiber)); // 追加か移動
    }
    notify("commit", fiber); // [!code ++]
  }
// ……
  currentRoot = root; // 今回の木が、次の比較相手になる
  notify("end", root); // [!code ++]
```

最後に、受け取った側がFiberの木をたどれるように、`childrenOf` を `export` しておきます。

```ts
// src/render.ts
function childrenOf(fiber: Fiber | null): Fiber[] { // [!code --]
export function childrenOf(fiber: Fiber | null): Fiber[] { // [!code ++]
```

### 動かしてみる

それでは、知らせを全部ためて、最後に木の大きさを数えてみます。`target.ts` を、一時的にこう変えます。

```ts
// src/target.ts（全部書き換える）
import { targets } from "../ui/Target.mx";
import { createElement } from "./mini-react";
import { childrenOf, observe, render, type Fiber, type Moment } from "./render";

const name = location.pathname.split("/").pop()!;

// 木にある Fiber の数
const count = (fiber: Fiber): number => 1 + childrenOf(fiber).reduce((sum, child) => sum + count(child), 0);

const moments: Moment[] = [];
const seen: number[] = [];

observe((moment) => {
  moments.push(moment);
  seen.push(count(moment.root));
  if (moment.kind !== "end") return;
  console.log("その場で数えた:", seen.join(" "));
  console.log("後から数えた:  ", moments.map((m) => count(m.root)).join(" "));
});

render(createElement(targets[name], null), document.getElementById("root")!);
```

`/target/counter` を開くと、こう出ます。

```txt
その場で数えた: 1 2 3 5 7 7 7 8 8 8 8
後から数えた:   8 8 8 8 8 8 8 8 8 8 8
```

その場では、木が育っていくのが見えています。同じ数が続くところは、子のないFiberを処理した手や、commitの手です。では、あとから数えたほうはどうでしょうか。最初の1手目から、もう完成した木になっています。

## 15-2：その場で写し取る

1手ごとの様子を、あとから見返せるようにします。

さっきためていたのは値ではなく、本物のFiberへの**参照**でした。11個とも、同じ1つの木を指しています。計算が進めば、中身は書き換わります。

だから、書き換わる前に、知らせが来たその場で写し取っておくしかありません。この処理は、`record.ts` という新しいファイルに書きます。

### 何を写すかを決める

まず、写しの形を決めます。画面に出したいものだけを、文字列や数にして持つことにします。Fiber 1つ分が `FiberView`、1手分が `Step` です。

```ts
// src/record.ts（新しく作る）
// 対象アプリの1手ごとの様子を、ただのデータに写し取る
import { childrenOf, type Fiber, type Moment } from "./render";

// Fiber 1つ分の写し
export type FiberView = {
  id: number;
  depth: number;
  name: string;        // <ul> など
  state: string;       // useState の値
  position: string;    // 前回は何番目の子だったか（key があるものだけ）
  moved: boolean;
  changed: boolean;    // changed に入っているか
  done: boolean;       // performUnitOfWork が済んだか
};

// 1手分の写し
export type Step = {
  kind: Moment["kind"];
  call: string;        // どこで何をしたか
  id: number | null;   // 今の1手で扱った Fiber
  next: string;        // nextUnitOfWork
  changed: string[];
  deleted: string[];
  fibers: FiberView[]; // 作りかけの木を、上から順に並べたもの
  html: string;        // その瞬間の画面
};
```

`Step` の `fibers` には、その瞬間の木にあるFiberを、上から順に全部並べます。木の形は、`FiberView` の `depth`（何段目か）を見れば分かります。

### 知らせを受け取って、ためる

次に、`observe` に登録する関数 `record` を作ります。知らせが来るたびに `takeStep` で写しを作り、`steps` にためます。`takeStep` は、このすぐあとに作ります。

```ts
// src/record.ts

let steps: Step[] = []; // [!code ++]
let done = new Set<Fiber>(); // 今回の計算で、処理が済んだ Fiber // [!code ++]

// render.ts から1手ごとに呼ばれる // [!code ++]
export function record(moment: Moment): void { // [!code ++]
  if (moment.kind === "start") reset(); // [!code ++]
  if (moment.kind === "work") done.add(moment.fiber!); // [!code ++]
  steps.push(takeStep(moment)); // [!code ++]
  if (moment.kind === "end") console.table(steps, ["call", "next", "changed", "deleted"]); // [!code ++]
} // [!code ++]

// 計算が最初からやり直しになったら、途中までの記録も捨てる // [!code ++]
function reset(): void { // [!code ++]
  steps = []; // [!code ++]
  done = new Set(); // [!code ++]
} // [!code ++]
```

`done` は、`performUnitOfWork` が済んだFiberの集まりです。Fiber自身には「処理が済んだか」という印がないので、`work` の知らせが来たときに、こちらで覚えておきます。

計算は、途中で捨てられて最初からやり直しになることがあります。やり直すと `start` の知らせがもう一度来るので、そのたびに `reset` で記録を空にします。

### 1手分を写す

`takeStep` は、受け取った `Moment` から `Step` を作ります。

```ts
// src/record.ts

function takeStep({ kind, fiber, root, next, changed, deleted }: Moment): Step { // [!code ++]
  return { // [!code ++]
    kind, // [!code ++]
    call: callName(kind, fiber), // [!code ++]
    id: fiber && idOf(fiber), // [!code ++]
    next: next ? labelOf(next) : "null", // [!code ++]
    changed: changed.map(labelOf), // [!code ++]
    deleted: deleted.map(labelOf), // [!code ++]
    fibers: viewTree(root, 0, new Set(changed)), // [!code ++]
    html: (root.dom as Element).innerHTML, // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

Fiberは、そのまま入れずに、`labelOf` などの関数で文字列に変えています。`changed` も `map` で新しい配列にしているので、あとで元の配列が変わっても、写しは変わりません。画面は、`innerHTML` を読んで文字列にしておきます。

`call` には、「どこで何をしたか」を読める形で入れます。それを作るのが `callName` です。

```ts
// src/record.ts

function callName(kind: Moment["kind"], fiber: Fiber | null): string { // [!code ++]
  if (kind === "start") return "startRender()"; // [!code ++]
  if (kind === "work") return `performUnitOfWork( ${labelOf(fiber!)} )`; // [!code ++]
  if (kind === "commit") return `commitRoot() の中： ${labelOf(fiber!)}`; // [!code ++]
  return "commitRoot() の終わり"; // [!code ++]
} // [!code ++]
```

### 木を写す

Fiberの木は、上から順にたどって、1つの配列に並べます。自分の写しを先に置き、そのあとに子の写しを続けます。子の写しも同じ `viewTree` で作るので、何段あっても並べられます。

```ts
// src/record.ts

// fiber と、その下にある全部の写しを、上から順に並べる // [!code ++]
function viewTree(fiber: Fiber, depth: number, changed: Set<Fiber>): FiberView[] { // [!code ++]
  const below = childrenOf(fiber).flatMap((child) => viewTree(child, depth + 1, changed)); // [!code ++]
  return [viewFiber(fiber, depth, changed), ...below]; // [!code ++]
} // [!code ++]

function viewFiber(fiber: Fiber, depth: number, changed: Set<Fiber>): FiberView { // [!code ++]
  return { // [!code ++]
    id: idOf(fiber), // [!code ++]
    depth, // [!code ++]
    name: nameOf(fiber), // [!code ++]
    state: stateOf(fiber), // [!code ++]
    position: positionOf(fiber), // [!code ++]
    moved: fiber.moved, // [!code ++]
    changed: changed.has(fiber), // [!code ++]
    done: done.has(fiber), // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`viewFiber` は、Fiber 1つを `FiberView` に写すだけです。`changed` を配列ではなく `Set` で受け取っているのは、Fiberごとに「入っているか」を調べるからです。

`id` に入れているのは、Fiberに付けた番号です。写しにすると、3手目の `<li>` と4手目の `<li>` が同じFiberなのか、分からなくなります。そこで、初めて見たFiberに番号を付けて、写しにも書いておきます。

```ts
// src/record.ts

// Fiber に付けた番号。同じ Fiber なら、いつ写しても同じ番号になる // [!code ++]
const ids = new WeakMap<Fiber, number>(); // [!code ++]
let lastId = 0; // [!code ++]

function idOf(fiber: Fiber): number { // [!code ++]
  if (!ids.has(fiber)) ids.set(fiber, ++lastId); // [!code ++]
  return ids.get(fiber)!; // [!code ++]
} // [!code ++]
```

番号を `Fiber` の型には足さず、`record.ts` の `WeakMap` に置いているのは、デバッガの都合をmini-reactに持ち込まないためです。`Map` ではなく `WeakMap` なのは、使い終わったFiberがメモリに残り続けないようにするためです。

### 表示する文字を作る

残りは、Fiberから、画面に出す文字を取り出す関数です。

```ts
// src/record.ts

function nameOf({ type, key, props }: Fiber): string { // [!code ++]
  if (type === "ROOT") return "ROOT"; // [!code ++]
  if (type === "TEXT_ELEMENT") return `"${props.nodeValue}"`; // [!code ++]
  const tag = typeof type === "function" ? type.name : type; // [!code ++]
  return key === null ? `<${tag}>` : `<${tag} key="${key}">`; // [!code ++]
} // [!code ++]

// 一覧に出す名前。<li> だけでは区別できないので、中の文字も付ける // [!code ++]
function labelOf(fiber: Fiber): string { // [!code ++]
  const texts = fiber.props.children.filter((el) => el.type === "TEXT_ELEMENT"); // [!code ++]
  return [nameOf(fiber), ...texts.map((el) => el.props.nodeValue)].join(" "); // [!code ++]
} // [!code ++]

function stateOf(fiber: Fiber): string { // [!code ++]
  return fiber.hooks.flatMap((hook) => ("state" in hook ? [JSON.stringify(hook.state)] : [])).join(", "); // [!code ++]
} // [!code ++]

function positionOf({ key, alternate }: Fiber): string { // [!code ++]
  if (key === null) return ""; // [!code ++]
  return alternate ? `前回 ${alternate.index}番目` : "前回なし"; // [!code ++]
} // [!code ++]
```

1. **`nameOf`**：`<ul>` や `<Item key="りんご">` のような名前です。
2. **`labelOf`**：名前に、中の文字を付けたものです。`<li> りんご` のようになります。
3. **`stateOf`**：`useState` の値です。`useEffect` の箱には `state` がないので、飛ばします。
4. **`positionOf`**：前回は何番目の子だったかです。`key` があるものだけに出します。

これで `record.ts` は完成です。`target.ts` は、`record` を `observe` に渡すだけになります。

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

### 動かしてみる

それでは、`/target/counter` で `+1` を押してみましょう。Consoleに表が出ます。

```txt
performUnitOfWork( <p> count:  1 )   next: "count: "
performUnitOfWork( "count: " )       next: "1"
performUnitOfWork( "1" )             next: <button> +1   changed: "1"
```

`next` に出たFiberが、次の行で処理されています。ステップ5で手で動かした `step()` が、本物のアプリで見えるようになりました！

## 15-3：別の窓に分ける

次は、記録を見るための画面を作ります。画面もmini-reactで書きますが、対象アプリと**同じページには置けません**。

1. `wipRoot` や `currentRoot` は、`render.ts` に1組しかない。2つのアプリを描くと、続きとみなされて混ざる。
2. デバッガが描画すると、それも記録される。届く → 描く → 記録される、と終わらなくなる。

`iframe` の中は別のページなので、`render.ts` がもう一度読み込まれて、変数も別に作られます。間は `postMessage` でつなぎます。

![debug のページと、iframe の中の target のページが、それぞれ render.ts を持ち、記録だけを送る](./img/debugger-frames.svg)

まず、送る側です。`record.ts` で、Consoleに出す代わりに、`postMessage` で外側のページへ送ります。

```ts
// src/record.ts
let steps: Step[] = []; // [!code --]
export const STEPS_MESSAGE = "mini-react-steps"; // [!code ++]

let steps: Step[] = []; // [!code ++]
// ……
  if (moment.kind === "end") console.table(steps, ["call", "next", "changed", "deleted"]); // [!code --]
  if (moment.kind === "end") send(); // [!code ++]
}

// デバッガの画面（iframe の外側）に送る // [!code ++]
function send(): void { // [!code ++]
  window.parent.postMessage({ type: STEPS_MESSAGE, steps }, location.origin); // [!code ++]
} // [!code ++]
```

`postMessage` は、データを複製して届けます。関数やDOMは送れません。15-2でただのデータにしておいたのが、ここで効いています。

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

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [t, setT] = useState(1);
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== STEPS_MESSAGE) return;
      setSteps(e.data.steps);
      setT(1);
    };
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
  }, []);
  return { steps, t, setT };
}
```

1. **`steps` と `t`**：届いた記録の全部と、今見ているのが何手目かです。`t` が `0` ではなく `1` から始まるのは、1手目の前には、比べる相手がないからです。
2. **`receive`**：記録が届いたときに動く関数です。`message` イベントには、ブラウザの拡張機能などが送ったものも届くので、最初に自分の記録かどうかを確かめます。
3. **`return`**：コンポーネントが消えたときの後始末です。ステップ13で作った仕組みが、ここで役に立ちます。

次に、画面を作ります。左に対象アプリの `iframe`、右に記録を置きます。まずは、届いた記録の名前を並べるだけにしておきましょう。

```tsx
// ui/Debugger.mx

function Debugger({ params }: { params: Params }) { // [!code ++]
  const { steps } = useSteps(); // [!code ++]
  return jsx{ // [!code ++]
    <div className="panes"> // [!code ++]
      <section className="app"> // [!code ++]
        <h2>対象アプリ（ここを操作する）</h2> // [!code ++]
        <iframe src={`/target/${params.demo}`}></iframe> // [!code ++]
      </section> // [!code ++]
      <section className="inside"> // [!code ++]
        {steps.map((step) => jsx{ <p>{step.call}</p> })} // [!code ++]
      </section> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`params.demo` には、URLの最後の部分が入ります。`/debug/list` を開けば `"list"` なので、`iframe` は `/target/list` を開きます。

最後に、その `params` を取り出すところです。ステップ14で作ったルーターを、そのまま使います。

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
        <span>Fiberデバッガ</span> <Link to="/debug/counter">カウンター</Link> <Link to="/debug/list">並べ替え</Link> // [!code ++]
      </nav> // [!code ++]
      <Current key={current} params={params} /> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`Current` に `key` を付けているのは、アプリを切り替えたときに、前のアプリの記録を残さないためです。

`useState` も `useEffect` もルーターも、全部自分で作ったものです。

::: details debug.html（ほとんどがCSS）
```html
<!-- debug.html（新しく作る） -->
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>Fiberデバッガ</title>
    <style>
      body { margin: 0; padding: 16px; background: #eef1f4; color: #17202a; font: 14px/1.6 sans-serif; }
      nav { display: flex; gap: 16px; margin-bottom: 12px; font-weight: bold; }
      .panes { display: flex; gap: 16px; align-items: flex-start; }
      .app { flex: 0 0 280px; }
      .inside { flex: 1; min-width: 0; }
      .app, .inside { padding: 16px; background: #fff; border: 1px solid #cfd6dd; border-radius: 8px; }
      iframe, .screen { box-sizing: border-box; width: 100%; height: 190px; border: 1px solid #a9b4bf; border-radius: 6px; }
      .screen { padding: 8px; pointer-events: none; }
      h2 { margin: 0 0 4px; font-size: 14px; }
      .player { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
      .player button { min-width: 44px; height: 36px; }
      .player input { flex: 1; }
      .call { margin: 0 0 12px; font: bold 17px monospace; }
      .columns { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
      .vars { display: grid; grid-template-columns: 120px 1fr; margin: 0 0 12px; font: 13px/1.9 monospace; }
      .vars dt { font-weight: bold; }
      .vars dd { margin: 0; min-height: 50px; }
      .vars .short { min-height: 0; }
      .item { margin-right: 4px; padding: 1px 6px; background: #eef1f4; border-radius: 4px; }
      .item.added { background: #ffdf9e; }
      .tree { margin: 0; padding: 0; list-style: none; font: 13px/24px monospace; }
      .row { height: 24px; margin-bottom: 2px; border-radius: 4px; white-space: nowrap; }
      .row.waiting { color: #5c6874; }
      .row.added { background: #d8e5ff; }
      .row.current { box-shadow: inset 0 0 0 2px #1d56c4; }
      .row.missing { visibility: hidden; }
      .mark { margin-left: 8px; padding: 1px 6px; border-radius: 4px; }
      .mark.moved { background: #d3c5ff; }
      .mark.changed { background: #ffd27a; }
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

それでは、`http://localhost:5173/debug/counter` を開いて、左のアプリで `+1` を押してみましょう。右に、`startRender()` から `commitRoot() の終わり` までが並びます。

![左に対象アプリ、右に startRender、performUnitOfWork、commitRoot の行が順に並ぶ](./img/run-15-names.png){.run style="width:700px"}

## 15-4：前と後を並べる

1手の前と後を左右に並べて、変わったところが分かるようにします。

`steps` は「1手進んだ直後」の写しの列です。だから、1手の前と後は、隣どうしを取るだけで手に入ります。変わったところは、番号で見つけます。

| 見つけたいもの | 調べ方 |
| --- | --- |
| この手で作られたFiber | 後にいて、前に同じ番号がいない |
| `changed`・`deleted` に増えた分 | 前の個数より後ろにある |

それでは、小さいコンポーネントから順に作っていきます。どれも `useSteps` の上に足します。

まず、Fiberの木の1行分を出す `TreeRow` です。左右で同じ高さに同じFiberを並べたいので、行の型 `Row` を先に決めます。`view` が `undefined` なら、そちらの側にはまだいないという意味で、空の行を出します。

```tsx
// ui/Debugger.mx
import { STEPS_MESSAGE, type Step } from "../src/record"; // [!code --]
import { STEPS_MESSAGE, type FiberView, type Step } from "../src/record"; // [!code ++]
// ……
// 木の1行分。before と after の両方で、同じ並びを使う // [!code ++]
type Row = { id: number; view: FiberView | undefined; added: boolean }; // [!code ++]

function TreeRow({ row, current }: { row: Row; current: boolean }) { // [!code ++]
  const { view, added } = row; // [!code ++]
  if (!view) return jsx{ <li className="row missing"></li> }; // [!code ++]
  const names = ["row", view.done ? "" : "waiting", added ? "added" : "", current ? "current" : ""]; // [!code ++]
  return jsx{ // [!code ++]
    <li className={names.join(" ")} style={`padding-left: ${8 + view.depth * 16}px`}> // [!code ++]
      {view.done ? "●" : "○"} {view.name} {view.state}{view.position} // [!code ++]
      {view.moved ? jsx{ <span className="mark moved">moved</span> } : ""} // [!code ++]
      {view.changed ? jsx{ <span className="mark changed">changed</span> } : ""} // [!code ++]
    </li> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
```

深さの分だけ `padding-left` で右へずらして、木の形に見せています。処理が済んだFiberは `●`、まだなら `○` です。色分けは、クラス名を付け替えるだけにして、`debug.html` のCSSに任せます。

次は、変数を出すところです。変数1つ分を `Var` という型にして、`VarRow` で出します。

```tsx
// ui/Debugger.mx
// 変数1つ分 // [!code ++]
type Var = { name: string; items: string[]; oldCount: number }; // [!code ++]

function VarRow({ name, items, oldCount }: Var) { // [!code ++]
  return jsx{ // [!code ++]
    <dl className="vars"> // [!code ++]
      <dt>{name}</dt> // [!code ++]
      <dd className={name === "changed" ? "" : "short"}> // [!code ++]
        {items.map((text, i) => jsx{ <span className={i < oldCount ? "item" : "item added"}>{text}</span> })} // [!code ++]
      </dd> // [!code ++]
    </dl> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
```

`changed` と `deleted` は後ろに足されていくだけなので、前の手の個数 `oldCount` が分かれば、それより後ろが今回増えた分です。そこだけ `added` を付けて、色を変えます。

`Step` から `Var` を作る関数が、`varsOf` です。1つ前の手 `old` と比べて、`oldCount` を決めます。

```tsx
// ui/Debugger.mx
// step の変数を並べる。old にもう入っていた分は、oldCount で分かるようにする // [!code ++]
function varsOf(step: Step, old: Step): Var[] { // [!code ++]
  return [ // [!code ++]
    { name: "nextUnitOfWork", items: [step.next], oldCount: step.next === old.next ? 1 : 0 }, // [!code ++]
    { name: "changed", items: step.changed, oldCount: old.changed.length }, // [!code ++]
    { name: "deleted", items: step.deleted, oldCount: old.deleted.length }, // [!code ++]
  ]; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
```

変数の下に木を並べると、片側の1列ができます。これが `Column` です。

```tsx
// ui/Debugger.mx
function Column({ title, vars, rows, current }: { title: string; vars: Var[]; rows: Row[]; current: number | null }) { // [!code ++]
  return jsx{ // [!code ++]
    <div> // [!code ++]
      <h2>{title}</h2> // [!code ++]
      {vars.map((v) => jsx{ <VarRow key={v.name} name={v.name} items={v.items} oldCount={v.oldCount} /> })} // [!code ++]
      <ul className="tree"> // [!code ++]
        {rows.map((row) => jsx{ <TreeRow key={row.id} row={row} current={row.id === current} /> })} // [!code ++]
      </ul> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
```

最後に、`Column` を左右に並べる `BeforeAfter` を作ります。

```tsx
// ui/Debugger.mx
// 1手の前と後を並べる // [!code ++]
function BeforeAfter({ before, after }: { before: Step; after: Step }) { // [!code ++]
  const oldViews = new Map(before.fibers.map((view) => [view.id, view])); // [!code ++]
  const beforeRows = after.fibers.map(({ id }) => ({ id, view: oldViews.get(id), added: false })); // [!code ++]
  const afterRows = after.fibers.map((view) => ({ id: view.id, view, added: !oldViews.has(view.id) })); // [!code ++]
  return jsx{ // [!code ++]
    <div className="columns"> // [!code ++]
      <Column title="before（呼ぶ前）" vars={varsOf(before, before)} rows={beforeRows} current={after.id} /> // [!code ++]
      <Column title="after（呼んだ後）" vars={varsOf(after, before)} rows={afterRows} current={after.id} /> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
```

1. **`oldViews`**：前の手の写しを、Fiberの番号から引ける `Map` にしたものです。
2. **`beforeRows`**：左の列です。前の手ではなく、**後の手の並び**から作っています。前にまだいないFiberは `undefined` になって空の行が出るので、左右の同じ高さに、いつも同じFiberが並びます。
3. **`afterRows`**：右の列です。`oldViews` に番号がなければ、この手で作られたFiberなので、`added` を付けます。

使う側の `Debugger` では、今見ている手を `after` に取り出します。

```tsx
// ui/Debugger.mx
  const { steps } = useSteps(); // [!code --]
  const { steps, t, setT } = useSteps(); // [!code ++]
  const after = steps[t]; // [!code ++]
```

画面には、「次へ」のボタンと一緒に置きます。

```html
<!-- ui/Debugger.mx -->
      <section className="inside"> <!-- [!code --] -->
        {steps.map((step) => jsx{ <p>{step.call}</p> })} <!-- [!code --] -->
      </section> <!-- [!code --] -->
      {after ? jsx{ <!-- [!code ++] -->
        <section className="inside"> <!-- [!code ++] -->
          <button onClick={() => setT((x) => Math.min(x + 1, steps.length - 1))}>次へ</button> <!-- [!code ++] -->
          <p className="call">{after.call}</p> <!-- [!code ++] -->
          <BeforeAfter before={steps[t - 1]} after={after} /> <!-- [!code ++] -->
        </section> <!-- [!code ++] -->
      } : ""} <!-- [!code ++] -->
```

### 動かしてみる

それでは、`/debug/list` で「逆順」を押し、`performUnitOfWork( <ul> )` まで「次へ」を押します。

![呼ぶ前と呼んだ後が左右に並び、後のほうだけに Item が3行増えて、2つに moved が付いている](./img/run-15-before.png){.run style="width:700px"}

右側にだけ `<Item>` が3行増え、2つに `moved` が付きました！　「前回 2番目 → 1番目 → 0番目」と、番号が下がっているからです。ステップ11で考えたことが、自分の作った画面でそのまま見えています。

## 15-5：再生する

最後に、記録を動画のように再生できるようにします。

まず、手を前後に動かす操作を、`Player` というコンポーネントにまとめます。「前へ」と「次へ」のボタンに、好きなところへ飛べるスライダーを付けます。

```tsx
// ui/Debugger.mx
// 再生バー // [!code ++]
function Player({ t, last, setT }: { t: number; last: number; setT: (next: (t: number) => number) => void }) { // [!code ++]
  const go = (to: number) => { // [!code ++]
    setT(() => Math.max(1, Math.min(to, last))); // [!code ++]
  }; // [!code ++]
  return jsx{ // [!code ++]
    <div className="player"> // [!code ++]
      <button onClick={() => go(t - 1)}>前へ</button> // [!code ++]
      <button onClick={() => go(t + 1)}>次へ</button> // [!code ++]
      <input type="range" min="1" max={String(last)} value={String(t)} // [!code ++]
        onInput={(e: Event) => go(Number((e.target as HTMLInputElement).value))} /> // [!code ++]
      <span>{t} / {last}</span> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 対象アプリから届いた記録と、今見ている位置
function useSteps() {
```

どの操作も、行き先を決めて `go` を呼ぶだけです。`go` は、行き先が `1` から `last` までに収まるようにしてから、`setT` で今の位置を変えます。

ここに、再生と停止を足します。再生中かどうかを `playing` という状態に持ち、`useEffect` のタイマーで1手ずつ進めます。

```tsx
// ui/Debugger.mx
function Player({ t, last, setT }: { t: number; last: number; setT: (next: (t: number) => number) => void }) {
  const [playing, setPlaying] = useState(false); // [!code ++]
  const running = playing && t < last; // [!code ++]
  useEffect(() => { // [!code ++]
    if (!running) return; // [!code ++]
    const id = setInterval(() => setT((x) => Math.min(x + 1, last)), 400); // [!code ++]
    return () => clearInterval(id); // [!code ++]
  }, [running, last]); // [!code ++]
  const go = (to: number) => {
    setPlaying(false); // [!code ++]
    setT(() => Math.max(1, Math.min(to, last)));
  };
  const toggle = () => { // [!code ++]
    if (t === last) setT(() => 1); // [!code ++]
    setPlaying(!running); // [!code ++]
  }; // [!code ++]
  return jsx{
    <div className="player">
      <button onClick={() => go(t - 1)}>前へ</button>
      <button onClick={toggle}>{running ? "止める" : "再生"}</button> // [!code ++]
```

1. **`running`**：本当に進んでいるかどうかです。最後の手まで来たら `false` になるので、そこで自動的に止まります。
2. **`useEffect`**：`running` が `true` になったらタイマーを始め、`false` になったら後始末で止めます。ステップ13の `Timer` と同じ形です。
3. **`go`**：手で動かしたときは、再生を止めます。止めないと、動かしたそばからタイマーに進められてしまいます。
4. **`toggle`**：再生と停止を切り替えます。最後まで見終わっていたら、最初の手に戻ってから始めます。

「この時点の画面」も出しましょう。15-2で、1手ごとの画面を `html` に写しておきました。これを使えば、計算中は画面が変わらず、commitで変わるところまで見られます。

置く場所は、`iframe` の下です。

```html
<!-- ui/Debugger.mx -->
        <iframe src={`/target/${params.demo}`}></iframe>
        <h2>この時点の画面（写し）</h2> <!-- [!code ++] -->
        <div className="screen" innerHTML={after ? after.html : ""}></div> <!-- [!code ++] -->
```

::: info 補足：`innerHTML` に、そのまま入れて大丈夫？
「この時点の画面」は、写しておいた文字列を、そのまま `innerHTML` に入れて出しています。ステップ2で見たように、文字がタグに化けるおそれのある書き方です。

ここでは、自分のアプリのDOMから作った文字列なので使っています。利用者が入力した文字を、そのまま入れてはいけません。
:::

「次へ」のボタンは、`Player` に置き換えます。

```html
<!-- ui/Debugger.mx -->
          <button onClick={() => setT((x) => Math.min(x + 1, steps.length - 1))}>次へ</button> <!-- [!code --] -->
          <Player t={t} last={steps.length - 1} setT={setT} /> <!-- [!code ++] -->
```

### 動かしてみる

それでは、「逆順」を押して、再生してみましょう。「この時点の画面」は、計算の間ずっと、元の並びのままです。commitに入ると、1つずつ動きます。

```txt
performUnitOfWork( "りんご" )      りんご  みかん  ぶどう
commitRoot() の中： <li> みかん    りんご  ぶどう  みかん
commitRoot() の中： <li> りんご    ぶどう  みかん  りんご
```

commitの途中で止めたところが、こちらです。

![commitRoot の途中。左下の「この時点の画面」は、りんご、ぶどう、みかんの順](./img/run-15-play.png){.run style="width:700px"}

2行目の並びは、JSが動いている間にだけ存在します。commitは途中で止めないので、ふだんの画面に出ることはありません。「計算はいつ止めてもよい、commitは止めない」が、目で見えました。

## できあがり

自分で作ったライブラリの中身を、自分で作ったライブラリの画面で観察できるようになりました！

次の改造をしてみるのも、おもしろいと思います。

1. `useEffect` の実行も記録する（今は、commitの終わりまで）。
2. 途中で捨てられた計算も、別の記録として残す。
3. 変わったところだけを写して、大きな木でも軽くする。

本物のReactには、React DevToolsがあります。本体が決まった名前の関数を探して知らせ、データにして別の窓へ送る、という形は同じです。ただし、知らせが来るのはcommitごとです。1手ずつ見えるのは、自分で作ったからこそです。

次へ：[付録：JSX変換器 minix](./minix)
