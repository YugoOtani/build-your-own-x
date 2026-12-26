# ステップ8：差分更新

<Overview :step="8" />

## このステップでやること

`render` は、ここまでにずいぶん育ちました。オブジェクトを渡せば画面に出て、新しいオブジェクトを渡し直せば画面が変わります（ステップ3、4）。中では、Fiberを1つずつ処理し、5msごとに手を止めるので、計算が長くても画面は固まりません（ステップ5、6）。できあがってから一度に画面へ出すので、作りかけも見えません（ステップ7）。

残っているのは、その「一度に出す」ところです。数字が1つ変わるだけでも、画面を**まるごと**入れ替えています。

新しい書き方は増えません。同じ書き方のまま、**違うところだけ**が書き換わるようになります。

作り直すのは、引き続き `render` の中身です。使う側から見た「オブジェクトを渡すと画面に出る」は変わりません。中で、前回渡されたものと今回渡されたものを比べるようにします。

次の順に作ります。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 8-1 | `alternate`、`currentRoot` | 前回の画面と比べられる |
| 8-2 | `prepareDom`、`changed`、`updateDom` | 入力欄に続けて打てる |
| 8-3 | `deleted` | いらなくなった要素が、画面から消える |
| 8-4 | `nextDomOnPage` | 新しい要素が、正しい場所に入る |
| 8-5 | `startRender` の手直し | 連打しても、エラーにならない |

::: info 補足：ここまでに作った、このステップで使うもの
1. **Fiber**：`createElement` のオブジェクト1つ分の作業を表すもの。`type`・`props` のほかに、`dom` と、`parent`・`child`・`sibling` のつながりを持つ（ステップ5）
2. **`performUnitOfWork`**：Fiberを1つ処理する関数。自分のDOMを用意し、子のFiberを作る。5msごとに中断される（ステップ5、6）
3. **`wipRoot`**：いま作っている途中のFiberの木の、いちばん上のFiber（ステップ7）
4. **`commitRoot`**：Fiberの木ができあがったあとに1回だけ呼ばれ、画面に反映する関数（ステップ7）
:::

## 毎回ぜんぶ作り直している

まず、今の `commitRoot` を見てみましょう。

```ts
// src/render.ts の今の commitRoot
function commitRoot(root: Fiber): void {
  replaceContent(root.dom!, root.child!.dom!);
}
```

短くて気持ちいいのですが、これはかなり乱暴です。`+1` を押して変わるのは数字1つだけなのに、画面をまるごと新しいDOMに入れ替えています。

おかげで、困ったことが2つ起きていました。

1. 入力欄に1文字打つたびに、フォーカスが外れる。打っていた `<input>` ごと捨てられるからです。
2. 一覧を2万件にすると、`+1` を押すたびに画面が0.3〜0.5秒ほど固まる。

## 比べて、メモして、反映する

`+1` を押す前と後で、`pageView` が返すオブジェクトを並べてみます。

```ts
// 前回
{ type: "p", props: { children: ["count: ", "0"] } }
{ type: "button", props: { onClick, children: ["+1"] } }

// 今回
{ type: "p", props: { children: ["count: ", "1"] } }   // ここだけ違う
{ type: "button", props: { onClick, children: ["+1"] } }
```

（文字の子は、本当は `TEXT_ELEMENT` のオブジェクトですが、省略しています）

この2つを見比べて、`"0"` を `"1"` に書き換えるだけで済ませたい、というのが今回の目標です。

見比べるには、前回のものが要ります。幸い、前回の画面を作ったときのFiberの木があります。`props` もDOMも持っているので、捨てずに取っておけば比べる相手になります。

![新しい要素と前回のFiberを比べ、違いを changed と deleted に書き、commit で画面に反映する](./img/diff-flow.svg)

`changed` は追加や書き換えが要るもの、`deleted` は消すもののメモです。ステップ7で決めた「計算中は画面に触らない」を守るために、計算中はメモだけして、最後にまとめて反映します。

前回と同じ要素かどうかは、Reactにならって簡単に決めます。**同じ親の、同じ順番の子どうしを比べて、`type` が同じなら同じ要素**とみなします。

どの要素がどこへ動いたのかを正確に探そうとすると、組み合わせが多すぎて、時間がかかるからです。ほとんどの更新では、要素の並びは変わらないので、これで十分です。

作り始める前に、確認用のボタンを2つ、`Page.mx` と `main.ts` に足しておきます。今の画面には、要素が減ったり、種類が変わったりする操作がないためです。

1. **1件消す**：一覧の最後の `<li>` を消す。
2. **大きさ**：`count` の行を、`<p>` と `<h1>` で切り替える。

```ts
// ui/Page.mx
export type State = { count: number; text: string; items: string[] }; // [!code --]
export type State = { count: number; text: string; items: string[]; big: boolean }; // [!code ++]
// ……
export type Actions = {
  // ……
  setText: (text: string) => void;
  removeItem: () => void; // [!code ++]
  toggleBig: () => void; // [!code ++]
};
```

画面には、ボタンと残りの件数を足します。`count` の行は、`big` によってタグを変えます。

```html
<!-- ui/Page.mx の pageView の中 -->
    <div>
      <p>count: {state.count}</p> <!-- [!code --] -->
      {state.big <!-- [!code ++] -->
        ? jsx{ <h1>count: {state.count}</h1> } <!-- [!code ++] -->
        : jsx{ <p>count: {state.count}</p> }} <!-- [!code ++] -->
      <button onClick={actions.increment}>+1</button>
      <button onClick={actions.toggleBig}>大きさ</button> <!-- [!code ++] -->
      <button onClick={actions.removeItem}>1件消す</button> <!-- [!code ++] -->
      <span>残り {state.items.length} 件（最後: {state.items[state.items.length - 1] ?? "なし"}）</span> <!-- [!code ++] -->
```

`main.ts` には、最初の値と、ボタンを押したときの処理を書きます。

```ts
// src/main.ts
const state: State = {
  count: 0,
  text: "",
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`), // [!code --]
  big: false, // [!code ++]
  items: Array.from({ length: 3 }, (_, i) => `項目 ${i}`), // しばらく3件にする // [!code ++]
};
// ……
const actions: Actions = {
  // ……
  setText(text) {
    state.text = text;
    update();
  },
  removeItem() { // [!code ++]
    state.items = state.items.slice(0, -1); // [!code ++]
    update(); // [!code ++]
  }, // [!code ++]
  toggleBig() { // [!code ++]
    state.big = !state.big; // [!code ++]
    update(); // [!code ++]
  }, // [!code ++]
};
```

一覧は、動きを見やすいように3件に減らしました。残りの件数も表示しています。

図の「8-1」などは、これから作る節の番号です。左上から順に作っていきます。

## 8-1：前回の木を覚えておく

最初に、前回の木と今回の子を、見比べられるようにします。前回の木を捨てずに残しておき、新しい子と1つずつ並べて、同じ要素かどうかを調べます。この節では比べるだけなので、画面の動きはまだ変わりません。

まず、Fiberに `alternate` を足します。前回の画面で、同じ場所にいたFiberを指すポインタです。

```ts
// src/render.ts
export type Fiber = {
  // ……
  sibling: Fiber | null; // 次の兄弟
  alternate: Fiber | null; // 前回の画面で、同じ場所にいたFiber。なければ null // [!code ++]
}
// ……
let startedAt = 0;

let currentRoot: Fiber | null = null; // 今の画面の木 // [!code ++]
```

`currentRoot` は、反映が終わったところで差し替えます。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  replaceContent(root.dom!, root.child!.dom!);
  currentRoot = root; // 今回の木が、次の比較相手になる // [!code ++]
}
```

これで、前回の木が残るようになりました。次は、今回の木から前回の木へ、`alternate` でたどれるようにします。

まず、いちばん上の `ROOT` です。`ROOT` は、前回の木にも今回の木にも必ず1つあるので、比べなくても相手が決まっています。新しい `ROOT` を作る `startRender` で、`alternate` に前回の `ROOT`（`currentRoot`）を入れておきます。

```ts
// src/render.ts
function startRender(el: MiniElement, container: Element): void {
  // ……
    sibling: null,
    alternate: currentRoot, // [!code ++]
  };
  if (currentRoot) currentRoot.alternate = null; // 前々回の木は、もう要らない // [!code ++]
  nextUnitOfWork = wipRoot;
}
```

最後の `null` の代入は、比べるためのものではなく、**メモリを空けるため**のものです。忘れると、前回 → 前々回 → その前……と昔の木が全部つながったままになり、GCで回収されません。

次は、`ROOT` より下のFiberです。親どうしがつながっていれば、前回の子は `fiber.alternate.child` でたどれます。そこで、子のFiberを作る `makeChildFibers` で、前回の子を今回の子と並べて進め、同じ種類なら `alternate` に入れます。

```ts
// src/render.ts
function makeChildFibers(fiber: Fiber): void {
  let prev: Fiber | null = null;
  let old: Fiber | null = fiber.alternate ? fiber.alternate.child : null; // 前回の最初の子 // [!code ++]
  for (const childEl of fiber.props.children) {
    const same = old !== null && old.type === childEl.type; // [!code ++]
    console.log(same ? "同じ" : "新しい", childEl.type); // 確認したら消す // [!code ++]
    const newFiber: Fiber = {
      // ……
      sibling: null,
      alternate: same ? old : null, // [!code ++]
    };
    if (old) { // [!code ++]
      old.alternate = null; // ここでも前々回の木を切り離す // [!code ++]
      old = old.sibling;    // 前回の子も1つ進める // [!code ++]
    } // [!code ++]
    if (prev === null) {
```

::: info 補足：`fiber.alternate.child` の読み方
`makeChildFibers` の最初で、`old` に `fiber.alternate.child` を入れています。つながりを2つ続けてたどっているので、少し読みにくいところです。

左から順に「自分の、前回の姿の、最初の子」と読みます。`alternate` で前回の木に移って、そこから子に下りています。
:::

新しい子は配列、前回の子は `sibling` でつながったリストなので、進め方は違います。それでも `for` が1つ進むたびに `old` も1つ進めているので、いつも同じ順番どうしが並びます。

### 動かしてみる

それでは、「大きさ」を押してみましょう。Consoleにこう出ます。

```txt
同じ div
新しい h1
同じ button
同じ button
同じ button
同じ span
同じ p
同じ p
同じ ul
新しい TEXT_ELEMENT
新しい TEXT_ELEMENT
同じ TEXT_ELEMENT
……
```

見比べられています。`<h1>` の中の文字まで「新しい」になるのは、`<h1>` に前回の姿がなく、子にも比べる相手がいないからです。

ただ、画面の動きは何も変わりません。比べただけで、結果をまだ使っていないからです。

## 8-2：DOMを使い回す

比べた結果を使って、DOMを使い回すようにします。変わったところだけを `changed` という配列にメモしておき、最後に、その分だけを画面に反映します。消すことと、途中に入れることは、まだできません。

まず、同じ要素なら、前回のDOMをもらいます。

```ts
// src/render.ts
function makeChildFibers(fiber: Fiber): void {
  // ……
    const same = old !== null && old.type === childEl.type;
    console.log(same ? "同じ" : "新しい", childEl.type); // 確認したら消す // [!code --]
    const newFiber: Fiber = {
      type: childEl.type,
      props: childEl.props,
      dom: null, // [!code --]
      dom: same ? old!.dom : null, // [!code ++]
      parent: fiber,
```

これで、前回と今回のFiberが、画面にある同じDOMを指すようになります。

![前回と今回のFiberが、同じ1つの画面のDOMを指している](./img/shared-dom.svg)

::: info 補足：Fiberは使い回さないの？
前回のDOMをもらうようにしましたが、その入れ物の `newFiber` は、毎回新しく作っています。使い回すのは、DOMだけです。

| | 新しい要素 | 前回と同じ要素 |
| --- | --- | --- |
| Fiber | 作る | **これも作る**（`alternate` で前回を指す） |
| DOM | 作る | 作らない。前回のものをもらう |

Fiberも使い回せばよさそうですが、前回のFiberに上書きすると、比べる相手の `props` が消えてしまいます。

オブジェクトを作り直すのは軽い仕事です。重いのは、DOMを変えたあとにブラウザが行うレイアウト計算と描画のほうなので、そちらを減らせれば十分です。
:::

### 違いをメモする

DOMをもらったFiberは、`props` を比べて、違えばメモします。もらえなかったFiberは、DOMを作ります。

「計算中は画面に触らないはずなのに、DOMを作っていいの？」と思うかもしれません。作るだけなら大丈夫です。作ったばかりのDOMは、**まだ画面につながっていない**からです。

::: info 補足：画面の外のDOMと、画面のDOM
「DOMを作る」と「画面に触る」が別のことだと言えるのは、DOMが画面の外にもいられるからです。どちらも本物のDOMノードです。違うのは、画面の木につながっているかどうかだけです。

| | 画面の外のDOM | 画面のDOM |
| --- | --- | --- |
| 変えると | 見た目は変わらない | **見た目が変わる** |
| 触ってよいのは | いつでも | `commitRoot` だけ |
:::

画面の外にあるうちは、足しても書き換えても誰にも見えません。だから、新しい要素の親も画面の外にあるなら、その場で足してしまってかまいません。親が画面にあるときは、足した瞬間に見えてしまうので、メモに回します。

これをそのままコードにします。まずステップ7の `attachDom` を、次で作成する `prepareDom` に置き換えます。

```ts
// src/render.ts
function performUnitOfWork(fiber: Fiber): Fiber | null {
  attachDom(fiber); // [!code --]
  prepareDom(fiber); // [!code ++]
  makeChildFibers(fiber);
  return nextFiber(fiber);
}
// ……
// 自分の DOM を作り、親の DOM に渡す // [!code --]
function attachDom(fiber: Fiber): void { // [!code --]
  if (!fiber.dom) { // [!code --]
    fiber.dom = createDom(fiber.type, fiber.props); // [!code --]
  } // [!code --]
  if (fiber.parent && fiber.parent.type !== "ROOT") { // [!code --]
    appendChild(fiber.parent.dom!, fiber.dom); // [!code --]
  } // [!code --]
} // [!code --]
```

`prepareDom` は以下のようになります。

```ts
// src/render.ts
let currentRoot: Fiber | null = null; // 今の画面の木

let changed: Fiber[] = []; // 追加か書き換えが要るFiber // [!code ++]

// ……
// 自分のDOMを用意する。画面にあるDOMには触らず、することを changed に書いておく // [!code ++]
function prepareDom(fiber: Fiber): void { // [!code ++]
  if (fiber.type === "ROOT") return; // [!code ++]
  if (fiber.alternate) { // [!code ++]
    // 前回もいた。違いがあればメモ // [!code ++]
    if (propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber); // [!code ++]
    return; // [!code ++]
  } // [!code ++]
  fiber.dom = createDom(fiber.type, fiber.props); // [!code ++]
  if (isNew(fiber.parent!)) { // [!code ++]
    appendChild(fiber.parent!.dom!, fiber.dom); // 親は画面の外 // [!code ++]
  } else { // [!code ++]
    changed.push(fiber);                        // 親は画面にある // [!code ++]
  } // [!code ++]
} // [!code ++]

// DOMがまだ画面の外にあるか // [!code ++]
function isNew(fiber: Fiber): boolean { // [!code ++]
  return fiber.type !== "ROOT" && fiber.alternate === null; // [!code ++]
} // [!code ++]
```

途中で呼んでいる `propsChanged` は、前回と今回の `props` に違いがあるかを調べる関数です。`dom.ts` に定義しますが、まだ作っていません。このあとの「反映する」で実装します。

`prepareDom` は、3つの場合に分かれます。

1. **前回もいた**：DOMは、もう画面にあります。書き換えるとすぐ見えてしまうので、`props` が違えば `changed` にメモするだけにします。
2. **新しくて、親も画面の外**：DOMを作って、その場で親に足します。
3. **新しくて、親は画面にある**：DOMは作りますが、足すのは後回しにして、`changed` にメモします。

2と3を見分けるのが `isNew` です。DOMがまだ画面の外にあるかを調べます。

::: info 補足：`isNew` で `ROOT` を除く理由
`isNew` には、`fiber.type !== "ROOT"` という条件が付いています。

```ts
// src/render.ts の isNew の中
return fiber.type !== "ROOT" && fiber.alternate === null;
```

前回の姿（`alternate`）がなければ新しい、だけで足りそうですが、ROOTだけは例外です。

ROOTのDOMは、自分で作ったものではなく、`index.html` に最初から書いてある `<div id="root">` です。最初の表示では `alternate` が `null` なのに、DOMはもう画面にあります。`ROOT` を「画面の外」と間違えると、`prepareDom` がその場で `appendChild` を行い、計算の途中で画面に出てしまいます。ステップ7で、親が `ROOT` のときだけつながなかったのと、同じ理由です。
:::

### 反映する

メモができたので、反映する側の `commitRoot` も変えます。まるごと入れ替えるのをやめて、メモしたものだけを反映します。

```ts
// src/render.ts
import { appendChild, createDom, replaceContent } from "./dom"; // [!code --]
import { appendChild, createDom, propsChanged, updateDom } from "./dom"; // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  replaceContent(root.dom!, root.child!.dom!); // [!code --]
  console.log(`変更: ${changed.length} 件`); // [!code ++]
  for (const fiber of changed) { // [!code ++]
    if (fiber.alternate) { // [!code ++]
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props); // 書き換え // [!code ++]
    } else { // [!code ++]
      appendChild(fiber.parent!.dom!, fiber.dom!); // 追加 // [!code ++]
    } // [!code ++]
  } // [!code ++]
  changed = []; // [!code ++]
  currentRoot = root; // 今回の木が、次の比較相手になる
}
```

`dom.ts` には、関数を2つ足します。1つは、`prepareDom` で先に使った `propsChanged` です。もう1つの `updateDom` は、前回と今回で違う `props` だけを付け直します。

```ts
// src/dom.ts

// children 以外の props に違いがあるか // [!code ++]
export function propsChanged(prev: Props, next: Props): boolean { // [!code ++]
  for (const key of Object.keys({ ...prev, ...next })) { // [!code ++]
    if (key !== "children" && prev[key] !== next[key]) return true; // [!code ++]
  } // [!code ++]
  return false; // [!code ++]
} // [!code ++]

// 前回と今回で違う props だけを、dom に反映する // [!code ++]
export function updateDom(dom: Node, prev: Props, next: Props): void { // [!code ++]
  for (const key of Object.keys({ ...prev, ...next })) { // [!code ++]
    if (key === "children" || prev[key] === next[key]) continue; // [!code ++]
    setProp(dom, key, prev[key], next[key]); // [!code ++]
  } // [!code ++]
} // [!code ++]
```

キーを両方から集めているのは、なくなった `props` にも気づくためです。

`setProp` は、`props` を1つだけ付け直します。ステップ3の `setProps` の代わりになるので、入れ替えます。使わなくなった `replaceContent` も消しておきます。

```ts
// src/dom.ts
export function createDom(type: string, props: Props): Node {
  // ……
  setProps(dom, props); // [!code --]
  updateDom(dom, { children: [] }, props); // 前回は空、とみなして全部付ける // [!code ++]
  return dom;
}
// ……
function setProps(dom: HTMLElement, props: Props): void { // [!code --]
  for (const [key, value] of Object.entries(props)) { // [!code --]
    if (key === "children") continue; // [!code --]
    if (key.startsWith("on") && typeof value === "function") { // [!code --]
      // イベント：onClick → "click" // [!code --]
      dom.addEventListener(key.slice(2).toLowerCase(), value); // [!code --]
    } else if (key in dom) { // [!code --]
      // DOM プロパティにある名前：そのまま代入（className、htmlFor、checked など） // [!code --]
      (dom as any)[key] = value; // [!code --]
    } else if (value !== false && value !== null && value !== undefined) { // [!code --]
      // プロパティにない名前（data-*、aria-* など）：HTML の属性として付ける // [!code --]
      dom.setAttribute(key, value === true ? "" : String(value)); // [!code --]
    } // [!code --]
  } // [!code --]
} // [!code --]
// props を1つだけ反映する。next が undefined なら、なくなったという意味 // [!code ++]
function setProp(dom: Node, key: string, prev: any, next: any): void { // [!code ++]
  if (key.startsWith("on") && (typeof prev === "function" || typeof next === "function")) { // [!code ++]
    const name = key.slice(2).toLowerCase(); // [!code ++]
    if (typeof prev === "function") dom.removeEventListener(name, prev); // [!code ++]
    if (typeof next === "function") dom.addEventListener(name, next); // [!code ++]
  } else if (key in dom) { // [!code ++]
    const value = next ?? ""; // [!code ++]
    if ((dom as any)[key] !== value) (dom as any)[key] = value; // [!code ++]
  } else if (next === false || next === null || next === undefined) { // [!code ++]
    (dom as Element).removeAttribute(key); // [!code ++]
  } else { // [!code ++]
    (dom as Element).setAttribute(key, next === true ? "" : String(next)); // [!code ++]
  } // [!code ++]
} // [!code ++]
// ……
export function replaceContent(container: Node, child: Node): void { // [!code --]
  (container as Element).replaceChildren(child); // [!code --]
} // [!code --]
```

場合分けは `setProps` と同じですが、前回の値があるので、次の3つに気をつけています。

1. イベントは、古い関数を外してから付ける。外さないと、1回のクリックで何度も呼ばれます。
2. DOMの今の値と同じなら、代入しない。入力欄の `value` は、打った時点でDOMのほうが先に新しくなっているので、入れ直す必要がありません。
3. なくなった `props` には、`undefined` ではなく空の文字を入れる。`className` などに `undefined` を代入すると、`"undefined"` という文字になってしまいます。

### 動かしてみる

それでは、動かしてみましょう。入力欄に `hello` と打ってから、`+1` を押してみます。

![入力欄に hello が入り、枠が付いたまま count が 1 になっている。Consoleは「変更: 2 件」](./img/run-08-reuse.png){.run style="width:304px"}

フォーカスが外れず、続けて打てるようになりました！　`+1` を押しても、入力欄はそのままです。

Consoleには「変更: 2 件」と出ています。

変わるのは数字1つのはずなのに、2件です。もう1件は、入力欄の `onInput` でした。`(e) => …` と書いた関数は `pageView` を呼ぶたびに新しく作られるので、中身が同じでも `!==` で「違う」と判定されます。Reactの `useCallback` が何のためにあるのか、ここで少し見えてきます。

では、ほかのボタンはどうでしょうか。「1件消す」と「大きさ」を、順に押してみます。

![1件消すと「残り2件」なのに3件並んでいる。大きさを押すと、上の count: 1 が残ったまま、いちばん下に大きな count: 1 が出る](./img/run-08-left.png){.run style="width:554px"}

「1件消す」では、残り2件なのに、3件並んでいます。「大きさ」では、古い `<p>` は残ったままで、新しい `<h1>` はいちばん下に出てしまいました。順番に直していきます。

## 8-3：余ったものを消す

まず、なくなった要素を、画面から消せるようにします。前回いて、今回いないものを `deleted` という配列に集めて、反映のときに外します。

消すものを見つけるのは、`makeChildFibers` の仕事です。8-1で書いたとおり、この関数は、受け取ったFiberの子を `for` で1つずつ走査しながら、同じ順番にいる前回の子と比べています。

今は、比べた結果を新しい子のためにしか使っていません。相手になれなかった前回の子には、何もしないまま走査が終わります。だから、画面に残ってしまいます。

では、子を走査しているあいだの、どこで「この前回の子は消す」と気づけるのでしょうか。「大きさ」を押して `<div>` の子を走査するときと、「1件消す」を押して `<ul>` の子を走査するときを、図にしてみます。`for` は、新しい子を左から順に見ていきます。

![消すFiberは、子を走査する for の中と、for の後の2か所で見つかる](./img/deleted-cases.svg)

1. **種類が違う**：`h1` の番で、前回の `p` と比べて違うと分かります。`for` の中で見つかります。
2. **相手がいない**：新しい子を全部見終わっても、前回の `li 2` が残っています。`for` が終わったあとで見つかります。

`makeChildFibers` に、この2か所を足します。

```ts
// src/render.ts
let changed: Fiber[] = []; // 追加か書き換えが要るFiber
let deleted: Fiber[] = []; // 消すFiber（前回の木のもの） // [!code ++]
// ……
function makeChildFibers(fiber: Fiber): void {
  // ……
    if (old) {
      old.alternate = null; // ここでも前々回の木を切り離す
      if (!same) deleted.push(old); // 1. 種類が違った // [!code ++]
      old = old.sibling;    // 前回の子も1つ進める
    }
    // ……
    prev = newFiber;
  }
  for (; old; old = old.sibling) deleted.push(old); // 2. 余った // [!code ++]
}
```

`changed` と配列を分けているのは、行う操作が違うからです。`changed` に入るのは今回の木のFiberで、書き換えるか、足します。`deleted` に入るのは前回の木のFiberで、外すだけです。

反映するときは、追加より先に消します。いなくなるものを先に外しておけば、残っているものだけを見て、足す場所を考えられます。

```ts
// src/render.ts
import { appendChild, createDom, propsChanged, updateDom } from "./dom"; // [!code --]
import { appendChild, createDom, propsChanged, removeChild, updateDom } from "./dom"; // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  console.log(`変更: ${changed.length} 件`); // [!code --]
  console.log(`変更: ${changed.length} 件、削除: ${deleted.length} 件`); // [!code ++]
  for (const fiber of deleted) { // [!code ++]
    removeChild(fiber.parent!.dom!, fiber.dom!); // [!code ++]
  } // [!code ++]
  for (const fiber of changed) {
  // ……
  changed = [];
  deleted = []; // [!code ++]
  currentRoot = root; // 今回の木が、次の比較相手になる
}
```

`dom.ts` には、画面から外す関数を足します。

```ts
// src/dom.ts

export function removeChild(parent: Node, child: Node): void { // [!code ++]
  parent.removeChild(child); // [!code ++]
} // [!code ++]
```

子孫まで `deleted` に入れる必要はありません。いちばん上を外せば、中身も一緒に消えます。

### 名前を、今の仕事に合わせる

動かす前に、`makeChildFibers` の名前を変えておきます。

ステップ5で作ったときは、子のFiberを作るだけの関数でした。今は、前回の子と比べて、DOMを引き継ぐか、新しく作るか、消すかまで決めています。「子のFiberを作る」という名前では、消すものを集めていることが伝わりません。

そこで、`reconcileChildren` に変えます。reconcileは「2つを突き合わせて、食い違いをなくす」という意味です。本物のReactでも、同じ仕事をする関数はこの名前です。

```ts
// src/render.ts
function performUnitOfWork(fiber: Fiber): Fiber | null {
  prepareDom(fiber);
  makeChildFibers(fiber); // [!code --]
  reconcileChildren(fiber); // [!code ++]
  return nextFiber(fiber);
// ……
// props.children から、すぐ下の子のFiberを作る // [!code --]
function makeChildFibers(fiber: Fiber): void { // [!code --]
// props.children と前回の子を比べて、子のFiberを作る。いなくなった子は deleted に入れる // [!code ++]
function reconcileChildren(fiber: Fiber): void { // [!code ++]
```

### 動かしてみる

もう一度、「1件消す」と「大きさ」を順に押してみます。

![1件消すと2件になる。大きさを押すと、上の count: 1 が消えて、いちばん下に大きな count: 1 が出る](./img/run-08-deleted.png){.run style="width:554px"}

「1件消す」で、ちゃんと2件になりました。「大きさ」でも、古い `<p>` は消えましたが、`<h1>` はまだいちばん下です。

## 8-4：正しい場所に入れる

残るは、入れる場所です。新しい要素が、いちばん下ではなく、本来の場所に入るようにします。`appendChild` は、末尾にしか足せません。代わりに「このノードの前に入れる」`insertBefore` を使います。

### 目印にするノードを決める

`insertBefore` を使うには、「どのノードの前か」を示す目印が要ります。DOM操作のAPIの仕様上、**目印にできるのは、すでに画面にあるノードだけです**。まだ画面にないノードを渡しても、その前がどこなのか決まらないので、エラーになります。

そこで、入れる前に、**すでに画面にあるノードの中から、目印を1つ決めます**。そのための関数が、これから作る `nextDomOnPage` です。

探すのは、新しい要素の後ろに並ぶ兄弟です。後ろの兄弟のうち、画面にある最初のものの前に入れれば、正しい場所に入ります。「大きさ」を押したときなら、こうなります。

```txt
<h1>       … これから入れる
<button>   … もう画面にある（目印）
<button>
```

これをコードにします。

```ts
// src/render.ts

// 後ろの兄弟のうち、もう画面にある最初のDOM（なければ null） // [!code ++]
function nextDomOnPage(fiber: Fiber): Node | null { // [!code ++]
  for (let f = fiber.sibling; f; f = f.sibling) { // [!code ++]
    if (!isNew(f)) return f.dom; // [!code ++]
  } // [!code ++]
  return null; // [!code ++]
} // [!code ++]
```

すぐ隣の兄弟も新しいことがあります。それはまだ画面にないので目印にはできません。飛ばして、次の兄弟を見ます。

最後まで見つからなければ、`null` を返します。後ろに画面のノードが1つもないので、入れる場所は末尾です。`insertBefore` は、目印が `null` なら末尾に足してくれるので、そのまま渡せます。

::: info 補足：「○番目に入れる」ではだめなの？
「先頭に入れる」「3番目に入れる」のように、番号で頼めれば簡単です。後ろの兄弟を探す必要もありません。

ですが、DOMにそういう操作はありません。DOMの子は配列ではなく、`firstChild` と `nextSibling` でつながったリストです。だから、場所は番号ではなく「どのノードの前か」で指定します。
:::

`nextDomOnPage` は、`render.ts` の最後に足します。`commitRoot` では、追加の行を差し替えて、決めた目印を `insertBefore` に渡します。

```ts
// src/render.ts
import { appendChild, createDom, propsChanged, removeChild, updateDom } from "./dom"; // [!code --]
import { appendChild, createDom, insertBefore, propsChanged, removeChild, updateDom } from "./dom"; // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  // ……
    } else {
      appendChild(fiber.parent!.dom!, fiber.dom!); // 追加 // [!code --]
      insertBefore(fiber.parent!.dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加 // [!code ++]
    }
```

`dom.ts` には、`insertBefore` を呼ぶ関数を足します。

```ts
// src/dom.ts

// parent の中の、before の前に child を入れる（before が null なら末尾） // [!code ++]
export function insertBefore(parent: Node, child: Node, before: Node | null): void { // [!code ++]
  parent.insertBefore(child, before); // [!code ++]
} // [!code ++]
```

新しい `<h1>` の中の文字は、画面の外にいるうちに `<h1>` へ足してあります。だから、`<h1>` を1回入れるだけで、中の文字も一緒に画面に出ます。

### 動かしてみる

それでは、「大きさ」を何度か押してみます。

![大きさを押すたびに、いちばん上の count: 1 が大きくなり、また元に戻る](./img/run-08-place.png){.run style="width:554px"}

元の場所に出るようになりました！

ここまでの部品がどう動いているのか、「大きさ」を1回押したときの流れを通しで見てみましょう。「進む」で1つずつ進みます。画面のDOMが変わるのは、反映に入ってからだけです。

<CommitPlayer />

## 8-5：連打するとこわれる

これで完成……と言いたいところですが、もう1つ問題が残っています。一覧を2万件に戻してみましょう。

```ts
// src/main.ts
const state: State = {
  // ……
  items: Array.from({ length: 3 }, (_, i) => `項目 ${i}`), // しばらく3件にする // [!code --]
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`), // [!code ++]
```

「大きさ」を連打すると、`count` の行が消えて、Consoleにエラーが出ます。

![count の行がなくなり、Consoleに removeChild のエラーが出ている](./img/run-08-broken.png){.run style="width:384px"}

「外そうとしたノードは、もうここにいない」と言われています。何が起きているのでしょうか。

2万件もあると、計算が終わる前に次のクリックが来ます。そのとき、作りかけの木は捨てて、最初からやり直します。ところが、**メモのほうは捨てていませんでした**。

`<h1>` が出ている状態から、素早く3回押すとこうなります。

| 押した回 | 次の画面 | `deleted` |
| --- | --- | --- |
| 1回目（途中で捨てた） | `<p>` | `h1` |
| 2回目（途中で捨てた） | `<h1>` | `h1` |
| 3回目（最後まで計算した） | `<p>` | `h1`, `h1` |

同じ `<h1>` を2回外そうとして、2回目でエラーになります。そこで止まるので、新しい `<p>` も入りません。

分かってしまえば、直すのは2行です。描画を始めるときに、メモも空にします。

```ts
// src/render.ts
function startRender(el: MiniElement, container: Element): void {
  // ……
  if (currentRoot) currentRoot.alternate = null; // 前々回の木は、もう要らない
  changed = []; // [!code ++]
  deleted = []; // [!code ++]
  nextUnitOfWork = wipRoot;
}
```

もう一度、同じように連打してみます。

![同じように連打しても、count の行が残り、エラーも出ていない](./img/run-08-fixed.png){.run style="width:384px"}

連打しても、エラーは出なくなりました。作業を途中で捨てられるようにしたら、作業中にためたものも一緒に捨てる必要がある、ということでした。

## 2万件で測ってみる

最後に、ステップ7と比べてみます。`+1` を8回押したときの値です。

| | ステップ7 | ステップ8 |
| --- | --- | --- |
| 反映したもの | 全部を入れ替え | 2件 |
| 画面が固まった最長の時間 | 250〜530 ms | 17〜33 ms |
| 計算が終わるまでの時間 | 50〜150 ms | 16〜127 ms |

（ヘッドレスのChromeで測定）

固まる時間は10分の1ほどになりました。

一方で、計算の時間はそれほど減っていません。何も変わっていない `<li>` も、2万件すべてを見比べているからです。それでも固まらないのは、ステップ6で計算を5msごとに区切っておいたおかげです。

## まだ残っていること

画面を固めず、違うところだけを更新する `render` ができました。第2部はここまでです。

同じ順番どうしで比べているので、一覧の**先頭**を1件消すと、残りが全部1つずつずれて「ほぼ全部が変わった」ことになります。これを直すのが、Reactの `key` です。

本物のReactでも、比べるところは `reconcileChildren`、反映するところは `commitRoot` という、同じ名前の関数です。どちらも `react-reconciler` というパッケージにあります。

次へ：[ステップ9：関数コンポーネント](./09-function-component)
