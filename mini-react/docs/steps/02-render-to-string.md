# ステップ2：renderToString

<Overview :step="2" />

## 書けるようになること

ステップ1で、`jsx{ }` と書けば、画面の形を表すオブジェクトが手に入るようになりました。文字も、`map` で作った一覧も、同じ `{ type, props }` の形にそろっています。

ただ、オブジェクトのままでは、`console.log` で眺めることしかできません。このステップで**HTMLの文字列**にして、ブラウザに出します。

図の右下です。先に `render` を作ってもよいのですが、文字列のほうがDOMより簡単なので、オブジェクトのたどり方に慣れるために先に作ります。

文字列を作るだけなら、ブラウザは要りません。サーバーでHTMLを作って送る方法（サーバーサイドレンダリング、SSR）の原型になります。

次の順に作ります。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 2-1 | `renderToString` | タグと文字を、HTMLの文字列にできる |
| 2-2 | `renderAttrs` | `id` や `className` などの属性も付けられる |
| 2-3 | `main.ts` | 作った文字列を、ブラウザで見られる |
| 2-4 | `escapeHtml` | `<` などの記号も、タグに化けずに文字として出る |
| 2-5 | `renderAttrs` と `renderToString` の手直し | `checked` のような値のない属性や、`<br />` のような閉じないタグも正しく出る |

## 目指す文字列

`ui/App.mx` のオブジェクトから、次の文字列が出てくれば成功です。

```html
<div id="app"><h1 class="title">Hello minix</h1><ul><li>りんご</li><li>みかん</li></ul></div>
```

## 2-1：タグと文字だけ

`createElement` が返したオブジェクトを、HTMLの文字列に変える関数 `renderToString` を作ります。最初は属性を無視して、タグと文字だけを出します。

`MiniElement` は2種類しかありません。文字なら中身を返し、要素なら子をつないでタグで挟みます。

```ts
// src/render-to-string.ts（新しく作る）
import type { MiniElement } from "./mini-react";

// MiniElement を1つ、HTMLの文字列に変える
export function renderToString(el: MiniElement): string {
  // 文字：中身をそのまま返す
  if (el.type === "TEXT_ELEMENT") {
    return el.props.nodeValue;
  }
  // 要素：子を文字列にしてつなぎ、タグで挟む
  const children = el.props.children.map(renderToString).join("");
  return `<${el.type}>${children}</${el.type}>`;
}
```

子にも同じ関数を使っています。子の、そのまた子も、同じように処理されていきます。

### 動かしてみる

それでは、動かしてみましょう。結果を表示するファイルを作って、Node.jsで実行します。

```ts
// src/ssr.ts（新しく作る）
import { app } from "../ui/App.mx";
import { renderToString } from "./render-to-string";

console.log(renderToString(app));
```

`import` の `"../ui/App.mx"` は、変換してできた `App.mx.ts` のほうを指しています。この先も、拡張子の `.ts` は省いて書きます。

`.mx` を変換してから、実行します。

```sh
sh gen.sh && npx tsx src/ssr.ts
```

こう出ました。

```html
<div><h1>Hello minix</h1><ul><li>りんご</li><li>みかん</li></ul></div>
```

もうHTMLらしくなりました。足りないのは属性です。

## 2-2：属性を付ける

次は、属性も出せるようにします。`props` を受け取って、開きタグの中に書く文字列を作る関数 `renderAttrs` を足しましょう。`children` 以外の `props` を、`名前="値"` の形で並べます。

```ts
// src/render-to-string.ts

// 属性を、開きタグの中に書く形に並べる // [!code ++]
function renderAttrs(props: Props): string { // [!code ++]
  let out = ""; // [!code ++]
  for (const [key, value] of Object.entries(props)) { // [!code ++]
    if (key === "children") continue; // [!code ++]
    out += ` ${key}="${value}"`; // [!code ++]
  } // [!code ++]
  return out; // [!code ++]
} // [!code ++]
```

これはファイルの最後に足します。次に、`renderToString` の開きタグの中で呼びます。

```ts
// src/render-to-string.ts
import type { MiniElement } from "./mini-react"; // [!code --]
import type { MiniElement, Props } from "./mini-react"; // [!code ++]
// ……
export function renderToString(el: MiniElement): string {
  // ……
  const children = el.props.children.map(renderToString).join("");
  return `<${el.type}>${children}</${el.type}>`; // [!code --]
  return `<${el.type}${renderAttrs(el.props)}>${children}</${el.type}>`; // [!code ++]
}
```

### 動かしてみる

もう一度、実行してみましょう。

```sh
sh gen.sh && npx tsx src/ssr.ts
```

今度は、属性も出ました。

```html
<div id="app"><h1 className="title">Hello minix</h1><ul><li>りんご</li><li>みかん</li></ul></div>
```

おしい。`className` は、HTMLの属性名ではありません。

JSXの名前は、HTMLの属性ではなく、DOMのプロパティに合わせてあります（`dom.className = "title"` と書きますよね）。文字列にするときは、属性名に戻しましょう。

```ts
// src/render-to-string.ts
// props の名前 → HTMLの属性名 // [!code ++]
const ATTR_NAMES: Record<string, string> = { // [!code ++]
  className: "class", // [!code ++]
  htmlFor: "for", // [!code ++]
}; // [!code ++]

// 属性を、開きタグの中に書く形に並べる
function renderAttrs(props: Props): string {
  let out = "";
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;
    out += ` ${key}="${value}"`; // [!code --]
    const name = ATTR_NAMES[key] ?? key; // [!code ++]
    out += ` ${name}="${value}"`; // [!code ++]
  }
  return out;
}
```

もう一度、同じコマンドで動かします。

```html
<div id="app"><h1 class="title">Hello minix</h1><ul><li>りんご</li><li>みかん</li></ul></div>
```

これで、目標の文字列と同じになりました！

## 2-3：ブラウザで見てみる

できた文字列を、ブラウザの画面でも見てみましょう。ブラウザが最初に読み込むのは `src/main.ts` です。ここに、`renderToString` の結果を画面へ入れるコードを書きます。

見比べられるように、同じ文字列を2通りに出します。

1. **HTMLとして読ませる**：どんな見た目になるかを見る
2. **ただの文字として出す**：どんなHTMLの文字列ができたかを見る

`.title` に色を付けるCSSも足しておきます。`class` が効いているかを、色で確かめるためです。

```ts
// src/main.ts（新しく作る）
import { app } from "../ui/App.mx";
import { renderToString } from "./render-to-string";

const html = renderToString(app);

const view = document.createElement("div");
view.innerHTML = html;   // HTMLとして読ませる

const pre = document.createElement("pre");
pre.textContent = html;  // 文字のまま見せる

const style = document.createElement("style");
style.textContent = ".title { color: tomato; }";

document.head.append(style);
document.getElementById("root")!.append(view, pre);
```

`innerHTML` に入れるのは、サーバーから届いたHTMLをブラウザが読むのと同じことです。

書けたら、ブラウザで開きます。

```sh
npm run dev
```

上がHTMLとして読ませたもの、下が同じ文字列をそのまま出したものです。見出しが赤いので、`class` も効いています。

![赤い見出しと箇条書きの下に、HTMLの文字列が出ている](./img/run-02-view.png){.run style="width:564px"}

## 2-4：文字がタグに化ける

画面には出ましたが、今の `renderToString` には危ないところがあります。文字の中に `<` や `>` が入っていたときです。確かめるために、`ui/App.mx` の一覧に、タグのような文字を足してみましょう。

```tsx
// ui/App.mx
const items = ["りんご", "みかん"]; // [!code --]
const items = ["りんご", "みかん", "<b>太字?</b>"]; // [!code ++]
```

保存して、ブラウザを見てみます。

![3つ目の項目が、太字の「太字?」になっている](./img/run-02-bold.png){.run style="width:304px"}

3つ目が、`<b>太字?</b>` という文字ではなく、太字の「**太字?**」になってしまいました。

オブジェクトの中ではただの文字だったのに、文字列につないだところで、タグと見分けがつかなくなったのです。もしこれが、利用者の入力した `<img src=x onerror="……">` だったら、書かれたスクリプトがほかの人の画面で動いてしまいます。XSSと呼ばれる攻撃です。

そこで、HTMLで特別な意味を持つ文字を、別の書き方に置き換えてから出すことにします。置き換えを行う関数を、`escapeHtml` という名前で作ります。

```ts
// src/render-to-string.ts

// HTMLで特別な意味を持つ文字を置き換える // [!code ++]
function escapeHtml(s: string): string { // [!code ++]
  return s // [!code ++]
    .replace(/&/g, "&amp;") // [!code ++]
    .replace(/</g, "&lt;") // [!code ++]
    .replace(/>/g, "&gt;") // [!code ++]
    .replace(/"/g, "&quot;"); // [!code ++]
} // [!code ++]
```

`&` を最初に置き換えるのがポイントです。後回しにすると、`&lt;` の `&` まで置き換わってしまいます。

これもファイルの最後に足します。文字と属性の値は、**どちらも** `escapeHtml` で置き換えてから出すようにします。

```ts
// src/render-to-string.ts
export function renderToString(el: MiniElement): string {
  // ……
  if (el.type === "TEXT_ELEMENT") {
    return el.props.nodeValue; // [!code --]
    return escapeHtml(el.props.nodeValue); // [!code ++]
  }
// ……
function renderAttrs(props: Props): string {
  // ……
    const name = ATTR_NAMES[key] ?? key;
    out += ` ${name}="${value}"`; // [!code --]
    out += ` ${name}="${escapeHtml(String(value))}"`; // [!code ++]
```

もう一度、ブラウザを見てみます。

![3つ目の項目が、太字にならず、文字のまま出ている](./img/run-02-escaped.png){.run style="width:304px"}

今度は `<b>太字?</b>` が、文字のまま出ました。確かめたら、一覧を元に戻します。

```tsx
// ui/App.mx
const items = ["りんご", "みかん", "<b>太字?</b>"]; // [!code --]
const items = ["りんご", "みかん"]; // [!code ++]
```

## 2-5：特別な値と、閉じないタグ

属性には、`名前="値"` と並べるだけでは、正しく出ないものもあります。フォームを出してみて、何が足りないのかを見つけましょう。まず、こういう画面を書きます。

```tsx
// ui/Form.mx（新しく作る）
import * as MiniReact from "../src/mini-react";

export const form = jsx{
  <p data-id="form">
    <label htmlFor="agree">同意する</label>
    <input id="agree" type="checkbox" checked disabled={false} onClick={() => alert("hi")} />
    <br />
  </p>
};
```

`src/ssr.ts` で、これも表示します。

```ts
// src/ssr.ts
import { app } from "../ui/App.mx";
import { form } from "../ui/Form.mx"; // [!code ++]
import { renderToString } from "./render-to-string";

console.log(renderToString(app));
console.log(renderToString(form)); // [!code ++]
```

それでは、実行してみます。

```sh
sh gen.sh && npx tsx src/ssr.ts
```

2行目の、`<input>` のあたりを見てみましょう。

```html
<input id="agree" type="checkbox" checked="true" disabled="false" onClick="()=&gt;alert(&quot;hi&quot;)"></input><br></br>
```

おかしなところが3つあります。

1. **`disabled="false"`**：HTMLの `disabled` は、値に関係なく「書いてあれば無効」です。使えないチェックボックスになってしまいます。
2. **`onClick="……"`**：関数のソースコードが、そのままHTMLに出ています。
3. **`</input>` と `</br>`**：この2つは、閉じタグを書かない要素です。

1と2は、`renderAttrs` で直します。値によって、出し方を変えます。

| 値 | 出し方 |
| --- | --- |
| `true` | 名前だけ |
| `false`、`null`、`undefined` | 出さない |
| 関数 | 出さない |
| それ以外 | `名前="値"` |

```ts
// src/render-to-string.ts
function renderAttrs(props: Props): string {
  // ……
    if (key === "children") continue;
    if (value === null || value === undefined || value === false) continue; // [!code ++]
    if (typeof value === "function") continue; // [!code ++]
    const name = ATTR_NAMES[key] ?? key;
    out += ` ${name}="${escapeHtml(String(value))}"`; // [!code --]
    if (value === true) { // [!code ++]
      out += ` ${name}`; // [!code ++]
    } else { // [!code ++]
      out += ` ${name}="${escapeHtml(String(value))}"`; // [!code ++]
    } // [!code ++]
  }
```

3は、`renderToString` で直します。閉じタグを書かない要素の一覧を用意して、それに当てはまるときは、開きタグだけを返します。

```ts
// src/render-to-string.ts
// 閉じタグを書かない要素 // [!code ++]
const VOID_ELEMENTS = new Set([ // [!code ++]
  "area", "base", "br", "col", "embed", "hr", "img", "input", // [!code ++]
  "link", "meta", "source", "track", "wbr", // [!code ++]
]); // [!code ++]

// MiniElement を1つ、HTMLの文字列に変える
export function renderToString(el: MiniElement): string {
  // 文字：中身をそのまま返す
  if (el.type === "TEXT_ELEMENT") {
    return escapeHtml(el.props.nodeValue);
  }
  if (VOID_ELEMENTS.has(el.type)) { // [!code ++]
    return `<${el.type}${renderAttrs(el.props)}>`; // [!code ++]
  } // [!code ++]
  // 要素：子を文字列にしてつなぎ、タグで挟む
```

### 動かしてみる

これで、3つとも直したはずです。もう一度、実行してみましょう。

```sh
sh gen.sh && npx tsx src/ssr.ts
```

2行目は、こうなりました。

```html
<p data-id="form"><label for="agree">同意する</label><input id="agree" type="checkbox" checked><br></p>
```

きれいになりました。

## まだ残っていること

これで、図の右側の道が通りました。ただ、この道は行き止まりです。

HTMLの文字列に、関数は入れられません。だから `onClick` は捨てるしかなく、チェックボックスを押しても `alert` は出ません。

押したら動く画面にするには、文字列ではなく、本物のDOMが要ります。次は図の左側に戻って、`render` を作ります。

本物のReactでいうと、`renderToString` は `react-dom/server` にある同じ名前の関数です。

次へ：[ステップ3：render](./03-render)
