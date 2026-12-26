# ステップ3：render

<Overview :step="3" />

## このステップでやること

ここまでで、`jsx{ }` からオブジェクトを作り、それを上から順にたどってHTMLの文字列にできるようになりました。見出しも一覧も、ブラウザに出ています。

ただ、文字列には関数を入れられません。`onClick` は捨てるしかなく、ボタンは押しても動かないままです。このステップでは、同じオブジェクトから**DOM**を作ります。DOMには関数を付けられるので、押すと動きます。

図の左下です。ここができると、書いた `jsx{ }` が画面に出るまでの流れが、全部つながります。

次の順に作ります。

| 節 | 作るところ | 書けるようになるもの |
| --- | --- | --- |
| 3-1 | `render` と `createDom` | `<h1>Hello</h1>` |
| 3-2 | `setProps` | `id`、`className`、`checked` |
| 3-3 | `setProps` の手直し | `onClick={…}` |
| 3-4 | `setProps` の手直し | `data-id`、`aria-label` |

## `render` の使い方

描画先の要素を渡したら、その中に画面ができる、という形にします。

```ts
render(app, document.getElementById("root")!);
```

やることは、`renderToString` とよく似ています。

| | renderToString | render |
| --- | --- | --- |
| 要素 | タグの文字列 | `document.createElement` |
| 文字 | エスケープした文字列 | `document.createTextNode` |
| 子を入れる | 文字列をつなぐ | `appendChild` |

文字のエスケープは要りません。`createTextNode` に渡したものは、最初から「ただの文字」として扱われるからです。

## 3-1：タグと文字だけ

`createElement` が返したオブジェクトからDOMを作って、画面に出す関数 `render` を作ります。仕事は2つに分けます。オブジェクトをDOMに変えるのが `createDom`、できたDOMを描画先に入れるのが `render` です。最初は、タグと文字だけを扱います。

```ts
// src/render.ts（新しく作る）
import type { MiniElement } from "./mini-react";

// el を画面に出す。container は描画先の要素
export function render(el: MiniElement, container: Element): void {
  container.appendChild(createDom(el));
}

// el と、その下の子を、全部DOMに変える
function createDom(el: MiniElement): Node {
  if (el.type === "TEXT_ELEMENT") {
    return document.createTextNode(el.props.nodeValue);
  }
  const dom = document.createElement(el.type);
  for (const child of el.props.children) {
    dom.appendChild(createDom(child));
  }
  return dom;
}
```

`createDom` の形は、`renderToString` と同じです。文字ならそのまま、要素なら子も1つずつ変えて、中に入れます。

次に、これを呼ぶ側です。`src/main.ts` で、`renderToString` の代わりに `render` を使うように書き換えます。`Form.mx` の画面も、`App.mx` の下に並べて出します。

```ts
// src/main.ts（全部書き換える）
import { app } from "../ui/App.mx";
import { form } from "../ui/Form.mx";
import { render } from "./render";

const style = document.createElement("style");
style.textContent = ".title { color: tomato; }";
document.head.append(style);

const root = document.getElementById("root")!;
render(app, root);
render(form, root);
```

### 動かしてみる

それでは、`npm run dev` で開いてみましょう。

![黒い見出しと箇条書きの下に、「同意する」と、文字の入力欄が出ている](./img/run-03-plain.png){.run style="width:304px"}

見出しと箇条書きが出ました！　ただ、見出しは黒いままで、チェックボックスのはずのところは、文字の入力欄になっています。`className` も `type="checkbox"` も、まだ付けていないからです。

## 3-2：属性を代入する

そこで、属性も付けられるようにします。`createDom` が作った要素に、`props` を付ける関数 `setProps` を足しましょう。

DOMの属性は、プロパティに代入すれば付きます。JSXの名前はもともとDOMのプロパティに合わせてあるので、`className` の変換も要りません。

```ts
// src/render.ts

// children 以外の props を付ける // [!code ++]
function setProps(dom: HTMLElement, props: Props): void { // [!code ++]
  for (const [key, value] of Object.entries(props)) { // [!code ++]
    if (key === "children") continue; // [!code ++]
    (dom as any)[key] = value; // [!code ++]
  } // [!code ++]
} // [!code ++]
```

これはファイルの最後に足します。`createDom` で、要素を作った直後に呼びます。

```ts
// src/render.ts
import type { MiniElement } from "./mini-react"; // [!code --]
import type { MiniElement, Props } from "./mini-react"; // [!code ++]
// ……
function createDom(el: MiniElement): Node {
  // ……
  const dom = document.createElement(el.type);
  setProps(dom, el.props); // [!code ++]
  for (const child of el.props.children) {
```

### 動かしてみる

もう一度、ブラウザを見てみます。

![赤い見出しと箇条書きの下に、チェックボックスが出ている](./img/run-03-class.png){.run style="width:304px"}

見出しが赤くなり、チェックボックスも出ました。では、押してみましょう。

![赤い見出しと箇条書きの下に、チェックボックスが出ている](./img/run-03-class.png){.run style="width:304px"}

……`alert` が出ません。Consoleで調べてみます。

```js
const box = document.getElementById("agree");
box.onClick; // () => alert("hi")
box.onclick; // null
```

ブラウザが見るのは、小文字の `onclick` です。`onClick` に代入しても、だれも読まないプロパティが1つ増えただけでした。

## 3-3：イベントを付ける

`setProps` で、イベントも付けられるようにします。`on` で始まる名前で、値が関数なら、イベントとして付けます。`onClick` なら `"click"` です。

```ts
// src/render.ts
function setProps(dom: HTMLElement, props: Props): void {
  // ……
    if (key === "children") continue;
    (dom as any)[key] = value; // [!code --]
    if (key.startsWith("on") && typeof value === "function") { // [!code ++]
      dom.addEventListener(key.slice(2).toLowerCase(), value); // [!code ++]
    } else { // [!code ++]
      (dom as any)[key] = value; // [!code ++]
    } // [!code ++]
  }
```

::: info 補足：なぜ `onclick` に代入しないの？
`addEventListener` を使いましたが、さっき見つけた小文字の `onclick` に代入しても、よさそうに見えます。

実際、`dom.onclick = value` でも動きます。代入し直せば前の関数と入れ替わるので、`onClick` だけなら、そのほうが簡単です。

それでも `addEventListener` を使うのは、**`on○○` というプロパティのないイベント**があるからです。たとえば、日本語入力の変換が始まったことを知らせる `compositionstart` です。`dom.oncompositionstart` に関数を代入しても、呼ばれません。`addEventListener` なら、どのイベントも同じ書き方で付けられます。
:::

もう一度、チェックボックスを押してみましょう。今度は `hi` と出るはずです！

## 3-4：プロパティにない名前

もう1つ、付いていないものがあります。開発者ツールのElementsで `<p>` を見てください。`Form.mx` に書いた `data-id="form"` がありません。

原因は `onClick` のときと同じです。`data-id` というプロパティはDOMにないので、代入しても属性にはなりません。

その名前のプロパティがあるかどうかは、`in` で調べられます。なければ、属性として付けるように、`setProps` をもう一度直しましょう。

```ts
// src/render.ts
function setProps(dom: HTMLElement, props: Props): void {
  // ……
      dom.addEventListener(key.slice(2).toLowerCase(), value);
    } else { // [!code --]
    } else if (key in dom) { // [!code ++]
      (dom as any)[key] = value;
    } else if (value !== false && value !== null && value !== undefined) { // [!code ++]
      dom.setAttribute(key, value === true ? "" : String(value)); // [!code ++]
    }
```

もう一度Elementsで見ると、こうなっています。

```html
<p data-id="form"><label for="agree">同意する</label><input id="agree" type="checkbox"><br></p>
```

`data-id` が付きました。

::: info 補足：`checked` がElementsに出ない
`data-id` は出ましたが、同じ画面の `<input>` に書いた `checked` は、Elementsに見当たりません。チェックは付いているので不思議ですが、これは正しい動きです。

`checked` の**プロパティ**は「今チェックされているか」、**属性**は「最初にチェックされていたか」を表します。`setProps` は、次のようにプロパティのほうへ代入したので、属性は変わりません。

```ts
// src/render.ts の setProps の中
(dom as any)[key] = value; // dom.checked = true と同じ
```
:::

## まだ残っていること

`App.mx` から画面まで、図の流れが全部つながりました。第1部はここまでです。

ただ、`render` は画面を**1回作るだけ**です。もう一度呼んでみると、どうなるでしょうか。

```ts
// 試すだけ
render(app, root);
render(app, root);
```

ブラウザを見ると、こうなっています。

![見出しと箇条書きが、縦に2組並んでいる](./img/run-03-twice.png){.run style="width:304px"}

見出しが2つ並びます。末尾に足しているだけなので、当然ですね。これでは、ボタンを押して数字を変える、といったことができません。

第2部では、`render` をもう一度呼んだら画面が変わるようにします。

本物のReactでいうと、`render` は `react-dom/client` の `createRoot(container).render(app)` にあたります。

次へ：[ステップ4：素朴な再描画](./04-rerender)
