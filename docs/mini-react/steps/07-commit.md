# ステップ7：render/commitの分離

<Overview :step="7" />

## 書けるようになること

計算を5ミリ秒ごとに区切って、2万件を描画している間も、ブラウザが動けるようになりました。

ただ、止めるたびに**作りかけの画面**が見えています。`+1` を押すと一覧が消えて、上から伸びていきました。

このステップでは、画面の外で全部作っておき、**できあがってから一度に出します**。新しい書き方は増えません。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 7-1 | `attachDom` の手直し | 画面の外で作る。画面は空になる |
| 7-2 | `wipRoot`、`commitRoot` | できあがってから、一度に切り替わる |
| 7-3 | コードは変えない | 連打したときの動きが分かる |
| 7-4 | `dom.ts` | DOMの操作が、1つのファイルにまとまる |

## 画面の外で作る

`document.createElement` で作った要素は、画面のどこかにつなぐまで見えません。その中にいくら子を足しても、やはり見えません。

だから、**いちばん上の `<div>` をつなぐところだけを後回しにすれば**、その下の2万件は、全部見えないところで作れます。

![計算中は画面の外で新しい木を作り、commit で一度に入れ替える](./img/render-commit.svg)

1. **render**：Fiberをたどって、画面の外でDOMを作る。いつ止めても、捨ててもよい。
2. **commit**：できたものを画面に出す。途中で止めない。

Reactの仕組みを調べると必ず出てくる、2つの段階です。

## 7-1：画面に触るのをやめる

まず、計算している間は、画面に触らないようにします。今のコードで画面に触っているところは、2つあります。

1. `startRender` が、最初に画面を空にしている。
2. `attachDom` が、いちばん上の `<div>` をすぐ画面につないでいる。

1は、行ごと消します。先に空にすると、計算が終わるまで、何もない画面が見えてしまうからです。古い画面は、新しいものができるまで残しておきます。

```ts
// src/render.ts
export function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now();
  container.replaceChildren(); // [!code --]
  nextUnitOfWork = {
```

2は、親が `ROOT` のときだけ、つながないようにします。`ROOT` だけを特別に扱うのは、`ROOT` のDOMが、**最初から画面にある**からです。`index.html` に書いてある `<div id="root">` なので、そこに `appendChild` を行うと、その瞬間に画面に出てしまいます。

| 親 | 親のDOM | `appendChild` を行うと |
| --- | --- | --- |
| `ROOT` | `index.html` の `<div id="root">`。いつも画面にある | すぐ画面に出る |
| それ以外 | `createElement` で作ったもの。まだ画面の外にある | 何も見えない |

だから、`ROOT` 以外の親には、これまでどおり、その場で足して構いません。

```ts
// src/render.ts
function attachDom(fiber: Fiber): void {
  // ……
  if (fiber.parent) { // [!code --]
  if (fiber.parent && fiber.parent.type !== "ROOT") { // [!code ++]
    fiber.parent.dom!.appendChild(fiber.dom);
  }
```

### 動かしてみる

それでは、動かしてみましょう。Consoleには「完了」と出るのに、画面は空っぽです。2万件のDOMはできていますが、どこにもつながっていません。残っている1行は、`#root` の外に置いた時計です。

![時計の行だけの空の画面。Consoleには「完了」と出ている](./img/run-07-empty.png){.run style="width:334px"}

## 7-2：できあがったら、画面に出す

次に、できあがったものを画面に出す関数を作ります。名前は `commitRoot` です。Fiberの木を受け取って、画面の中身を一度に入れ替えます。

作業が終わったところで呼べばよいのですが、1つ困ることがあります。終わったとき、`nextUnitOfWork` は `null` です。`nextUnitOfWork` は「次に処理するFiber」なので、全部終われば、指すものがなくなるからです。できあがったFiberの木がどこにあるのか、分からなくなっています。

そこで、木の入口を別に覚えておきます。名前は、Reactにならって `wipRoot` です。wipは work in progress（作業中）の略です。

```ts
// src/render.ts
let nextUnitOfWork: Fiber | null = null; // 次に処理するFiber。進み具合は、これ1つ

let wipRoot: Fiber | null = null; // 作業中の木の、いちばん上 // [!code ++]
```

`wipRoot` に木を入れるのは、`startRender` です。いちばん上のFiberを `wipRoot` に入れ、`nextUnitOfWork` も同じところから始めます。このあと `nextUnitOfWork` は進んでいきますが、`wipRoot` は動きません。

```ts
// src/render.ts
export function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now();
  nextUnitOfWork = { // [!code --]
  wipRoot = { // [!code ++]
    type: "ROOT",
    props: { children: [el] },
    dom: container,
    parent: null,
    child: null,
    sibling: null,
  };
  nextUnitOfWork = wipRoot; // [!code ++]
}
```

次は、画面に出す `commitRoot` です。`workLoop` のすぐ下に作ります。`<div id="root">` の中身を、`root.child` のDOMに入れ替えます。1つ入れ替えるだけで済むのは、2万件の `<li>` も、もうその中につながっているからです。`appendChild` ではなく `replaceChildren` を使うのは、残しておいた古い画面を、同時に外すためです。

```ts
// src/render.ts
// できあがった木を、画面に出す // [!code ++]
function commitRoot(root: Fiber): void { // [!code ++]
  (root.dom as Element).replaceChildren(root.child!.dom!); // [!code ++]
} // [!code ++]
```

最後に、`workLoop` から `commitRoot` を呼びます。呼ぶのは、残りがなくなったときです。画面に出し終わった木は、もう「作業中」ではないので、`wipRoot` を `null` に戻します。

```ts
// src/render.ts
function workLoop(): void {
  // ……
  if (nextUnitOfWork) {
    scheduleWork();
  } else { // [!code --]
  } else if (wipRoot) { // [!code ++]
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
    commitRoot(wipRoot); // [!code ++]
    wipRoot = null; // [!code ++]
  }
}
```

ステップ5で作った `step`・`depth`・`label` は、もう使わないので消しておきます。

```ts
// src/render.ts
// 実験用：1つだけ進める // [!code --]
export function step(): void { // [!code --]
  if (!nextUnitOfWork) { // [!code --]
    console.log("作業なし"); // [!code --]
    return; // [!code --]
  } // [!code --]
  const fiber = nextUnitOfWork; // [!code --]
  nextUnitOfWork = performUnitOfWork(fiber); // [!code --]
  const next = nextUnitOfWork ? label(nextUnitOfWork) : "なし"; // [!code --]
  console.log(`処理: ${label(fiber)}（深さ ${depth(fiber)}）→ 次: ${next}`); // [!code --]
} // [!code --]
// ……
// ログ用：深さ // [!code --]
function depth(fiber: Fiber): number { // [!code --]
  let d = 0; // [!code --]
  for (let f = fiber.parent; f; f = f.parent) d++; // [!code --]
  return d; // [!code --]
} // [!code --]
// ……
// ログ用：1行で表す // [!code --]
function label(fiber: Fiber): string { // [!code --]
  return fiber.type === "TEXT_ELEMENT" // [!code --]
    ? JSON.stringify(fiber.props.nodeValue) // [!code --]
    : `<${fiber.type}>`; // [!code --]
} // [!code --]
```

### 動かしてみる

それでは、`+1` を押してみましょう。少し間があってから、数字と一覧が一度に切り替わります。

![count が 1 になり、Consoleに「完了」と出ている](./img/run-07-commit.png){.run style="width:334px"}

ステップ6と同じように、押してから数えてみます。

| 押してから | `count` | 画面にある `<li>` |
| --- | --- | --- |
| 59 ms | 0 | 20000件 |
| 91 ms | 1 | 20000件 |

古い画面のまま待って、次の瞬間には全部が新しくなっています。作りかけは見えなくなりました！

## 7-3：連打すると、何が起きているのか

ここで一度、連打したときの動きを整理しておきます。コードは変えずに、描画の途中で次のクリックが来たら何が起きるのかを追ってみましょう。

結論から言うと、**新しい木の `ROOT` から、自動でやり直しになります**。「途中の計算を止める」「最初に戻す」といったコードは、どこにも書いていません。それでもやり直しになるのは、`render` が呼ぶ `startRender` が、いつも同じ `nextUnitOfWork` を上書きするからです。

```ts
// src/render.ts の、今の startRender（抜粋）
wipRoot = { type: "ROOT", props: { children: [el] }, /* …… */ };
nextUnitOfWork = wipRoot; // 途中まで進んでいても、新しい ROOT に戻る
```

`workLoop` は、動き出すたびに `nextUnitOfWork` を見て、そこから計算を始めます。

```ts
// src/render.ts の、今の workLoop（抜粋）
while (nextUnitOfWork && performance.now() < deadline) {
  nextUnitOfWork = performUnitOfWork(nextUnitOfWork);
}
```

だから、`nextUnitOfWork` が新しい `ROOT` に変わっていれば、次に動いた `workLoop` は、何も知らないまま、新しい木を最初から作ります。

続けて2回押したときの変数を、順に並べてみます。1回目の `render(el1)` で作る木を木1、2回目の `render(el2)` で作る木を木2とします。

![予約は1通のまま、nextUnitOfWork だけが木1から木2に変わる。workLoop が動いたときに読むのは木2](./img/render-overwrite.svg)

| 順番 | 列にある予約 | `nextUnitOfWork` |
| --- | --- | --- |
| 1. `render(el1)` | 1件入る | 木1の `ROOT` |
| 2. `render(el2)` | 1件のまま | **木2の `ROOT` に上書き** |
| 3. `workLoop()` | 取り出されて空 | 木2の `ROOT` から計算を始める |

木1の計算が途中まで進んでいたときも、2で上書きされるところは同じです。

2で予約が増えないのは、ステップ6で作った `scheduleWork` が、もう予約があれば何もしないからです。

```ts
// src/render.ts の scheduleWork の中
if (scheduled) return; // 2回目は、ここで終わる
scheduled = true;
channel.port2.postMessage(null);
```

木1のときの予約なのに木2が描かれるのは、予約で送ったのが `null` だけで、どの木を描くかは入っていないからです。予約の意味は「木1を描いて」ではなく「あとで `workLoop` を呼んで」なので、1件あれば足ります。

クリックを捨てたわけではありません。`state.count++` は毎回済んでいて、木2は最新の状態から作られています。だから、最後の数は正しくなります。画面は新しいものが古いものの代わりになるので、最新の1つだけを描けば十分です。

`+1` を素早く4回押して、確かめてみます。

![4回押したので count は 4。Consoleの render は4行、完了は1行](./img/run-07-burst.png){.run style="width:334px"}

`render` は4回呼ばれたのに、「完了」は1回だけです。

### 固まる時間は、少し戻っている

| | 最長の間隔 | 完了 |
| --- | --- | --- |
| ステップ6 | 80〜130 ms | 270〜550 ms |
| ステップ7 | 250〜530 ms | 50〜150 ms |

（2万件、ヘッドレスのChrome）

「完了」は短くなりました。画面の外で作っている間は、レイアウト計算が要らないからです。その代わり、最長の間隔はステップ6より長くなっています。2万件を一度に画面へ出すので、レイアウト計算も一度にまとまって来るからです。ここは、自分では区切れません。

区切れないなら、**画面に出す量を減らす**しかありません。変わったのは数字1つなのに、2万件を全部入れ替えているのですから、減らせるはずです。それがステップ8です。

## 7-4：DOMの操作を分ける

最後に、コードを整理しておきます。`render.ts` には、「木をどうたどるか」と「DOMをどう作るか」が混ざっています。そこで、DOMを触るコードを、`dom.ts` という新しいファイルに移しましょう。動きは変わりませんが、分けておくと、次のステップが楽になります。

移した先の `dom.ts` は、こうなります。

```ts
// src/dom.ts（新しく作る）
import type { Props } from "./mini-react";

// 1ノード分のDOMだけを作る（子は作らない）
export function createDom(type: string, props: Props): Node {
  if (type === "TEXT_ELEMENT") {
    return document.createTextNode(props.nodeValue);
  }
  const dom = document.createElement(type);
  setProps(dom, props);
  return dom;
}

function setProps(dom: HTMLElement, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;
    if (key.startsWith("on") && typeof value === "function") {
      // イベント：onClick → "click"
      dom.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in dom) {
      // DOM プロパティにある名前：そのまま代入（className、htmlFor、checked など）
      (dom as any)[key] = value;
    } else if (value !== false && value !== null && value !== undefined) {
      // プロパティにない名前（data-*、aria-* など）：HTML の属性として付ける
      dom.setAttribute(key, value === true ? "" : String(value));
    }
  }
}

export function appendChild(parent: Node, child: Node): void {
  parent.appendChild(child);
}

export function replaceContent(container: Node, child: Node): void {
  (container as Element).replaceChildren(child);
}
```

`render.ts` は、これを呼ぶだけになります。

```ts
// src/render.ts
import { appendChild, createDom, replaceContent } from "./dom"; // [!code ++]
import type { MiniElement, Props } from "./mini-react";
// ……
export function startRender(el: MiniElement, container: Element): void { // [!code --]
function startRender(el: MiniElement, container: Element): void { // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  (root.dom as Element).replaceChildren(root.child!.dom!); // [!code --]
  replaceContent(root.dom!, root.child!.dom!); // [!code ++]
}
// ……
function attachDom(fiber: Fiber): void {
  if (!fiber.dom) {
    fiber.dom = createDom(fiber); // [!code --]
    fiber.dom = createDom(fiber.type, fiber.props); // [!code ++]
  }
  if (fiber.parent && fiber.parent.type !== "ROOT") {
    fiber.parent.dom!.appendChild(fiber.dom); // [!code --]
    appendChild(fiber.parent.dom!, fiber.dom); // [!code ++]
  }
}

// Fiber1つ分のDOMだけを作る // [!code --]
function createDom(fiber: Fiber): Node { // [!code --]
  if (fiber.type === "TEXT_ELEMENT") { // [!code --]
    return document.createTextNode(fiber.props.nodeValue); // [!code --]
  } // [!code --]
  const dom = document.createElement(fiber.type); // [!code --]
  setProps(dom, fiber.props); // [!code --]
  return dom; // [!code --]
} // [!code --]

// children 以外の props を付ける // [!code --]
function setProps(dom: HTMLElement, props: Props): void { // [!code --]
  for (const [key, value] of Object.entries(props)) { // [!code --]
    if (key === "children") continue; // [!code --]
    if (key.startsWith("on") && typeof value === "function") { // [!code --]
      dom.addEventListener(key.slice(2).toLowerCase(), value); // [!code --]
    } else if (key in dom) { // [!code --]
      (dom as any)[key] = value; // [!code --]
    } else if (value !== false && value !== null && value !== undefined) { // [!code --]
      dom.setAttribute(key, value === true ? "" : String(value)); // [!code --]
    } // [!code --]
  } // [!code --]
} // [!code --]
```

`render.ts` を `document` で検索して、1件も出てこなければ、引っ越しは完了です。

::: info 補足：分けると、何がうれしいの？
コードを別のファイルに移しただけなので、画面の動きは何も変わっていません。変わったのは、`render.ts` が知っていることです。「要素を作る」「子を足す」という操作の名前だけを知っていて、相手がDOMであることを、ほとんど知りません。だから `dom.ts` を差し替えれば、別のものにも描けます。

本物のReactも、同じように分かれています。React Nativeがスマホの部品を描けるのは、このためです。
:::

## まだ残っていること

計算は区切って、画面には一度に出す。止まりにくくて、作りかけも見えない `render` になりました。

残っているのは、入力欄のフォーカスが外れることと、2万件をまるごと入れ替えていることです。どちらも、原因は「全部作り直している」ことにあります。いよいよ、差分だけを書き換えるようにします。

本物のReactでいうと、`render.ts` が `react-reconciler`、`dom.ts` が `react-dom` にあたります。`commitRoot` は、本物にも同じ名前の関数があります。

次へ：[ステップ8：差分更新](./08-diff)
