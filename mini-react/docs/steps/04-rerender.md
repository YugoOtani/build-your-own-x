# ステップ4：素朴な再描画

<Overview :step="4" />

## 書けるようになること

ステップ3で、書いた `jsx{ }` が画面に出て、ボタンも押せるようになりました。

ただ、画面は一度作ったらそのままです。押すたびに数が増えるカウンターは、まだ作れません。

このステップでは、`render` を**もう一度呼んだら画面が変わる**ようにします。方法は、いちばん素朴なものを選びます。毎回、全部作り直します。

次の順に進めます。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 4-1 | `pageView`、`update` | ボタンを押すと、状態が変わる |
| 4-2 | `render` の手直し | 状態が変わると、画面も変わる |
| 4-3 | 入力欄 | 打った文字を、状態に入れられる |
| 4-4 | 2万件の一覧 | 大きな画面で、何に困るかが分かる |

最初に言っておくと、このやり方には困ったところが残ります。それを自分の目で見ておくのが、このステップの半分です。第2部の残りは、全部その直しです。

## 画面を、状態から作る

DOMを直接触ってカウンターを作るなら、こう書きます。

```ts
// イメージ
p.textContent = "count: " + count;
```

`count` を変えるたびに、変わる場所を自分で探して書き換えます。場所が増えると、どこかを忘れます。

Reactの書き方は違います。「`count` がこの値なら、画面はこう」とだけ書いておいて、変わったら**オブジェクトを作り直します**。

```ts
// イメージ
画面 = 関数(状態)
```

書き換え忘れは起きません。その代わり、画面を新しいオブジェクトに合わせる仕事を、`render` が引き受けます。

## 4-1：カウンターを作る

ボタンを押すと数が増える、カウンターを作ります。必要な関数は2つです。状態から画面のオブジェクトを作る `pageView` と、状態が変わるたびに、それを `render` に渡す `update` です。

まず、`ui/Page.mx` に `pageView` を書きます。ここからは、この画面を育てていきます。`App.mx` と `Form.mx` は、もうブラウザには出しません。

```tsx
// ui/Page.mx（新しく作る）
import * as MiniReact from "../src/mini-react";

// 画面に関係する値
export type State = { count: number };

// 状態を変える操作
export type Actions = {
  increment: () => void;
};

// 状態を受け取って、画面のオブジェクトを返す
export function pageView(state: State, actions: Actions) {
  return jsx{
    <div>
      <p>count: {state.count}</p>
      <button onClick={actions.increment}>+1</button>
    </div>
  };
}
```

次に、`src/main.ts` を書き換えます。ここには、状態と、状態を変える関数と、`update` を置きます。

```ts
// src/main.ts（全部書き換える）
import { pageView, type Actions, type State } from "../ui/Page.mx";
import { render } from "./render";

const root = document.getElementById("root")!;

// 状態からオブジェクトを作り直して描画する
function update() {
  render(pageView(state, actions), root);
}

const state: State = {
  count: 0,
};

const actions: Actions = {
  increment() {
    state.count++;
    update();
  },
};

update();
```

押すと `increment` が `count` を増やし、`update` がオブジェクトを作り直して `render` に渡します。[ボタンを押したときの例](./00-flow)と、同じ流れです。

::: info 補足：なぜ `state` と `actions` を、引数で受け取るの？
`state` も `actions` も、`main.ts` にある変数です。わざわざ渡さなくても、`pageView` から直接使えばよさそうに見えます。

それでも引数で受け取るのは、`pageView` の仕事を、「この状態なら、画面はこう」と答えることだけにするためです。状態をどこに置くかも、いつ描き直すかも、`pageView` は知りません。それを決めるのは `main.ts` です。

`main.ts` の変数を直接読む形にすると、`main.ts` と `Page.mx` が互いを `import` し合うことになります。`main.ts` は読み込むと描画を始めるので、画面のコードだけをサーバーで使うこともできなくなります。

Reactでは、コンポーネントが自分で状態を持てます。その書き方は、ステップ10で `useState` を作ると使えるようになります。
:::

### 動かしてみる

それでは、`npm run dev` で開いて、`+1` を3回押してみましょう。

![最初は count: 0 とボタンが1組。3回押すと、count: 0 から count: 3 までの4組が縦に並ぶ](./img/run-04-grow.png){.run style="width:474px"}

押すたびに、画面が下に増えてしまいました。`render` は、作ったDOMを末尾に足しているだけだからです。

## 4-2：中身を入れ替える

押すたびに増えていかないように、`render` を直します。末尾に足すのをやめて、中身を入れ替えるようにします。

`replaceChildren` は、今の中身を全部取り除いてから、渡したものを入れます。

```ts
// src/render.ts
export function render(el: MiniElement, container: Element): void {
  container.appendChild(createDom(el)); // [!code --]
  container.replaceChildren(createDom(el)); // [!code ++]
}
```

これで `render` の意味が、「足す」から「**中身をこのオブジェクトのとおりにする**」に変わりました。

### 動かしてみる

もう一度、`+1` を3回押してみます。

![3回押すと、count: 0 が count: 3 に変わる。ボタンは1つのまま](./img/run-04-replace.png){.run style="width:474px"}

数だけが増えるようになりました！

ところで、本当に数だけが変わったのでしょうか。Consoleで確かめてみます。

```js
const btn = document.querySelector("button");
btn.isConnected; // true
// ここで、画面の +1 を押す
btn.isConnected; // false
```

`isConnected` は、その要素が今の画面につながっているかを返します。押す前のボタンは、もう画面にいません。見た目は1文字しか変わらないのに、**全部が新しいものに入れ替わっています**。

## 4-3：入力欄を足す

次は、入力欄のある画面を試します。打った文字を状態に入れて、その下に「こんにちは、○○」と出してみましょう。

まず、状態に `text` を、状態を変える関数に `setText` を足します。

```ts
// ui/Page.mx
export type State = { count: number }; // [!code --]
export type State = { count: number; text: string }; // [!code ++]
// ……
export type Actions = {
  increment: () => void;
  setText: (text: string) => void; // [!code ++]
};
```

画面には、入力欄とあいさつの行を足します。

```ts
// ui/Page.mx
export function pageView(state: State, actions: Actions) {
  // ……
      <button onClick={actions.increment}>+1</button>
      <p> // [!code ++]
        <input // [!code ++]
          value={state.text} // [!code ++]
          onInput={(e: Event) => actions.setText((e.target as HTMLInputElement).value)} /> // [!code ++]
      </p> // [!code ++]
      <p>こんにちは、{state.text}</p> // [!code ++]
```

`main.ts` には、最初の値と、`setText` の中身を書きます。

```ts
// src/main.ts
const state: State = {
  count: 0,
  text: "", // [!code ++]
};
// ……
const actions: Actions = {
  increment() {
    state.count++;
    update();
  },
  setText(text) { // [!code ++]
    state.text = text; // [!code ++]
    update(); // [!code ++]
  }, // [!code ++]
};
```

### 動かしてみる

それでは、入力欄をクリックして、`abc` と打ってみます。

![クリックした直後は入力欄に枠が付いている。abc と打ったあとは a だけが入り、枠が消えている](./img/run-04-focus.png){.run style="width:554px"}

`abc` と打ったのに、入ったのは `a` だけです。入力欄から**フォーカスが外れています**。

`a` を打った瞬間に `render` が走り、入力欄が新しいものに入れ替わったからです。`value` は状態に入れてあるので引き継がれますが、次のものは、古い要素と一緒に捨てられました。

1. フォーカス
2. カーソルの位置
3. 日本語入力の、変換中の文字

どれも、DOMの要素だけが持っている情報です。

::: info 補足：全部を状態に入れておけばいいのでは？
入力した文字は、`text` として状態に入れておいたので残りました。それなら、フォーカスもカーソルの位置も状態に入れて、作り直すたびに戻す、という手もあります。ただ、スクロールの位置や動画の再生位置など、挙げていくときりがありません。Reactは「同じ要素なら捨てずに使い回す」ほうを選びました。ステップ8で作ります。
:::

## 4-4：2万件で困ってみる

もう1つ、大きな画面で起きる問題も見ておきます。2万件の一覧を出して、`render` にかかる時間を測ってみましょう。

まず、状態に `items` を足します。

```ts
// ui/Page.mx
export type State = { count: number; text: string }; // [!code --]
export type State = { count: number; text: string; items: string[] }; // [!code ++]
```

画面には、その一覧を出します。

```html
<!-- ui/Page.mx の pageView の中 -->
      <p>こんにちは、{state.text}</p>
      <ul> <!-- [!code ++] -->
        {state.items.map((x) => jsx{ <li>{x}</li> })} <!-- [!code ++] -->
      </ul> <!-- [!code ++] -->
```

`main.ts` では、2万件の項目を用意して、`render` の前後で時間を測ります。

```ts
// src/main.ts
function update() {
  const start = performance.now(); // [!code ++]
  render(pageView(state, actions), root);
  console.log(`render: ${(performance.now() - start).toFixed(1)} ms`); // [!code ++]
}
// ……
const state: State = {
  // ……
  text: "",
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`), // [!code ++]
};
```

### 動かしてみる

ブラウザで開くと、一覧が出て、Consoleに `render` の時間が出ます。

![2万件の一覧の画面。Consoleに render の時間が出ている](./img/run-04-many.png){.run style="width:324px"}

`+1` を素早く連打してみてください。数字が、押した回数に遅れてついてきます。

一覧は何も変わっていないのに、押すたびに2万件の `<li>` を作り直しています。その間、ブラウザはほかのことができません。クリックの処理も、画面の描き直しも、JSと同じ1本のスレッドで順番に動いているからです。

分かりにくければ、`length` を `200000` にすると、はっきり固まります。見終わったら戻しておきましょう。

## まだ残っていること

`render` をもう一度呼べば、画面が変わるようになりました。書き方はこれで完成で、この先も変えません。変えるのは `render` の中身です。

残った問題は、これから1つずつ直します。

| 困ること | 直すステップ |
| --- | --- |
| 画面が大きいと、作り直す間ブラウザが固まる | 5、6 |
| （6で新しく出る）作りかけの画面が見える | 7 |
| 1文字打つとフォーカスが外れる | 8 |
| 変わっていないところまで作り直す | 8 |

「8だけ作れば、全部直るのでは」と思うかもしれません。でも、差分を計算する処理も、画面が大きければ長くかかります。先に「途中で止められる形」を作っておくと、差分の計算もその上に乗せられます。

本物のReactでいうと、ここで作ったのは、`root.render()` をもう一度呼んだときの動きです。

次へ：[ステップ5：Fiber化](./05-fiber)
