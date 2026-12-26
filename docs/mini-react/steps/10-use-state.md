# ステップ10：useState

## このステップでやること

ステップ9で、画面を `Count` や `Item` といったコンポーネントに分けられるようになりました。

ただ、コンポーネントは受け取ったものを表示するだけです。数も、入力した文字も、`main.ts` の `state` に置いて、上から全部渡しています。

このステップで、コンポーネントが**自分の状態を持てる**ようになります。`main.ts` の `state`・`actions`・`update` は、なくなります。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 10-1 | ローカル変数で試す | 足りないものが分かる |
| 10-2 | `useState`、`rerender` | `const [n, setN] = useState(0)` |
| 10-3 | `hooks` | 1つのコンポーネントが、状態をいくつも持てる |
| 10-4 | 画面の書き直し | 同じコンポーネントを並べても、それぞれが状態を持つ |
| 10-5 | `setState` の手直し | `setCount((c) => c + 1)` |
| 10-6 | `callComponent` | サーバーでも `useState` が使える |

## 10-1：ローカル変数ではだめなのか

コンポーネントに、自分の数を持たせてみます。まず、いちばん素直に、関数の中の変数に入れる書き方を試して、何が足りないのかを見つけましょう。

`Page.mx` に、実験用のコンポーネントを足してみます。

```ts
// ui/Page.mx
// 実験用のカウンター // [!code ++]
function Counter() { // [!code ++]
  let n = 0; // [!code ++]
  return jsx{ <button onClick={() => { n = n + 1; console.log(n); }}>カウンター: {n}</button> }; // [!code ++]
} // [!code ++]

// 画面全体
export function Page({ state, actions }: { state: State; actions: Actions }) {
```

これを、`Page` の中に置きます。

```html
<!-- ui/Page.mx の Page の中 -->
      <Count count={state.count} big={state.big} />
      <Counter /> <!-- [!code ++] -->
```

それでは、動かしてみましょう。「カウンター」を2回、`+1` を1回、もう一度「カウンター」を1回押します。

![カウンターを2回押すとConsoleに1、2と出るが、ボタンは「カウンター: 0」のまま。+1 のあとにもう1回押すと、Consoleにまた1と出る](./img/run-10-local.png){.run style="width:594px"}

困ったことが2つ見つかりました。

1. **画面が変わらない**：`n` が変わっても、ライブラリはそれを知りません。
2. **値が消える**：`+1` のあとに押すと、Consoleは3ではなく、また1です。描画し直すと、`Counter` がもう一度呼ばれて、`let n = 0` からやり直しになります。

必要なのは、呼び出しをまたいで**残る置き場所**と、変えたら**描画し直してくれる関数**です。`useState` が `[値, 変える関数]` の2つを返すのは、このためです。

## 10-2：Fiberに置く

そこで、値を残しておき、変えたら描画し直してくれる関数、`useState` を作ります。まずは、1つのコンポーネントに1つだけ状態を持てるようにします。

コンポーネントの関数は毎回呼び直され、Fiberも毎回作り直されます。それでもFiberには、前回の自分を指す `alternate` があります。状態を入れた**箱**をFiberに持たせて、前回から受け取れば、値が残ります。`dom` を引き継いだのと同じ形です。

もう1つ、決めることがあります。`useState` は、**どのFiberの箱**を使えばよいのでしょうか。

`<Counter />` を2つ並べれば、Fiberも2つでき、箱も1つずつ持ちます。使うFiberを間違えると、もう片方のコンポーネントの数を読み書きしてしまいます。ところが、コンポーネントの中に書くのは `useState(0)` だけです。どのFiberのコンポーネントから呼ばれたのかは、引数を見ても分かりません。

そこで、「今、どのFiberの関数を呼んでいるか」を、ライブラリの側がグローバル変数で持っておきます。名前は `currentFiber` です。`render.ts` が、コンポーネントの関数を呼ぶ直前に、そのFiberを入れます。`useState` が呼ばれるのは、その関数が動いている間なので、`currentFiber` を見れば、どのFiberの箱を使えばよいかが分かります。

まず、Fiberに箱を持たせます。項目の名前は `hook` です。

```ts
// src/render.ts
export type Fiber = {
  // ……
  alternate: Fiber | null; // 前回の画面で、同じ場所にいたFiber。なければ null
  hook: Hook | null; // コンポーネントの状態。なければ null // [!code ++]
}

// 状態を入れる箱。前回のFiberから引き継ぐ // [!code ++]
export type Hook = { state: any }; // [!code ++]
```

Fiberを作っているのは、`startRender` と `reconcileChildren` です。どちらも、最初は `null` にしておきます。

```ts
// src/render.ts
function startRender(el: MiniElement, container: Element): void {
  // ……
    alternate: currentRoot,
    hook: null, // [!code ++]
  };
// ……
function reconcileChildren(fiber: Fiber): void {
  // ……
      alternate: same ? old : null,
      hook: null, // [!code ++]
    };
```

コンポーネントの関数を呼ぶのは `childElements` なので、その直前で `currentFiber` に入れます。

```ts
// src/render.ts
let currentFiber: Fiber | null = null; // 今、関数を呼んでいるFiber // [!code ++]

// 子の要素の一覧。関数なら、ここで呼ぶ
function childElements(fiber: Fiber): MiniElement[] {
  if (typeof fiber.type === "function") return [fiber.type(fiber.props)]; // [!code --]
  if (typeof fiber.type === "function") { // [!code ++]
    currentFiber = fiber; // [!code ++]
    return [fiber.type(fiber.props)]; // [!code ++]
  } // [!code ++]
  return fiber.props.children;
}
```

`useState` は、`childElements` のすぐ下に作ります。`currentFiber` の前回の箱を引き継ぎ、なければ新しく作ります。返すのは、箱の中の値と、それを変える `setState` です。値をFiberに直接書かず、箱に入れているのは、Fiberが毎回作り直されるからです。前の描画で作った `setState` が呼ばれても、同じ箱に書けば、次のFiberから読めます。

```ts
// src/render.ts
// 今の値と、値を変えて描画し直す関数を返す // [!code ++]
export function useState<T>(initial: T): [T, (next: T) => void] { // [!code ++]
  const fiber = currentFiber!; // [!code ++]
  const hook: Hook = fiber.alternate?.hook ?? { state: initial }; // 前回の箱。なければ作る // [!code ++]
  fiber.hook = hook; // [!code ++]
  const setState = (next: T) => { // [!code ++]
    hook.state = next; // [!code ++]
    rerender(); // [!code ++]
  }; // [!code ++]
  return [hook.state, setState]; // [!code ++]
} // [!code ++]
```

`setState` が呼んでいる `rerender` は、その下に作ります。前回と同じ要素で、もう一度 `render` を呼びます。`wipRoot` を先に見るのは、描画の途中なら、そちらのほうが新しいからです。

```ts
// src/render.ts
// 今と同じ要素で、ROOT から描画し直す // [!code ++]
function rerender(): void { // [!code ++]
  const root = (wipRoot ?? currentRoot)!; // [!code ++]
  render(root.props.children[0], root.dom as Element); // [!code ++]
} // [!code ++]
```

`rerender` が渡す要素は、前回とまったく同じ `<Page … />` です。それでも画面が変わるのは、`Counter` が呼ばれたときに、箱の中身が変わっているからです。

`Counter` を、`useState` で書き直します。

```ts
// ui/Page.mx
import * as MiniReact from "../src/mini-react";
import { useState } from "../src/render"; // あとで場所を変える // [!code ++]
// ……
function Counter() {
  let n = 0; // [!code --]
  return jsx{ <button onClick={() => { n = n + 1; console.log(n); }}>カウンター: {n}</button> }; // [!code --]
  const [n, setN] = useState(0); // [!code ++]
  return jsx{ <button onClick={() => setN(n + 1)}>カウンター: {n}</button> }; // [!code ++]
```

### 動かしてみる

それでは、動かしてみましょう。「カウンター」を2回押してから、`+1` を押します。

![カウンターを2回押すと「カウンター: 2」。続けて +1 を押しても 2 のまま残っている](./img/run-10-state.png){.run style="width:594px"}

「カウンター」を押すと増え、`+1` を押しても値が残ります。状態を持てました！

何が起きているのか、1回押したときの流れを見てみましょう。

<HookPlayer />

`n` に入っているのは、**描画したとき（`useState` を呼んだとき）に箱から読んだ値**です。`setN` が書き換えるのは箱のほうで、`n` ではありません。10-5で、この違いが効いてきます。

## 10-3：いくつも持てるようにする

次は、1つのコンポーネントで `useState` を何度も呼べるようにします。今のままだとどうなるかを見るために、`Counter` に、増やす量も持たせてみます。

```ts
// ui/Page.mx
function Counter() {
  const [n, setN] = useState(0);
  return jsx{ <button onClick={() => setN(n + 1)}>カウンター: {n}</button> }; // [!code --]
  const [step, setStep] = useState(10); // [!code ++]
  return jsx{ // [!code ++]
    <p> // [!code ++]
      <button onClick={() => setN(n + step)}>カウンター: {n}</button> // [!code ++]
      <button onClick={() => setStep(step + 1)}>増やす量: {step}</button> // [!code ++]
    </p> // [!code ++]
  }; // [!code ++]
```

「カウンター」を押すたびに、10ずつ増えれば正解です。実際に押していくと、こうなりました。

```txt
カウンター: 0    増やす量: 10
カウンター: 10   増やす量: 10
カウンター: 20   増やす量: 20   … 増やす量まで変わった
カウンター: 40   増やす量: 40
```

箱が1つしかないので、2つの `useState` が同じ箱を使っています。最初だけ別々に見えるのは、前回の箱がまだなく、それぞれの最初の値を使うからです。

箱を配列に並べて、**何番目に呼ばれた `useState` か**で見分けましょう。

まず、Fiberが持つ箱を、1つの `hook` から配列の `hooks` に変えます。

```ts
// src/render.ts
export type Fiber = {
  // ……
  hook: Hook | null; // コンポーネントの状態。なければ null // [!code --]
  hooks: Hook[]; // コンポーネントの状態。useState を呼んだ順に並ぶ // [!code ++]
}
// ……
function startRender(el: MiniElement, container: Element): void {
  // ……
    hook: null, // [!code --]
    hooks: [], // [!code ++]
  };
```

子のFiberを作る `reconcileChildren` では、前回と同じコンポーネントなら、配列ごと引き継ぎます。`dom` とそっくりの1行です。

```ts
// src/render.ts
function reconcileChildren(fiber: Fiber): void {
  // ……
      hook: null, // [!code --]
      hooks: same ? old!.hooks : [], // [!code ++]
    };
```

次に、何番目の `useState` かを数える `hookIndex` を用意します。

```ts
// src/render.ts
let currentFiber: Fiber | null = null; // 今、関数を呼んでいるFiber
let hookIndex = 0; // その中で、次の useState が何番目か // [!code ++]
// ……
function childElements(fiber: Fiber): MiniElement[] {
  if (typeof fiber.type === "function") {
    currentFiber = fiber;
    hookIndex = 0; // [!code ++]
```

コンポーネントを呼ぶ直前に `0` に戻しているのは、番号をコンポーネントごとに数えるためです。戻さないと、2つ目のコンポーネントが、前のコンポーネントの続きの番号から始まってしまいます。

最後に、`useState` で、自分の番号の箱を使うようにします。

```ts
// src/render.ts
export function useState<T>(initial: T): [T, (next: T) => void] {
  const fiber = currentFiber!; // [!code --]
  const hook: Hook = fiber.alternate?.hook ?? { state: initial }; // 前回の箱。なければ作る // [!code --]
  fiber.hook = hook; // [!code --]
  const hooks = currentFiber!.hooks; // [!code ++]
  const i = hookIndex++; // [!code ++]
  if (i === hooks.length) hooks.push({ state: initial }); // 初めて呼ばれたときだけ作る // [!code ++]
  const hook = hooks[i]; // [!code ++]
```

前回の箱は、`reconcileChildren`でFiberを作ったときにもう引き継いでいます。だから、`alternate` を見に行く必要はなくなりました。`i` が `hooks.length` と同じなら、その番号の箱はまだないので、最初の値で作ります。

### 動かしてみる

もう一度、「カウンター」を3回押してみます。

![カウンターを3回押すと「カウンター: 30」「増やす量: 10」](./img/run-10-hooks.png){.run style="width:304px"}

「カウンター」だけが10ずつ増え、「増やす量」は10のままですね！

::: info 補足：`if` の中で `useState` を呼んではいけないのは、なぜ？
箱を、`hooks` の何番目かでしか見分けていないからです。今書いたコードの、ここで決まります。

```ts
// src/render.ts の useState の中
const i = hookIndex++; // 呼ばれた順番だけで決まる
// ……
const hook = hooks[i];
```

たとえば、大きいときだけ `useState` を1つ多く呼ぶと、こうなります。

```txt
大きくないとき  [ big, count ]
大きいとき      [ big, "大きい" のつもり（実は count の箱）, count のつもり（新しい箱） ]
```

箱は消えていませんが、**1つずれた箱を読んで**しまいます。「hooksは、コンポーネントのいちばん上で、いつも同じ順番で呼ぶ」という決まりは、このずれを防ぐためのものです。
:::

## 10-4：状態を、コンポーネントに引っ越す

`useState` が使えるようになったので、画面全体を書き直します。`main.ts` に置いていた状態を、全部、コンポーネントの中へ移しましょう。

状態は、**使うコンポーネントを全部含む、いちばん下のコンポーネント**に置きます。

| 状態 | 使うところ | 置くコンポーネント |
| --- | --- | --- |
| `count`、`big` | 数の表示と、そのボタン | `Count` |
| `text` | 入力欄と、あいさつの行 | 両方を含む `Greeting` |
| `items` | 一覧と「1件消す」 | `ItemList` |

```tsx
// ui/Page.mx（全部書き換える）
import * as MiniReact from "../src/mini-react";
import { useState } from "../src/render"; // あとで場所を変える

// 数と、その操作
function Count() {
  const [count, setCount] = useState(0);
  const [big, setBig] = useState(false);
  return jsx{
    <section>
      {big
        ? jsx{ <h1>count: {count}</h1> }
        : jsx{ <p>count: {count}</p> }}
      <button onClick={() => setCount(count + 1)}>+1</button>
      <button onClick={() => setBig(!big)}>大きさ</button>
    </section>
  };
}

// 名前の入力欄（状態は持たず、親から受け取る）
function NameInput({ text, setText }: { text: string; setText: (text: string) => void }) {
  return jsx{
    <p>
      <input
        value={text}
        onInput={(e: Event) => setText((e.target as HTMLInputElement).value)} />
    </p>
  };
}

// 入力欄とあいさつ。両方が使うので、text はここに置く
function Greeting() {
  const [text, setText] = useState("");
  return jsx{
    <section>
      <NameInput text={text} setText={setText} />
      <p>こんにちは、{text}</p>
    </section>
  };
}

// 一覧の1行
function Item({ text }: { text: string }) {
  return jsx{ <li>{text}</li> };
}

// 一覧と、その操作
function ItemList({ length }: { length: number }) {
  const [items, setItems] = useState(Array.from({ length }, (_, i) => `項目 ${i}`));
  return jsx{
    <section>
      <button onClick={() => setItems(items.slice(0, -1))}>1件消す</button>
      <ul>
        {items.map((x) => jsx{ <Item text={x} /> })}
      </ul>
    </section>
  };
}

// 画面全体
export function Page() {
  return jsx{
    <div>
      <Count />
      <Count />
      <Greeting />
      <ItemList length={3} />
    </div>
  };
}
```

`main.ts` は、時計の表示と、最初の `render` だけになります。

```ts
// src/main.ts（全部書き換える）
import { Page } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { render } from "./render";

const root = document.getElementById("root")!;

// 画面が描き直されるたびに、フレーム数と「描き直しの間隔の最大値」を表示する
const clock = document.getElementById("clock")!;
let frames = 0;
let last = performance.now();
let longest = 0;

function tick(now: number) {
  frames++;
  longest = Math.max(longest, now - last);
  last = now;
  clock.textContent = `フレーム: ${frames}　最長の間隔: ${longest.toFixed(0)} ms`;
  requestAnimationFrame(tick);  // 次の描き直しの前に、また呼んでもらう
}
requestAnimationFrame(tick);

// クリックのたびに、最大値を測り直す
root.addEventListener("click", () => { longest = 0; });

render(createElement(Page, null), root);
```

`render` を呼ぶのは、最初の1回だけです。（`ssr.ts` に型のエラーが出ますが、10-6で直します）

### 動かしてみる

それでは、2つの `Count` のボタンを、別々に押してみましょう。

![上の count は 2、下の count は 1。上の「大きさ」を押すと、count: 2 のまま大きくなる](./img/run-10-two.png){.run style="width:554px"}

2つの `Count` が、それぞれ自分の数を持つようになりました！　同じ関数でも、Fiberが2つあるので、箱も2組あるからです。

「大きさ」を押しても、数は残ります。`<p>` が `<h1>` に変わってDOMは作り直されますが、`Count` のFiberは同じ場所にいるので、箱は引き継がれます。

## 10-5：`count + 1` を3回

`setState` には、まだ足りないところがあります。それを見るために、1回で3増えるボタンを足してみます。

```html
<!-- ui/Page.mx の Count の中 -->
      <button onClick={() => setCount(count + 1)}>+1</button>
      <button onClick={() => { setCount(count + 1); setCount(count + 1); setCount(count + 1); }}>+3</button> <!-- [!code ++] -->
```

`+3` を1回押すと、こうなりました。

![+3 を1回押したのに、count: 1](./img/run-10-one.png){.run style="width:254px"}

3になってほしいのに、`count` は1です。

`useState` を外して、起きていることを普通の代入で書いてみます。

```ts
// イメージ
const hook = { state: 0 };   // 箱
const count = hook.state;    // 箱から 0 を読んで、別の変数に入れた

hook.state = count + 1;      // 0 + 1
hook.state = count + 1;      // また 0 + 1
hook.state = count + 1;      // また 0 + 1
```

`count` は、描画したとき（`useState` を呼んだとき）に一度読んだだけの、ただの数です。箱の中身が変わっても、ついてきません。

つまり、`useState` が間違った動きをしているわけではありません。足りないのは、コンポーネントを書く人が「箱の**今の値**に1を足して」と頼む方法です。そこで、`setCount` に、値の代わりに関数も渡せるようにしましょう。こう書けるようになることを目指します。

```tsx
// イメージ
setCount((c) => c + 1); // c には、箱の今の値が入る
```

まず、値と関数のどちらも受け取れることを、型で表します。名前は `SetState` です。

```ts
// src/render.ts
export function useState<T>(initial: T): [T, (next: T) => void] {
  // ……
  return [hook.state, setState];
}

// 次の値か、「今の値を受け取って次の値を返す関数」を渡す // [!code ++]
export type SetState<T> = (next: T | ((prev: T) => T)) => void; // [!code ++]
```

次に、`setState` の中身です。箱を持っているのは `setState` なので、関数が渡されたら、箱の今の値で呼びます。返ってきたものが、次の値です。関数でなければ、これまでどおり、そのまま箱に入れます。

```ts
// src/render.ts
// 今の値と、値を変えて描画し直す関数を返す
export function useState<T>(initial: T): [T, (next: T) => void] { // [!code --]
export function useState<T>(initial: T): [T, SetState<T>] { // [!code ++]
  // ……
  const setState = (next: T) => { // [!code --]
    hook.state = next; // [!code --]
  const setState: SetState<T> = (next) => { // [!code ++]
    hook.state = typeof next === "function" // [!code ++]
      ? (next as (prev: T) => T)(hook.state) // [!code ++]
      : next; // [!code ++]
    rerender();
  };
```

画面のほうも、前の値から次の値を作るところを、関数に変えます。

```html
<!-- ui/Page.mx の Count の中 -->
      <button onClick={() => setCount(count + 1)}>+1</button> <!-- [!code --] -->
      <button onClick={() => { setCount(count + 1); setCount(count + 1); setCount(count + 1); }}>+3</button> <!-- [!code --] -->
      <button onClick={() => setBig(!big)}>大きさ</button> <!-- [!code --] -->
      <button onClick={() => setCount((c) => c + 1)}>+1</button> <!-- [!code ++] -->
      <button onClick={() => { setCount((c) => c + 1); setCount((c) => c + 1); setCount((c) => c + 1); }}>+3</button> <!-- [!code ++] -->
      <button onClick={() => setBig((b) => !b)}>大きさ</button> <!-- [!code ++] -->
```

「1件消す」も、同じように変えます。

```html
<!-- ui/Page.mx の ItemList の中 -->
      <button onClick={() => setItems(items.slice(0, -1))}>1件消す</button> <!-- [!code --] -->
      <button onClick={() => setItems((xs) => xs.slice(0, -1))}>1件消す</button> <!-- [!code ++] -->
```

### 動かしてみる

もう一度、`+3` を押してみます。

![+3 を1回押すと count: 3。Consoleの「変更」は1行](./img/run-10-three.png){.run style="width:254px"}

`+3` で、3増えるようになりました。

`setCount` を3回呼んだのに、Consoleの「変更」は1行だけです。3回の `render` は、最後の1つに上書きされるからです。Reactで「バッチング」と呼ばれる動きが、作業ループの形から自然に出てきました。

::: info 補足：`count` を、箱への参照にすればいいのでは？
`+3` が効かなかったのは、`count` が、一度読んだだけの数だったからです。

```ts
// src/render.ts の useState の中
return [hook.state, setState]; // 箱ではなく、中の値を返している
```

それなら、`useState` が数ではなく箱そのものを返せば、いつでも最新の値が読めそうです。

実際、`count.state` のように箱から読む形にすれば、`+3` はそのままで動きます。Vueの `ref` は、この形に近いものです。

それでもReactが値のほうを返すのは、**1回の描画の間、値が変わらない**ようにするためだと考えると分かりやすいです。

| | 値を返す | 箱を返す |
| --- | --- | --- |
| 1ずつ3回足す | `(c) => c + 1` と書く | `count.state + 1` で足りる |
| 描画の途中の値 | 変わらない | 変わりうる |
| 前回との比較 | 値を比べればよい | 同じ箱なので、違いに気づけない |
:::

::: info 補足：コンポーネントの中で、直接 `setCount` を呼ぶとどうなる？
頼んだ描画が、計算されないままになります。たとえば、次のように書いたとします。

```tsx
// 試すだけ
const [count, setCount] = useState(0);
if (count === 1) setCount(10);
```

`+1` を押しても、`1` のまま `10` になりません。もう一度押すと、画面全体がもう1つ、下に増えてしまいます。

原因は、コンポーネントを呼んでいる場所にあります。ステップ6で作った `workLoop` の、この行です。

```ts
// src/render.ts の workLoop の中
nextUnitOfWork = performUnitOfWork(nextUnitOfWork);
```

先に動くのは右側です。この中で `Count` が呼ばれ、`setCount(10)` も動きます。そのあとで、戻り値（次に処理するFiber）が左側に入ります。

この1行の間に、`nextUnitOfWork` の中身は次のように変わります。`+1` で始まった描画の木が「木1」、`setCount(10)` で始まった描画の木が「木2」です。

![nextUnitOfWork は、Count を呼ぶときは木1の Count、setCount(10) で木2の ROOT になり、Count を呼び終わると木1の続きに上書きされる](./img/set-in-render.svg)

`setCount(10)` が入れた木2の `ROOT` は、すぐに木1の続きで上書きされます。だから、木2は一度も処理されません。中身のない木2が「今の画面」として記録されるので、次に押したときは全部が新しい要素とみなされ、もう1つ増えます。

`onClick` の中で呼ぶなら、`workLoop` は動いていないので、上書きされません。

本物のReactは、この場合そのコンポーネントだけを呼び直します。繰り返しが多すぎると `Too many re-renders` というエラーになります。
:::

## 10-6：サーバーでも動かす

状態を持ったコンポーネントを、サーバー側の `renderToString` でも描けるようにします。まず、今のままだとどうなるかを見てみましょう。`ssr.ts` を、今の `Page` に合わせます。

```ts
// src/ssr.ts（全部書き換える）
// Node で実行して、画面を HTML 文字列にして表示する（ブラウザ不要）
import { Page } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";

console.log(renderToString(createElement(Page, null)));
```

実行してみます。

```sh
sh gen.sh && npx tsx src/ssr.ts
```

エラーになりました。

```txt
TypeError: Cannot read properties of null (reading 'hooks')
```

`renderToString` はFiberを作らないので、箱を置く場所がありません。

ただ、コンポーネントは「状態がほしい」と言っているだけで、置き場所には関心がありません。サーバーとブラウザで変わるのは、**だれが描画しているか**です。

| 描画する側 | `useState` がすること |
| --- | --- |
| `render`（ブラウザ） | Fiberの箱から読み、変わったら描画し直す |
| `renderToString`（サーバー） | 1回しか描画しないので、最初の値を返すだけ |

そこで、`useState` を**入口**と**中身**に分けます。入口は `mini-react.ts` に置き、中身は、コンポーネントを呼ぶ側（サーバー・ブラウザ）がそれぞれ差し込みます。

まず、型を用意します。`SetState` は、`render.ts` から引っ越してきます。

```ts
// src/mini-react.ts
export type Component = (props: any) => MiniElement;

// 次の値か、「今の値を受け取って次の値を返す関数」を渡す // [!code ++]
export type SetState<T> = (next: T | ((prev: T) => T)) => void; // [!code ++]
export type UseState = <T>(initial: T) => [T, SetState<T>]; // [!code ++]
```

入口の `useState` は、コンポーネントが呼ぶ関数です。自分では何もせず、`useStateImpl` に入っている中身を呼びます。

```ts
// src/mini-react.ts
// 今使う useState の中身。描画する側が、関数を呼ぶ間だけ入れる // [!code ++]
let useStateImpl: UseState | null = null; // [!code ++]

export function useState<T>(initial: T): [T, SetState<T>] { // [!code ++]
  if (!useStateImpl) throw new Error("useState は、関数コンポーネントの中でだけ呼べます"); // [!code ++]
  return useStateImpl(initial); // [!code ++]
} // [!code ++]
```

続いて、サーバー・クライアントが`useStateImpl`を差し込むための関数`callComponent`を用意します。`callComponent` は、コンポーネントを呼ぶ前に中身を入れ、呼び終わったら `null` に戻します。すなわち、コンポーネントの外で `useState` を呼ぶとエラーになります。`finally` に書いているのは、コンポーネントが途中でエラーを投げたときにも、必ず戻すためです。

```ts
// src/mini-react.ts
// コンポーネントを呼ぶ。その間だけ、useState の中身を impl にする // [!code ++]
export function callComponent(component: Component, props: Props, impl: UseState): MiniElement { // [!code ++]
  useStateImpl = impl; // [!code ++]
  try { // [!code ++]
    return component(props); // [!code ++]
  } finally { // [!code ++]
    useStateImpl = null; // [!code ++]
  } // [!code ++]
} // [!code ++]
```

`render.ts` の `useState` は、名前を `useFiberState` に変えて、差し込む側に回ります。中の処理は変わりません。`SetState` は引っ越したので、ここからは消して、`import` します。

```ts
// src/render.ts
import type { Component, MiniElement, Props } from "./mini-react"; // [!code --]
import { callComponent, type Component, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code ++]
// ……
// 今の値と、値を変えて描画し直す関数を返す // [!code --]
export function useState<T>(initial: T): [T, SetState<T>] { // [!code --]
// useState の中身（ブラウザ用）。値を Fiber に置き、変えたら描画し直す // [!code ++]
function useFiberState<T>(initial: T): [T, SetState<T>] { // [!code ++]
// ……
// 次の値か、「今の値を受け取って次の値を返す関数」を渡す // [!code --]
export type SetState<T> = (next: T | ((prev: T) => T)) => void; // [!code --]
```

コンポーネントを直接呼んでいたところは、`callComponent` に任せて、`useFiberState` を差し込みます。

```ts
// src/render.ts
function childElements(fiber: Fiber): MiniElement[] {
  // ……
    return [fiber.type(fiber.props)]; // [!code --]
    return [callComponent(fiber.type, fiber.props, useFiberState)]; // [!code ++]
```

`renderToString` には、最初の値を返すだけのものを用意します。

```ts
// src/render-to-string.ts
import type { MiniElement, Props } from "./mini-react"; // [!code --]
import { callComponent, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code ++]
// ……
export function renderToString(el: MiniElement): string {
  // ……
    return renderToString(el.type(el.props)); // [!code --]
    return renderToString(callComponent(el.type, el.props, useInitialState)); // [!code ++]
  }
```

その中身が、`useInitialState` です。

```ts
// src/render-to-string.ts

// useState の中身（サーバー用）。1回しか描画しないので、最初の値を返すだけ // [!code ++]
function useInitialState<T>(initial: T): [T, SetState<T>] { // [!code ++]
  return [initial, () => {}]; // [!code ++]
} // [!code ++]
```

コンポーネントが `import` する先も、入口に変えます。

```ts
// ui/Page.mx
import { useState } from "../src/render"; // あとで場所を変える // [!code --]
import { useState } from "../src/mini-react"; // [!code ++]
```

### 動かしてみる

もう一度 `ssr.ts` を動かすと、HTMLが出ます。

```html
<div><section><p>count: 0</p><button>+1</button><button>+3</button><button>大きさ</button></section> …… <ul><li>項目 0</li><li>項目 1</li><li>項目 2</li></ul></section></div>
```

`Page.mx` は `render.ts` のことも `render-to-string.ts` のことも知らないまま、両方で動くようになりました！

## まだ残っていること

`useState` ができました。`main.ts` に手で書いていた状態の管理は、全部なくなりました。

1つ、試してほしいことがあります。一覧の行に「いいね」を付けて、**先頭**から消してみると、いいねの数が隣の行に移ってしまいます。次のステップで直します。

本物のReactでも、`useState` は `react` から `import` しますが、実際の処理は `react-dom` の側にあります。差し込む口は、dispatcherと呼ばれています。

次へ：[ステップ11：key](./11-key)
