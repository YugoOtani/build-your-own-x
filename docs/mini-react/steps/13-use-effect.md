# ステップ13：useEffect

## このステップでやること

次に追加するのは、`useEffect` です。

Reactでは、タイマーを動かしたり、ページのタイトルを変えたりする処理を、`useEffect` に書きます。画面に出た**あと**に動く、値が変わったときだけ動く、後始末もできる、という機能です。このステップでは、これをmini-reactにも追加して、いつ、なぜそのタイミングで動くのかを、仕組みから理解してみましょう。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 13-1 | コンポーネントの中に直接書いてみる | 何に困るかが分かる |
| 13-2 | `useEffect`、`effects` | `useEffect(() => { … })` |
| 13-3 | `runEffects` | `useEffect` の中で `setState` を呼べる |
| 13-4 | `depsChanged` | `useEffect(…, [text])`、`useEffect(…, [])` |
| 13-5 | `cleanup` | 次に動かす前に、前の処理を止められる |
| 13-6 | `stopAllEffects` | コンポーネントが消えたら、処理も止まる |

## 13-1：コンポーネントの中に、直接書いてみる

作る前に、`useEffect` を使わないと何に困るのかを見ておきましょう。

1秒ごとに数えるタイマーを、素直に書いてみます。

```tsx
// 試すだけ
function Timer() {
  const [n, setN] = useState(0);
  setInterval(() => setN((c) => c + 1), 1000);
  return jsx{ <p>タイマー: {n}</p> };
}
```

`Page` に置いて、1秒ごとに見てみます。

```txt
タイマー: 1
タイマー: 3
タイマー: 7
タイマー: 14
タイマー: 27
タイマー: 47
```

どんどん速くなります。`setN` で描画し直すたびに `Timer` が呼ばれて、タイマーが増えていくからです。

しかも、サーバーでも動きます。ページが開かれるたびに、止まらないタイマーが、サーバーの中に1つずつ増えていきます。

コンポーネントの関数は、**画面の形を計算するだけの場所**です。何回呼ばれるかは、描画する側の都合で決まります。外の世界を変える処理は、別の場所に書く必要があります。確かめたら、`Timer` は消してください。

## 13-2：メモしておいて、反映のあとに動かす

そのための場所が、`useEffect` です。画面に出たあとで動かしたい処理を、利用者がこう書けるようにしましょう。

```tsx
// イメージ
useEffect(() => { document.title = "こんにちは"; });
```

渡された関数は、計算中はメモするだけにしておき、画面に出してから動かします。

これは、`changed` と同じ形です。

| | 計算中 | 反映のとき |
| --- | --- | --- |
| DOMの変更 | `changed` にメモ | DOMを変える |
| `useEffect` の処理 | `effects` にメモ | DOMを変えたあとに動かす |

計算が途中で捨てられたら、`effects` も一緒に捨てます。画面に出なかった分は、動きません。

入口は、`useState` と同じく `mini-react.ts` に置きます。ステップ10では、描画する側が `useState` の中身を1つ差し込んでいました。今度は `useEffect` の中身も要るので、2つをまとめた型 `HookImpl` を作ります。

```ts
// src/mini-react.ts
export type UseState = <T>(initial: T) => [T, SetState<T>];

// 画面に反映したあとに動かす処理 // [!code ++]
export type Effect = () => void; // [!code ++]
export type UseEffect = (run: Effect) => void; // [!code ++]

// hooks の中身をまとめたもの。描画する側（ブラウザ用とサーバー用）が1つずつ用意する // [!code ++]
export type HookImpl = { useState: UseState; useEffect: UseEffect }; // [!code ++]
```

差し込まれた中身を入れておく変数も、`HookImpl` をまとめて入れる `hookImpl` に変えます。中身が入っているかどうかは、どちらのhooksでも確かめるので、`currentImpl` という関数に切り出します。

```ts
// src/mini-react.ts
// 今使う useState の中身。描画する側が、関数を呼ぶ間だけ入れる // [!code --]
let useStateImpl: UseState | null = null; // [!code --]
// 今使う hooks の中身。描画する側が、関数を呼ぶ間だけ入れる // [!code ++]
let hookImpl: HookImpl | null = null; // [!code ++]

function currentImpl(): HookImpl { // [!code ++]
  if (!hookImpl) throw new Error("hooks は、関数コンポーネントの中でだけ呼べます"); // [!code ++]
  return hookImpl; // [!code ++]
} // [!code ++]
```

入口の `useState` は、`currentImpl` を通して中身を呼ぶ形に変えます。`useEffect` の入口も、同じ形で足します。

```ts
// src/mini-react.ts
export function useState<T>(initial: T): [T, SetState<T>] {
  if (!useStateImpl) throw new Error("useState は、関数コンポーネントの中でだけ呼べます"); // [!code --]
  return useStateImpl(initial); // [!code --]
  return currentImpl().useState(initial); // [!code ++]
}

export function useEffect(run: Effect): void { // [!code ++]
  currentImpl().useEffect(run); // [!code ++]
} // [!code ++]
```

`callComponent` は、差し込むものの型と変数の名前が変わるだけです。

```ts
// src/mini-react.ts
// コンポーネントを呼ぶ。その間だけ、useState の中身を impl にする // [!code --]
export function callComponent(component: Component, props: Props, impl: UseState): MiniElement { // [!code --]
  useStateImpl = impl; // [!code --]
// コンポーネントを呼ぶ。その間だけ、hooks の中身を impl にする // [!code ++]
export function callComponent(component: Component, props: Props, impl: HookImpl): MiniElement { // [!code ++]
  hookImpl = impl; // [!code ++]
  try {
    return component(props);
  } finally {
    useStateImpl = null; // [!code --]
    hookImpl = null; // [!code ++]
  }
}
```

入口ができたので、差し込む中身を用意します。まず、サーバー側です。サーバーには「画面に出したあと」がないので、`useEffect` には何もしない関数を渡します。

```ts
// src/render-to-string.ts
import { callComponent, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code --]
import { callComponent, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code ++]
// ……
export function renderToString(el: MiniElement): string {
  // ……
    return renderToString(callComponent(el.type, el.props, useInitialState)); // [!code --]
    return renderToString(callComponent(el.type, el.props, serverHooks)); // [!code ++]
```

`serverHooks` は、サーバー用の `useState` と `useEffect` をまとめたものです。

```ts
// src/render-to-string.ts

const serverHooks: HookImpl = { useState: useInitialState, useEffect: () => {} }; // [!code ++]
```

次は、ブラウザ側です。メモをためる配列 `effects` を用意します。計算をやり直すときに前のメモを捨てられるように、`startRender` で空にします。

```ts
// src/render.ts
import { callComponent, type Component, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code --]
import { callComponent, type Component, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code ++]
// ……
let deleted: Fiber[] = []; // 消すFiber（前回の木のもの）
let effects: Effect[] = []; // 画面に出したあとに動かす処理 // [!code ++]
// ……
function startRender(el: MiniElement, container: Element): void {
  // ……
  deleted = [];
  effects = []; // [!code ++]
  adopted = [];
  hydrationMismatch = null;
```

`useEffect` の中身は、渡された関数を `effects` に入れるだけです。`useState` の中身と一緒に、`browserHooks` にまとめます。

```ts
// src/render.ts

// useEffect の中身（ブラウザ用）。ここでは動かさず、effects にメモする // [!code ++]
function useFiberEffect(run: Effect): void { // [!code ++]
  effects.push(run); // [!code ++]
} // [!code ++]

const browserHooks: HookImpl = { useState: useFiberState, useEffect: useFiberEffect }; // [!code ++]

// 今と同じ要素で、ROOT から描画し直す
function rerender(): void {
```

関数コンポーネントを呼ぶところで、これを差し込みます。

```ts
// src/render.ts
function childElements(fiber: Fiber): MiniElement[] {
  // ……
    return [callComponent(fiber.type, fiber.props, useFiberState)]; // [!code --]
    return [callComponent(fiber.type, fiber.props, browserHooks)]; // [!code ++]
```

最後に、メモした処理を動かします。画面に出したあとなので、場所は `commitRoot` の終わりです。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
  currentRoot = root; // 今回の木が、次の比較相手になる
  for (const run of effects) run(); // [!code ++]
}
```

使ってみましょう。打った名前を、ページのタイトルにも出します。

```ts
// ui/Page.mx
import { useState } from "../src/mini-react"; // [!code --]
import { useEffect, useState } from "../src/mini-react"; // [!code ++]
// ……
function Greeting() {
  const [text, setText] = useState("");
  useEffect(() => { document.title = `こんにちは、${text}`; }); // [!code ++]
```

### 動かしてみる

それでは、入力欄に「太郎」と打ってみましょう。

![入力欄に「太郎」と打つと、タブの文字が「こんにちは、太郎」になる](./img/run-13-title.png){.run style="width:304px"}

入力欄に打つと、ブラウザのタブの文字も変わります！　

なお、`useEffect` の中で使っている `document` は、サーバーにはありません。ですが、サーバーではそもそも `useEffect` のコールバックが実行されないので、エラーにはなりません。

## 13-3：次の回に動かす

`useEffect` の中で、`setState` を呼ぶとどうなるでしょうか。前のステップの `Where` を使って、確かめてみましょう。最初はサーバーと同じものを出して、画面に出たあとで、ブラウザのものに切り替えます。

```ts
// ui/Page.mx
// 入力欄とあいさつ。両方が使うので、text はここに置く // [!code --]
// どこで描いたか // [!code ++]
function Where() { // [!code ++]
  const [place, setPlace] = useState("サーバー"); // [!code ++]
  useEffect(() => setPlace("ブラウザ")); // [!code ++]
  return jsx{ <p>描いた場所: {place}</p> }; // [!code ++]
} // [!code ++]

// 入力欄とあいさつ。両方が使うので、text はここに置く // [!code ++]
function Greeting() {
```

これを、`Page` の中に置きます。

```html
<!-- ui/Page.mx の Page の中 -->
      <ItemList length={3} />
      <Where /> <!-- [!code ++] -->
```

ブラウザで開くと、こうなりました。

![「描いた場所: サーバー」と出ている](./img/run-13-stay.png){.run style="width:304px"}

食い違いの警告は出ません。ところが、「描いた場所: サーバー」のまま、変わりません。

`workLoop` の終わりを見てみましょう。

```ts
// src/render.ts の今の workLoop の終わり
    commitRoot(wipRoot);
    wipRoot = null;
```

`commitRoot` の中で `setPlace` が呼ばれると、`wipRoot` に新しい木が入ります。その直後の `wipRoot = null` が、それを**消して**しまいます。ステップ10の「コンポーネントの中で直接 `setCount` を呼ぶ」と、同じ種類の問題です。

描画の仕事をしている最中に、次の描画を始めなければよいわけです。`commitRoot` の中で動かすのをやめて、`MessageChannel` の次の回まで待ちましょう。次の回で動かす関数が、`runEffects` です。

```ts
// src/render.ts
let effects: Effect[] = []; // 画面に出したあとに動かす処理
let pendingEffects: Effect[] = []; // 画面に出し終わって、次の回で動かす処理 // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  // ……
  for (const run of effects) run();
}

// 画面に出し終わった useEffect を動かす // [!code ++]
function runEffects(): void { // [!code ++]
  const calls = pendingEffects; // [!code ++]
  pendingEffects = []; // [!code ++]
  for (const run of calls) run(); // [!code ++]
} // [!code ++]
```

`pendingEffects` は、画面に出し終わって、次の回を待っている処理の配列です。`runEffects` は、それを取り出して空にしてから、順に動かします。先に空にしておくのは、同じ処理を2回動かさないためです。

`pendingEffects` に入れるのは、`commitRoot` です。今までここで動かしていたのをやめて、`effects` の中身を渡します。そのあと `scheduleWork` を呼んで、次の回を予約します。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
  for (const run of effects) run(); // [!code --]
  pendingEffects = effects; // [!code ++]
  effects = []; // [!code ++]
  scheduleWork(); // [!code ++]
}
```

次の回が来たら、`onmessage` の中で `runEffects` を呼びます。`workLoop` より先に呼ぶのは、次の計算を始める前に、前回の画面の分を済ませておくためです。

```ts
// src/render.ts
channel.port1.onmessage = () => {
  scheduled = false;
  runEffects(); // 次の計算を始める前に、前回の分を済ませる // [!code ++]
  workLoop();
```

これで、`setPlace` が呼ばれるのは、`wipRoot = null` まで終わったあとになります。新しい木が消されることはありません。

::: info 補足：配列は、1つでは足りないの？
`effects` があるのに、`pendingEffects` という配列をもう1つ作りました。どちらも「これから動かす処理」なので、1つで足りそうに見えます。

分けているのは、捨ててよいかどうかが違うからです。

| 配列 | 中身 | 捨ててよいか |
| --- | --- | --- |
| `effects` | 計算中のメモ | よい。やり直せば、また入る |
| `pendingEffects` | もう画面に出た分 | だめ。必ず動かす |

`effects` は、`startRender` が描画のたびに空にします。

```ts
// src/render.ts の startRender の中
effects = []; // 計算をやり直すので、前のメモは捨てる
```

1つだけだと、画面に出してから動かすまでの間にクリックされたとき、もう出た分まで捨ててしまいます。
:::

### 動かしてみる

もう一度、開いてみます。

![「描いた場所: ブラウザ」と出ている。Consoleには「完了」と「変更」が繰り返し出ている](./img/run-13-loop.png){.run style="width:344px"}

「描いた場所: ブラウザ」になりました。

ただし、Consoleを見てください。「完了」が止まらず、1秒で4000回を超えています。画面に出るたびに `useEffect` が動き、その中の `setPlace` が、また描画を始めるからです。

```txt
描画 → useEffect → setPlace → 描画 → useEffect → setPlace → ……
```

## 13-4：変わったときだけ動かす

`Where` の処理は、最初の1回だけで十分です。タイトルも、`text` が変わったときだけでよいはずです。いつ動かせばよいかは処理によって違い、知っているのは利用者だけです。そこで、利用者が2つ目の引数で「この値が変わったら動かす」と指定できるようにしましょう。次の3通りに、書き分けられるようになります。

| 書き方 | いつ動くか |
| --- | --- |
| `useEffect(f)` | 毎回 |
| `useEffect(f, [text])` | 最初と、`text` が変わったとき |
| `useEffect(f, [])` | 最初だけ（比べる値がないので、変わりようがない） |

まず、入口の `useEffect` で、2つ目の引数を受け取れるようにします。

```ts
// src/mini-react.ts
export type UseEffect = (run: Effect) => void; // [!code --]
export type Deps = unknown[] | undefined; // undefined なら、毎回動かす // [!code ++]
export type UseEffect = (run: Effect, deps?: Deps) => void; // [!code ++]
// ……
export function useEffect(run: Effect): void { // [!code --]
  currentImpl().useEffect(run); // [!code --]
export function useEffect(run: Effect, deps?: Deps): void { // [!code ++]
  currentImpl().useEffect(run, deps); // [!code ++]
}
```

比べるには、前回の配列を覚えておく場所が要ります。`useState` の値と同じく、Fiberの `hooks` に箱を並べましょう。今までの `Hook` は `useState` 専用の形だったので、`useEffect` 用の形も足します。

```ts
// src/render.ts
import { callComponent, type Component, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code --]
import { callComponent, type Component, type Deps, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code ++]
// ……
// 状態を入れる箱。前回のFiberから引き継ぐ // [!code --]
export type Hook = { state: any }; // [!code --]
// hooks の呼び出し1回につき1つの箱。前回のFiberから引き継ぐ // [!code ++]
type StateHook = { state: any };   // useState 用 // [!code ++]
type EffectHook = { deps: Deps };  // useEffect 用。最後に動かしたときの deps // [!code ++]
export type Hook = StateHook | EffectHook; // [!code ++]
```

箱を取り出すところは `useState` と同じなので、`nextHook` に切り出して、両方で使えるようにします。初めて呼ばれたときは、渡された `initial` を新しい箱として並べます。置く場所は、`useFiberState` のすぐ上です。

```ts
// src/render.ts

// 今回の呼び出しの箱を返す。初めて呼ばれたときだけ、initial で作る // [!code ++]
function nextHook<H extends Hook>(initial: H): H { // [!code ++]
  const hooks = currentFiber!.hooks; // [!code ++]
  const i = hookIndex++; // [!code ++]
  if (i === hooks.length) hooks.push(initial); // [!code ++]
  return hooks[i] as H; // [!code ++]
} // [!code ++]
```

`useFiberState` は、箱を取り出していた4行が、`nextHook` を呼ぶ1行になります。

```ts
// src/render.ts
function useFiberState<T>(initial: T): [T, SetState<T>] {
  const hooks = currentFiber!.hooks; // [!code --]
  const i = hookIndex++; // [!code --]
  if (i === hooks.length) hooks.push({ state: initial }); // 初めて呼ばれたときだけ作る // [!code --]
  const hook = hooks[i]; // [!code --]
  const hook = nextHook<StateHook>({ state: initial }); // [!code ++]
```

次に、前回の配列と今回の配列を比べる `depsChanged` を作ります。1つでも値が違えば `true` です。まだ一度も動かしていないときと、配列が渡されなかったときは、いつも `true` を返します。

```ts
// src/render.ts

// 動かす必要があるか。初めてか、deps がなければ、いつも動かす // [!code ++]
function depsChanged(prev: Deps, next: Deps): boolean { // [!code ++]
  if (!prev || !next) return true; // [!code ++]
  return next.some((value, i) => !Object.is(value, prev[i])); // [!code ++]
} // [!code ++]

const browserHooks: HookImpl = { useState: useFiberState, useEffect: useFiberEffect };
```

`!==` ではなく `Object.is` で比べているのは、`NaN` のためです。`NaN !== NaN` は `true` なので、`!==` だと、変わっていなくても毎回動いてしまいます。

これで、`useFiberEffect` で「変わったときだけメモする」ようにできます。ここで1つ、メモするものを増やします。今回の配列は、処理を動かしたあとで箱に書いておかなければなりません。次に比べるときに使うからです。そこで、処理と一緒に、書く先の箱と、今回の配列もメモしておきます。この3つをまとめた型が `EffectCall` です。

```ts
// src/render.ts
export type Hook = StateHook | EffectHook;

// 動かすことになった useEffect 1回分 // [!code ++]
type EffectCall = { hook: EffectHook; run: Effect; deps: Deps }; // [!code ++]
// ……
let effects: Effect[] = []; // 画面に出したあとに動かす処理 // [!code --]
let pendingEffects: Effect[] = []; // 画面に出し終わって、次の回で動かす処理 // [!code --]
let effects: EffectCall[] = []; // 画面に出したあとに動かす処理 // [!code ++]
let pendingEffects: EffectCall[] = []; // 画面に出し終わって、次の回で動かす処理 // [!code ++]
```

`useFiberEffect` では、`nextHook` で自分の箱を取り出し、前回の配列と比べます。変わっていたときだけ、3つをまとめてメモします。

```ts
// src/render.ts
function useFiberEffect(run: Effect): void { // [!code --]
  effects.push(run); // [!code --]
} // [!code --]
function useFiberEffect(run: Effect, deps: Deps): void { // [!code ++]
  const hook = nextHook<EffectHook>({ deps: undefined }); // [!code ++]
  if (depsChanged(hook.deps, deps)) effects.push({ hook, run, deps }); // [!code ++]
} // [!code ++]
```

最後に、動かす側です。1回分を動かす関数 `startEffect` を作り、`runEffects` から呼びます。箱に今回の配列を書いてから、処理を動かします。

```ts
// src/render.ts
function runEffects(): void {
  // ……
  for (const run of calls) run(); // [!code --]
  for (const call of calls) startEffect(call); // [!code ++]
}

function startEffect({ hook, run, deps }: EffectCall): void { // [!code ++]
  hook.deps = deps; // [!code ++]
  run(); // [!code ++]
} // [!code ++]
```

::: info 補足：`hook.deps` は、比べたときに書いてはだめ？
だめです。処理が**一度も動かない**ことがあります。

`useFiberEffect` で比べて、違うと分かったところで書いてしまえば、`EffectCall` に配列を入れておく必要はなさそうに見えます。

```ts
// イメージ：比べたときに書いてしまう
if (depsChanged(hook.deps, deps)) {
  hook.deps = deps; // ここで書く
  effects.push({ hook, run, deps });
}
```

困るのは、計算が途中で捨てられたときです。計算が捨てられると、`effects` のメモは空になりますが、箱に書いた値は消えません。箱は、前回のFiberから引き継いだ、同じ1つのものだからです。

`useEffect(…, [text])` でタイトルを変えるコンポーネントで、`text` が `""` から `"太"` に変わったときを考えます。比べたときに書くと、こうなります。

| 起きること | 箱の `deps` | `effects` |
| --- | --- | --- |
| 1. 計算が始まり、比べる。違うので書いて、メモする | `["太"]` | 1件 |
| 2. 計算の途中で、ほかのボタンが押される。計算は捨てられて、最初からやり直し | `["太"]` のまま | 空 |
| 3. もう一度比べる。箱も今回も `"太"` なので、**同じ**とみなされる | `["太"]` | 空のまま |
| 4. 画面に出る。動かす処理がない | `["太"]` | 空 |

入力欄は「太」になったのに、タイトルは変わりません。

動かすときに書けば、2のあとも箱は `[""]` のままです。3で「違う」と分かり、もう一度メモされるので、4で処理が動きます。
:::

使う側にも、配列を足します。

```ts
// ui/Page.mx
function Where() {
  // ……
  useEffect(() => setPlace("ブラウザ")); // [!code --]
  useEffect(() => setPlace("ブラウザ"), []); // [!code ++]
// ……
function Greeting() {
  // ……
  useEffect(() => { document.title = `こんにちは、${text}`; }); // [!code --]
  useEffect(() => { document.title = `こんにちは、${text}`; }, [text]); // [!code ++]
```

### 動かしてみる

それでは、もう一度開いてみましょう。

![「描いた場所: ブラウザ」と出ている。Consoleの「完了」は2回](./img/run-13-deps.png){.run style="width:344px"}

「完了」は2回で止まります。1回目が引き継ぎ、2回目が `setPlace` の分です。ステップ12で困った「サーバーと違うものを出したい」は、この形で書けるようになりました！

## 13-5：次に動かす前に、止める

`useEffect` で始めた処理を、止められるようにもします。例として、最初に失敗したタイマーに、もう一度挑戦します。間隔も変えられるようにしましょう。

```ts
// ui/Page.mx
// 一覧の1行 // [!code --]
// 決めた間隔で数える // [!code ++]
function Timer() { // [!code ++]
  const [n, setN] = useState(0); // [!code ++]
  const [ms, setMs] = useState(1000); // [!code ++]
  useEffect(() => { // [!code ++]
    const id = setInterval(() => setN((c) => c + 1), ms); // [!code ++]
    console.log("開始", id, ms); // [!code ++]
  }, [ms]); // [!code ++]
  return jsx{ // [!code ++]
    <p> // [!code ++]
      タイマー: {n} <button onClick={() => setMs((x) => x === 1000 ? 200 : 1000)}>間隔 {ms}</button> // [!code ++]
    </p> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 一覧の1行 // [!code ++]
function Item({ text }: { text: string }) {
```

これも、`Page` の中に置きます。

```html
<!-- ui/Page.mx の Page の中 -->
      <Where />
      <Timer /> <!-- [!code ++] -->
```

それでは、動かしてみましょう。1秒に1ずつ、正しく増えます。では、「間隔」を2回押して1000に戻してみましょう。

![2回押した直後はタイマー: 2。3秒後には 23。Consoleには「開始」が3回だけ](./img/run-13-fast.png){.run style="width:574px"}

間隔は1000に戻したのに、3秒で21も増えました。古いタイマーが、止まらずに残っています。

止め方を知っているのは、始めた処理だけです（`id` を持っているからです）。ところが今の `useEffect` には、利用者が止め方を伝える方法がありません。そこで、渡す関数から、**止める関数を返せる**ようにしましょう。こう書けるようになることを目指します。

```tsx
// イメージ
useEffect(() => {
  const id = setInterval(() => { /* …… */ }, ms);
  return () => clearInterval(id); // 止める関数
}, [ms]);
```

返ってきた関数は、次に動かす前に、ライブラリが呼びます。

まず、`Effect` の戻り値として、後始末用のコールバック `Cleanup` を返せるようにします。

```ts
// src/mini-react.ts
export type Effect = () => void; // [!code --]
export type Cleanup = () => void;           // 後始末 // [!code ++]
export type Effect = () => void | Cleanup; // [!code ++]
```

次は `render.ts` です。後始末の関数が返ってくるのは処理を動かしたときですが、呼ぶのは**次に動かす前**です。それまで覚えておく場所が要るので、`useEffect` の箱に `cleanup` を足します。

```ts
// src/render.ts
import { callComponent, type Component, type Deps, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code --]
import { callComponent, type Cleanup, type Component, type Deps, type Effect, type HookImpl, type MiniElement, type Props, type SetState } from "./mini-react"; // [!code ++]
// ……
type EffectHook = { deps: Deps };  // useEffect 用。最後に動かしたときの deps // [!code --]
type EffectHook = {                // useEffect 用 // [!code ++]
  deps: Deps;                      // 最後に動かしたときの deps // [!code ++]
  cleanup: Cleanup | void;         // 最後に動かしたときに返ってきた後始末 // [!code ++]
}; // [!code ++]
// ……
function useFiberEffect(run: Effect, deps: Deps): void {
  const hook = nextHook<EffectHook>({ deps: undefined }); // [!code --]
  const hook = nextHook<EffectHook>({ deps: undefined, cleanup: undefined }); // [!code ++]
```

`startEffect` で処理を動かしたら、返ってきたものを箱に入れます。何も返さない処理なら、`undefined` が入ります。

```ts
// src/render.ts
function startEffect({ hook, run, deps }: EffectCall): void {
  hook.deps = deps;
  run(); // [!code --]
  hook.cleanup = run(); // [!code ++]
}
```

次に、箱に入っている後始末を呼ぶ `stopEffect` を作ります。

```ts
// src/render.ts
function startEffect({ hook, run, deps }: EffectCall): void {
  // ……
  hook.cleanup = run();
}

// 箱に入っている後始末を呼ぶ。なければ何もしない // [!code ++]
function stopEffect(hook: EffectHook): void { // [!code ++]
  hook.cleanup?.(); // [!code ++]
  hook.cleanup = undefined; // [!code ++]
} // [!code ++]
```

`?.()` は、関数が入っているときだけ呼ぶ書き方です。後始末を返さなかった処理や、初めて動かす処理では、何も起きません。呼び終わったら `undefined` に戻して、同じ後始末を2回呼ばないようにします。

最後に、`runEffects` で、新しい処理を動かす前に `stopEffect` を呼びます。

```ts
// src/render.ts
function runEffects(): void {
  // ……
  pendingEffects = [];
  for (const { hook } of calls) stopEffect(hook); // [!code ++]
  for (const call of calls) startEffect(call);
}
```

`for` を2つに分けて、全部を止め終わってから、新しい処理を始めています。1つずつ「止めて、始める」と進めると、先に始めたコンポーネントの処理を、あとから別のコンポーネントの後始末が消してしまうことがあるからです。同じタイトルを2つのコンポーネントが書き換えるときなどです。

`Timer` でも、止める関数を返します。

```ts
// ui/Page.mx
function Timer() {
  // ……
    console.log("開始", id, ms);
    return () => { console.log("停止", id); clearInterval(id); }; // [!code ++]
  }, [ms]);
```

### 動かしてみる

それでは、もう一度「間隔」を2回押してみましょう。

![2回押した直後はタイマー: 0。3秒後には 3。Consoleには「開始」と「停止」が交互に出ている](./img/run-13-cleanup.png){.run style="width:574px"}

直りました！　1000に戻したあとは、きちんと1秒に1ずつ増えています。

Consoleを見ると、間隔を変えるたびに、前のタイマーを「停止」してから、新しいタイマーを「開始」しています。動いているタイマーは、いつも1つだけです（番号は、環境によって変わります）。

## 13-6：コンポーネントが消えたら、止める

処理を止めたい場面が、もう1つあります。コンポーネントが、画面から消えたときです。確かめるために、タイマーを、出したり消したりできるようにしてみます。

```ts
// ui/Page.mx
// 一覧の1行 // [!code --]
// タイマーを出したり消したりする // [!code ++]
function TimerSwitch() { // [!code ++]
  const [shown, setShown] = useState(true); // [!code ++]
  return jsx{ // [!code ++]
    <section> // [!code ++]
      <button onClick={() => setShown((s) => !s)}>タイマーを出す/消す</button> // [!code ++]
      {shown ? jsx{ <Timer /> } : ""} // [!code ++]
    </section> // [!code ++]
  }; // [!code ++]
} // [!code ++]

// 一覧の1行 // [!code ++]
function Item({ text }: { text: string }) {
```

`Page` では、`Timer` の代わりにこれを置きます。

```html
<!-- ui/Page.mx の Page の中 -->
      <Timer /> <!-- [!code --] -->
      <TimerSwitch /> <!-- [!code ++] -->
```

それでは、タイマーを動かしてから、ボタンを押して消してみます。

![タイマーを消して2.5秒後も、Consoleに「完了」が増えている](./img/run-13-ghost.png){.run style="width:594px"}

消したあとも、Consoleに「完了」が出続けます。画面にいないコンポーネントのタイマーが、まだ動いています。

後始末の関数は、もう箱に入っています。あとは、消えたコンポーネントの箱を見つけて、`stopEffect` を呼ぶだけです。

消えたFiberは、計算中に `deleted` へ入れてあります。ところが、今の `deleted` からは箱が見つかりません。入れているところを見てみましょう。

```ts
// src/render.ts の、今の reconcileChildren の中
for (const o of olds) if (!o.used) deleted.push(domChild(o.fiber));
```

`domChild` は、関数コンポーネントから下へたどって、DOMを持つFiberを探す関数でした。画面から外すのに、DOMが要るからです。だから、`Timer` が消えたときに `deleted` に入るのは、`Timer` ではなく、`Timer` が返した `<p>` のFiberです。`hooks` を持っているのは `Timer` のほうなので、これでは後始末の関数に届きません。

そこで、`deleted` には `Timer` のFiberをそのまま入れておき、DOMを外すときに `domChild` でたどるようにします。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
    removeChild(domParent(fiber).dom!, fiber.dom!); // [!code --]
    removeChild(domParent(fiber).dom!, domChild(fiber).dom!); // [!code ++]
  }
// ……
function reconcileChildren(parent: Fiber): void {
  // ……
  for (const o of olds) if (!o.used) deleted.push(domChild(o.fiber)); // [!code --]
  for (const o of olds) if (!o.used) deleted.push(o.fiber); // [!code ++]
```

次に、後始末を行うタイミングを決めます。後始末の中でも `setState` が呼ばれるかもしれないので、`useEffect` の処理と同じく、次の回まで待ちます。`pendingEffects` と同じように、消えたFiberを `pendingDeleted` に移しておきます。

```ts
// src/render.ts
let pendingEffects: EffectCall[] = []; // 画面に出し終わって、次の回で動かす処理
let pendingDeleted: Fiber[] = []; // 画面から消えたので、後始末をするFiber // [!code ++]
// ……
function startRender(el: MiniElement, container: Element): void {
  // ……
  pendingDeleted = deleted; // 次の行で空にする前に、移しておく // [!code ++]
  changed = [];
  deleted = [];
```

あとは、`runEffects` で取り出して、1つずつ後始末をします。残っている処理を動かす前に、消えた分を先に片づけます。

```ts
// src/render.ts
function runEffects(): void {
  const calls = pendingEffects;
  const removed = pendingDeleted; // [!code ++]
  pendingEffects = [];
  pendingDeleted = []; // [!code ++]
  for (const fiber of removed) stopAllEffects(fiber); // [!code ++]
  for (const { hook } of calls) stopEffect(hook);
```

`stopAllEffects` は、渡されたFiberと、その下にあるFiberの後始末を、全部行う関数です。下までたどるのは、消えたコンポーネントの中に、`useEffect` を使う別のコンポーネントがいるかもしれないからです。

```ts
// src/render.ts

// 消えたFiberと、その下にある全部の useEffect を後始末する // [!code ++]
function stopAllEffects(fiber: Fiber): void { // [!code ++]
  for (const hook of fiber.hooks) if ("cleanup" in hook) stopEffect(hook); // [!code ++]
  for (const child of childrenOf(fiber)) stopAllEffects(child); // [!code ++]
} // [!code ++]
```

`hooks` には `useState` の箱も並んでいるので、`"cleanup" in hook` で `useEffect` の箱だけを選んでいます。

### 動かしてみる

それでは、もう一度タイマーを消してみましょう。

![タイマーを消すと、Consoleに「完了」が1回と「停止」が出て、そのあとは何も出ない](./img/run-13-stop.png){.run style="width:594px"}

消したとたんに「停止」が出て、「完了」も出なくなりました！　コンポーネントが消えると、その中のタイマーもきちんと止まるようになりました。

もう一度出すと、タイマーは0から始まります。新しいFiberになるので、箱も新しくなるからです。

## `useEffect` で、よくつまずくところ

`useEffect` は、これで完成です。最後に、使うときに間違えやすいところを3つ見ておきます。

::: info 補足：`setN(n + 1)` と書くと、1で止まるのはなぜ？
処理が覚えている `n` が、最初の `0` のままだからです。13-5で作った `Timer` を、次のように変えた場合で説明します。

```tsx
// 試すだけ
const [n, setN] = useState(0);
useEffect(() => {
  const id = setInterval(() => setN(n + 1), ms); // (c) => c + 1 をやめてみる
  return () => clearInterval(id);
}, [ms]);
```

`[ms]` が変わらない限り、処理は最初の1回しか動きません。そのとき見えていた `n` は `0` なので、毎秒 `setN(0 + 1)` を呼び続けています。

ステップ10で見た「`count` は、描画したとき（`useState` を呼んだとき）に読んだだけの数」という話が、長く残る処理では特に目立ちます。`setN((c) => c + 1)` と書くか、配列に `n` も書けば直ります。**処理の中で使う値は、配列に全部書く**のが原則です。
:::

::: info 補足：配列に `{}` や `[]` を直接書くと？
`useEffect(f, [{ ms }])` のように、配列の中でオブジェクトを作ると、毎回動くようになります。処理の中で `setState` を呼んでいれば、また描画が止まらなくなります。中身が同じでも、`{}` は毎回新しく作られる別のものなので、「変わった」と判断されるからです。
:::

::: info 補足：データは、いつ取ってくればいいの？
そのデータが、いつ必要かで決まります。

| いつ必要か | 例 | 書く場所 |
| --- | --- | --- |
| 最初の画面に出したい | 記事の本文、作った時刻 | 描画の前に取って、`props` で渡す |
| 操作されたとき | 保存、送信 | `onClick` などの中 |
| 画面に出たあとでよい | タイトル、タイマー、画面の幅 | `useEffect` の中 |
:::

## まだ残っていること

画面の外の世界とも、安全にやり取りできるようになりました。これで、`render.ts` は完成です。

発展編の最後は、React Routerのようなルーターです。`render.ts` は、もう1行も変えません。

本物のReactでいうと、`useEffect` の入口は `react`、中身は `react-reconciler` にあります。本物は、値が前と同じ `setState` では描画し直さない、子から順に動かす、といった違いがあります。

次へ：[ステップ14：ルーター](./14-router)
