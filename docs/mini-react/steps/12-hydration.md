# ステップ12：ハイドレーション

## このステップでやること

ここからは発展編です。ReactやReact Routerにある機能を、mini-reactにも追加して、仕組みを理解していきます。

最初は**ハイドレーション**です。Reactには、サーバーで作ったHTMLを先に画面へ出しておき、あとからブラウザ側のコンポーネントとつなぐ機能があります。`react-dom/client` の `hydrateRoot` です。JSが届くのを待たずに、画面の中身を見せられます。

このステップでは、これと同じ働きをする `hydrate` を作ってみましょう。サーバーでHTMLを作るところでは、ステップ2の `renderToString` を使います。[はじめに見た図](./00-flow)の、SSRのほうです。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 12-1 | `renderPage`、`server.ts` | HTMLに中身が入る。同じものが2つ並ぶ |
| 12-2 | `clearContent` | 1つになる。打った文字は消える |
| 12-3 | `hydrate`、`adoptDom` | 打った文字を残したまま、サーバーのDOMを引き継げる |
| 12-4 | `renderChildren` | 文字の区切りが残る |
| 12-5 | `attachEvents` | ボタンが動く |
| 12-6 | `findMismatch` | 食い違いに気づく |
| 12-7 | `props` の受け渡し | サーバーで決めた値を、ブラウザでも使える |

## 12-1：HTMLを返すサーバーを作る

まず、サーバーを作ります。ページを求められるたびに、`renderToString` の結果をHTMLに入れて返すサーバーです。

`ssr.ts` は、結果をConsoleに出すだけでした。呼ばれたら文字列を返すようにします。

```ts
// src/ssr.ts（全部書き換える）
// サーバーで実行して、画面を HTML 文字列にする（ブラウザ不要）
import { Page } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";

export function renderPage(): string {
  return renderToString(createElement(Page, null));
}
```

`index.html` には、差し込む場所の目印を書きます。`<div>` と目印の間に、空白や改行を入れないでください。空白も文字のDOMになるので、あとでブラウザが引き継ぐときに、余分な1つとして数えられてしまいます。

```html
<!-- index.html -->
    <div id="root"></div> <!-- [!code --] -->
    <div id="root"><!--ssr--></div> <!-- [!code ++] -->
```

サーバーは、Viteを組み込んで作ります。ここは本題ではないので、写すだけで大丈夫です。

```ts
// server.ts（新しく作る）
// 画面の HTML を作って返すサーバー（開発用）
import { readFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { createServer as createVite } from "vite";

const vite = await createVite({ server: { middlewareMode: true }, appType: "custom" });

async function sendPage(url: string, res: ServerResponse): Promise<void> {
  const { renderPage } = await vite.ssrLoadModule("/src/ssr.ts");  // 毎回、最新のコードを読む
  const template = await vite.transformIndexHtml(url, readFileSync("index.html", "utf8"));
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(template.replace("<!--ssr-->", () => renderPage()));
}

const server = createServer((req, res) => {
  // JS などは Vite が返す。Vite が知らない URL だけが、2つ目の関数に来る
  vite.middlewares(req, res, () => {
    sendPage(req.url!, res).catch((e) => {
      res.statusCode = 500;
      res.end(String(e));
    });
  });
});

server.listen(5173, () => console.log("http://localhost:5173/"));
```

`npm run dev` で、このサーバーが動くようにします。

```jsonc
// package.json
    "dev": "vite", // [!code --]
    "dev": "tsx server.ts", // [!code ++]
```

### 動かしてみる

動かしていた `npm run dev` を一度止めて、もう一度始めます。ブラウザで「ページのソースを表示」を選ぶと、JSが動く前のHTMLに、もう中身が入っています。

```html
<div id="root"><div><section><p>count: 0</p><button>+1</button>……
```

HTMLは期待どおりです。では、画面のほうはどうでしょうか。`count` の部分だけを写すと、こうなっています。

![count が4つ並んでいる。下の +1 を押すと、3つ目だけが 1 になる](./img/run-12-double.png){.run style="width:274px"}

同じ画面が、2組並んでしまいました。`Page` には `Count` が2つあるので、全部で4つ出ています。上の2つはサーバーのHTMLで、押しても動きません。下の2つは `render` が作ったもので、動きます。

## 12-2：まず、作り直してみる

同じものが2つ並ばないようにします。いちばん簡単なのは、最初に画面へ出すときに、もとの中身を捨ててしまうことです。

そのための関数 `clearContent` を、`dom.ts` に足します。

```ts
// src/dom.ts

export function clearContent(container: Node): void { // [!code ++]
  (container as Element).replaceChildren(); // [!code ++]
} // [!code ++]
```

`commitRoot` では、最初の描画のときだけ、これを呼びます。2回目からは、画面にあるのは自分が作ったDOMなので、捨てずに使い回すからです。

```ts
// src/render.ts
import { appendChild, createDom, insertBefore, propsChanged, removeChild, updateDom } from "./dom"; // [!code --]
import { appendChild, clearContent, createDom, insertBefore, propsChanged, removeChild, updateDom } from "./dom"; // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  console.log(`変更: ${changed.length} 件、削除: ${deleted.length} 件`);
  if (!currentRoot) clearContent(root.dom!); // 最初の描画。もとの中身を捨てる // [!code ++]
```

2つ並んでいたものが1つになり、ボタンも動きます。これでよさそうに見えますが、JSが届くまでに時間がかかると、困ることがあります。3秒遅れることにしてみましょう。

```ts
// src/main.ts
await new Promise((resolve) => setTimeout(resolve, 3000)); // 実験用。最後に消す // [!code ++]

render(createElement(Page, null), root);
```

### 動かしてみる

それでは、ページを開き直して、**3秒たつ前に**、入力欄へ `hello` と打ってみてください。

![3秒たつ前は入力欄に hello がある。3秒たつと、空になっている](./img/run-12-lost.png){.run style="width:594px"}

3秒たつと、消えてしまいます。見た目は同じでも、DOMが全部、別のものに替わったからです。

## 12-3：画面にあるDOMを拾う

打った文字が消えないように、画面にあるDOMを捨てずに使います。DOMを新しく作る代わりに、あるものを拾って、Fiberにつなぐ関数 `hydrate` を作りましょう。

サーバーとブラウザは、同じ `Page` から同じオブジェクトを作ります。だから、**Fiberを処理する順番と、DOMが並んでいる順番は同じ**です。前から順に、1つずつ拾っていけばよいはずです。

どこまで拾ったかは、親のFiberの `rest` に覚えておきます。中身は、「まだ拾われていない、最初の子」です。

![親の rest が指すDOMを子のFiberが拾い、rest が次の兄弟へ進む](./img/hydrate-rest.svg)

まず、DOMをたどる関数と、拾ってよいか調べる関数を用意します。

```ts
// src/dom.ts

// 拾う候補になる、最初の子 // [!code ++]
export function firstChildDom(parent: Node): Node | null { // [!code ++]
  return parent.firstChild; // [!code ++]
} // [!code ++]

// 拾う候補になる、次の兄弟 // [!code ++]
export function nextDom(dom: Node): Node | null { // [!code ++]
  return dom.nextSibling; // [!code ++]
} // [!code ++]

// dom は、この type の要素（またはテキスト）か // [!code ++]
export function matchesDom(dom: Node, type: string): boolean { // [!code ++]
  if (type === "TEXT_ELEMENT") return dom.nodeType === Node.TEXT_NODE; // [!code ++]
  return dom.nodeName.toLowerCase() === type;  // nodeName は "DIV" のように大文字 // [!code ++]
} // [!code ++]
```

`firstChildDom` と `nextDom` は、次に拾う候補を返します。`matchesDom` は、候補がFiberと同じ種類かどうかを調べます。

次に、Fiberに項目を2つ足します。拾ったかどうかの `adopted` と、さきほどの `rest` です。

```ts
// src/render.ts
import { appendChild, clearContent, createDom, insertBefore, propsChanged, removeChild, updateDom } from "./dom"; // [!code --]
import { appendChild, clearContent, createDom, firstChildDom, insertBefore, matchesDom, nextDom, propsChanged, removeChild, updateDom } from "./dom"; // [!code ++]
// ……
export type Fiber = {
  // ……
  moved: boolean; // 前回もいたが、DOMを動かす必要があるか
  adopted: boolean; // 今回、サーバーのDOMを拾ったか // [!code ++]
  rest: Node | null; // 自分のDOMの子のうち、まだ拾われていない最初のもの // [!code ++]
}
// ……
function createFiber({ el, old, moved }: NewChild, index: number, parent: Fiber): Fiber {
  // ……
    hooks: old ? old.hooks : [],
    adopted: false, // [!code ++]
    rest: null, // [!code ++]
  };
```

`createFiber` で作ったばかりのFiberは、まだ何も拾っていません。だから `false` と `null` から始めます。

使う側が呼ぶ `hydrate` は、「今回は拾う」という印を付けて、`render` を呼ぶだけです。

```ts
// src/render.ts
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  scheduleWork();
}

let hydrating = false; // サーバーのDOMを拾っている間（最初の1回）だけ true // [!code ++]
let adopted: Fiber[] = []; // サーバーのDOMを拾ったFiber // [!code ++]

// container の中にあるサーバーのDOMを拾って、el の画面として引き継ぐ // [!code ++]
export function hydrate(el: MiniElement, container: Element): void { // [!code ++]
  hydrating = true; // [!code ++]
  render(el, container); // [!code ++]
} // [!code ++]
```

その印が `hydrating` です。拾ったFiberは、あとでイベントを付けるときにも使うので、`adopted` という配列にためておきます。

`startRender` では、最初に拾う場所を決めます。いちばん上の `ROOT` の `rest` に、`<div id="root">` の最初の子を入れておきます。

```ts
// src/render.ts
function startRender(el: MiniElement, container: Element): void {
  // ……
    moved: false,
    adopted: false, // [!code ++]
    rest: hydrating ? firstChildDom(container) : null, // [!code ++]
  };
  // ……
  deleted = [];
  adopted = []; // [!code ++]
  nextUnitOfWork = wipRoot;
```

準備ができたので、Fiberを1つ処理するところで、拾うように切り替えます。`hydrating` が `true` の間は、`prepareDom` の代わりに `hydrateDom` を呼びます。

```ts
// src/render.ts
function performUnitOfWork(fiber: Fiber): Fiber | null {
  prepareDom(fiber); // [!code --]
  if (hydrating) hydrateDom(fiber); // [!code ++]
  else prepareDom(fiber); // [!code ++]
  reconcileChildren(fiber);
```

`hydrateDom` は、合うDOMがあれば拾い、なければいつもどおり作ります。拾う処理は `adoptDom` に任せます。これは、このすぐあとに作ります。

```ts
// src/render.ts

// ハイドレーション中の prepareDom。サーバーのDOMを拾い、拾えなければ普段どおり作る // [!code ++]
function hydrateDom(fiber: Fiber): void { // [!code ++]
  if (fiber.type === "ROOT") return; // [!code ++]
  if (typeof fiber.type === "function") return; // [!code ++]
  if (adoptDom(fiber)) return; // [!code ++]
  prepareDom(fiber); // [!code ++]
} // [!code ++]
```

`adoptDom` は、親の `rest` にあるDOMを調べて、合えば自分のものにします。そのとき、次に拾う場所も決めておきます。親の `rest` には次の兄弟を、自分の `rest` には自分の最初の子を入れます。

```ts
// src/render.ts

// サーバーのDOMのうち、このFiberに合うものを拾う。拾えたら true を返す // [!code ++]
function adoptDom(fiber: Fiber): boolean { // [!code ++]
  const parent = domParent(fiber); // [!code ++]
  const dom = parent.rest; // [!code ++]
  if (!dom || !matchesDom(dom, fiber.type as string)) return false; // [!code ++]
  parent.rest = nextDom(dom);  // 次の子は、この隣から探す // [!code ++]
  fiber.dom = dom; // [!code ++]
  fiber.rest = firstChildDom(dom);  // 自分の子は、この中から探す // [!code ++]
  fiber.adopted = true; // [!code ++]
  adopted.push(fiber); // [!code ++]
  return true; // [!code ++]
} // [!code ++]
```

::: info 補足：関数コンポーネントは、拾うときに飛ばしていいの？
`hydrateDom` は、関数のFiberが来ると、何も拾わずに終わります。1つ飛ばすと、そのあとが全部ずれてしまいそうに見えます。

ですが、大丈夫です。HTMLを作る側でも、同じように飛ばしているからです。`renderToString` は、関数を呼んで中身だけを出し、`<Count>` というタグは出しません。関数を除いた並びが、ちょうどDOMの並びになります。
:::

DOMを読んでいるだけで、書き換えてはいません。「計算中は画面に触らない」は、ここでも守っています。

残りは、`isNew` と `commitRoot` です。まず `isNew` から見ていきます。

`isNew` は、DOMがまだ画面の外にあるかを調べる関数でした。前回のFiberがいなければ「画面の外にある」とみなしています。これまでは、新しいFiberのDOMは、必ず画面の外で作っていたからです。

ところが、拾ったFiberは、前回のFiberがいないのに、DOMはもう画面にあります。このままだと `isNew` が間違えて、計算の途中で、画面のDOMに子を足してしまいます。そこで、`adopted` なら画面の外ではない、という条件を足します。

名前も変えます。「新しいけれど、もう画面にある」Fiberが出てきたので、`isNew` では、調べていることと合わなくなりました。画面の外にあるかを調べる関数なので、`isOffscreen` にします。

```ts
// src/render.ts
// DOMがまだ画面の外にあるか
function isNew(fiber: Fiber): boolean { // [!code --]
  return fiber.type !== "ROOT" && fiber.alternate === null; // [!code --]
function isOffscreen(fiber: Fiber): boolean { // [!code ++]
  return fiber.type !== "ROOT" && fiber.alternate === null && !fiber.adopted; // [!code ++]
```

`isNew` を呼んでいた2か所も、新しい名前に変えます。

```ts
// src/render.ts
function prepareDom(fiber: Fiber): void {
  // ……
  if (isNew(parent)) { // [!code --]
  if (isOffscreen(parent)) { // [!code ++]
// ……
function isPlaced(fiber: Fiber): boolean {
  return !isNew(fiber) && !fiber.moved; // [!code --]
  return !isOffscreen(fiber) && !fiber.moved; // [!code ++]
```

次は `commitRoot` です。12-2で足した `clearContent` は、画面の中身を全部捨てます。せっかく拾ったDOMまで捨ててしまわないように、`hydrating` の間は呼びません。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
  if (!currentRoot) clearContent(root.dom!); // 最初の描画。もとの中身を捨てる // [!code --]
  if (!currentRoot && !hydrating) clearContent(root.dom!); // 最初の描画。もとの中身を捨てる // [!code ++]
```

反映が終わったら、`adopted` を空にして、`hydrating` を `false` に戻します。拾うのは最初の1回だけで、2回目からは普通の差分更新です。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
  deleted = [];
  adopted = []; // [!code ++]
  hydrating = false; // 次からは、普通の描画 // [!code ++]
  currentRoot = root; // 今回の木が、次の比較相手になる
```

`main.ts` では、`render` の代わりに `hydrate` を呼びます。

```ts
// src/main.ts
import { render } from "./render"; // [!code --]
import { hydrate } from "./render"; // [!code ++]
// ……
render(createElement(Page, null), root); // [!code --]
hydrate(createElement(Page, null), root); // [!code ++]
```

### 動かしてみる

それでは、もう一度、3秒たつ前に `hello` と打ってみましょう。

![3秒たっても入力欄の hello が残っている。ただし count が 00 になっている](./img/run-12-kept.png){.run style="width:594px"}

今度は消えません！　フォーカスも残っています！

ただ、`count: 0` のはずが、`count: 00` になっています。しかも `+1` を押しても、何も起きません。順番に直します。

## 12-4：文字の区切りを残す

まず、`count: 00` になってしまうのを直します。

`<p>count: {count}</p>` の子は、`"count: "` と `"0"` の2つです。ところがHTMLにすると、境目が消えます。

| | 中身 |
| --- | --- |
| `children` | `"count: "` と `"0"` |
| HTML | `<p>count: 0</p>` |
| ブラウザのDOM | `"count: 0"` |

1つ目のFiberが `"count: 0"` を丸ごと拾い、2つ目は残っていないので、新しく `"0"` を作って足していました。

そこで、コメントを間に挟むことでDOMでも2つに分かれるようにしましょう。HTML化する際に、コメントを挟んで子どうしをつなぐ関数 `renderChildren` を作ります。

```ts
// src/render-to-string.ts

// 子をつなぐ。文字が隣り合うところには、1つに混ざらないように区切りを入れる // [!code ++]
function renderChildren(children: MiniElement[]): string { // [!code ++]
  let out = ""; // [!code ++]
  for (const [i, child] of children.entries()) { // [!code ++]
    const afterText = i > 0 && children[i - 1].type === "TEXT_ELEMENT"; // [!code ++]
    if (afterText && child.type === "TEXT_ELEMENT") out += "<!-- -->"; // [!code ++]
    out += renderToString(child); // [!code ++]
  } // [!code ++]
  return out; // [!code ++]
} // [!code ++]
```

区切りを入れるのは、1つ前の子も今の子も文字のときだけです。間にタグがあれば、もともと混ざりません。

`renderToString` では、子を `join` でつなぐ代わりに、これを呼びます。

```ts
// src/render-to-string.ts
export function renderToString(el: MiniElement): string {
  // ……
  const children = el.props.children.map(renderToString).join(""); // [!code --]
  const children = renderChildren(el.props.children); // [!code ++]
  return `<${el.type}${renderAttrs(el.props)}>${children}</${el.type}>`;
}
```

拾う側では、コメントを飛ばします。

```ts
// src/dom.ts
export function firstChildDom(parent: Node): Node | null {
  return parent.firstChild; // [!code --]
  return skipComments(parent.firstChild); // [!code ++]
}
// ……
export function nextDom(dom: Node): Node | null {
  return dom.nextSibling; // [!code --]
  return skipComments(dom.nextSibling); // [!code ++]
}

// コメント（文字の区切り）を飛ばす // [!code ++]
function skipComments(dom: Node | null): Node | null { // [!code ++]
  let d = dom; // [!code ++]
  while (d && d.nodeType === Node.COMMENT_NODE) d = d.nextSibling; // [!code ++]
  return d; // [!code ++]
} // [!code ++]
```

もう一度、開き直して3秒待ちます。

![3秒たったあとも count: 0 と出ている](./img/run-12-split.png){.run style="width:274px"}

`count: 0` に戻りました！　ちなみに、Reactで作られたページのソースに `<!-- -->` がたくさんあるのは、これと同じ理由です。

## 12-5：イベントを付ける

次に、ボタンを動くようにします。動かないのは、`onClick` が付いていないからです。HTMLには関数を書けないので、サーバーからは届いていません。`addEventListener` を呼ぶのは `createDom` の中ですが、拾ったDOMはそこを通りません。

そこで、拾ったDOMにイベントだけを付ける関数 `attachEvents` を作ります。

```ts
// src/dom.ts

// 拾ったDOMに、イベントだけを付ける（ほかの props は、もうHTMLに入っている） // [!code ++]
export function attachEvents(dom: Node, props: Props): void { // [!code ++]
  for (const [key, value] of Object.entries(props)) { // [!code ++]
    if (typeof value === "function") setProp(dom, key, undefined, value); // [!code ++]
  } // [!code ++]
} // [!code ++]
```

呼ぶのは `commitRoot` です。拾っておいた全部のFiberに、まとめて付けます。

```ts
// src/render.ts
import { appendChild, clearContent, createDom, firstChildDom, insertBefore, matchesDom, nextDom, propsChanged, removeChild, updateDom } from "./dom"; // [!code --]
import { appendChild, attachEvents, clearContent, createDom, firstChildDom, insertBefore, matchesDom, nextDom, propsChanged, removeChild, updateDom } from "./dom"; // [!code ++]
// ……
function commitRoot(root: Fiber): void {
  // ……
  if (!currentRoot && !hydrating) clearContent(root.dom!); // 最初の描画。もとの中身を捨てる
  for (const fiber of adopted) attachEvents(fiber.dom!, fiber.props); // [!code ++]
```

::: info 補足：拾ったその場で、イベントを付けてもよいのでは？
12-3で作った `adoptDom` は、拾ったFiberを `adopted` にためているだけです。

```ts
// src/render.ts の adoptDom の中
fiber.dom = dom;
// ……
adopted.push(fiber); // ここで attachEvents を呼べばよさそう
```

ここでイベントも付けてしまえば、ためておく必要はなさそうに見えます。

ですが、計算は、途中で捨てられて最初からやり直すことがあります。拾ったときに付けると、やり直した分だけ**二重に付いて**、1回押しただけで何度も動きます。作ったDOMなら一緒に捨てられますが、拾ったDOMは画面に残るからです。

このように、計算の間にするのは、**途中で捨てられても困らない処理だけ**にしています。たとえば `appendChild` もしていますが、つなぐ先は、今回作ったばかりで、まだ画面の外にあるDOMです。もとのFiberの `alternate` を `null` にするのも、もう使わない前々回の木を切り離すだけなので、何度やり直しても困りません。画面のDOMを変えるのは、計算が終わったあとの `commitRoot` だけです。
:::

それでは、`+1` を押してみましょう。

![+1 を1回押すと、上の count が 1 になる](./img/run-12-events.png){.run style="width:274px"}

`+1` も「いいね」も動くようになりました！

## 12-6：食い違いに気づく

引き継げるようになりましたが、サーバーとブラウザが違うものを描いたら、どうなるでしょうか。わざと食い違うコンポーネントを作って、試してみます。

```ts
// ui/Page.mx
// 実験用：どこで描いたか // [!code ++]
function Where() { // [!code ++]
  return jsx{ <p>描いた場所: {typeof window === "undefined" ? "サーバー" : "ブラウザ"}</p> }; // [!code ++]
} // [!code ++]

// 画面全体
export function Page() {
```

これを、`Page` の中に置きます。

```html
<!-- ui/Page.mx の Page の中 -->
      <ItemList length={3} />
      <Where /> <!-- [!code ++] -->
```

ブラウザで開くと、こうなりました。

![「描いた場所: サーバー」と出ている。Consoleには何も出ていない](./img/run-12-where.png){.run style="width:344px"}

ブラウザで動いているのに、「描いた場所: サーバー」のままです。`+1` を何度押しても直りません。

描画し直すときは、前回のFiberと、今回 `Where` を呼んで返ってきたオブジェクトを比べます。どちらもブラウザで作ったものなので、文字は両方とも「ブラウザ」です。だから「変わっていない」とみなされます。画面のDOMだけが「サーバー」のままですが、DOMとは比べていないので、**気づく機会がありません**。

そこで、DOMを拾うときに、**そのDOMの種類と文字が、Fiberの `type` と `props` に合っているか**を調べておきます。タグ名は、拾ってよいかを決める `matchesDom` がもう調べています。足りないのは文字の中身です。

```ts
// src/dom.ts
// dom は、この type の要素（またはテキスト）か // [!code --]
export function matchesDom(dom: Node, type: string): boolean { // [!code --]
  if (type === "TEXT_ELEMENT") return dom.nodeType === Node.TEXT_NODE; // [!code --]
// dom は、この type と props から作られたものか（要素はタグ名だけ、テキストは中身も見る） // [!code ++]
export function matchesDom(dom: Node, type: string, props: Props): boolean { // [!code ++]
  if (type === "TEXT_ELEMENT") { // [!code ++]
    return dom.nodeType === Node.TEXT_NODE && dom.nodeValue === props.nodeValue; // [!code ++]
  } // [!code ++]
```

食い違いを見つけたら、引き継ぐのをあきらめて、全部を作り直します。1つずれると、後ろも次々にずれるので、どこまでが正しいかを見分けにくいからです。

作り直すのは、計算が最後まで終わってからにします。それまでの間、食い違った最初のFiberを `hydrationMismatch` に覚えておきます。計算をやり直すときは、`adopted` と一緒に空へ戻します。

```ts
// src/render.ts
let adopted: Fiber[] = []; // サーバーのDOMを拾ったFiber
let hydrationMismatch: Fiber | null = null; // サーバーのDOMと食い違った、最初のFiber // [!code ++]
// ……
function startRender(el: MiniElement, container: Element): void {
  // ……
  adopted = [];
  hydrationMismatch = null; // [!code ++]
  nextUnitOfWork = wipRoot;
```

食い違いを見つけるのは、DOMを拾う `adoptDom` です。`matchesDom` に `props` も渡して、合わなければ、そのFiberを記録します。

```ts
// src/render.ts
function adoptDom(fiber: Fiber): boolean {
  if (isEmptyText(fiber)) return false; // [!code ++]
  const parent = domParent(fiber);
  const dom = parent.rest;
  if (!dom || !matchesDom(dom, fiber.type as string)) return false; // [!code --]
  if (!dom || !matchesDom(dom, fiber.type as string, fiber.props)) { // [!code ++]
    hydrationMismatch ??= fiber; // [!code ++]
    return false; // [!code ++]
  } // [!code ++]
```

`??=` は、まだ `null` のときだけ入れる書き方です。これで、最初の1つだけが残ります。

先頭で呼んでいる `isEmptyText` は、空の文字かどうかを調べる関数です。空の文字はHTMLに何も出ないので、拾えないのが当然です。食い違いには数えません。

```ts
// src/render.ts

// 空の文字は、HTMLに出ない。拾えないのが当然なので、食い違いに数えない // [!code ++]
function isEmptyText(fiber: Fiber): boolean { // [!code ++]
  return fiber.type === "TEXT_ELEMENT" && fiber.props.nodeValue === ""; // [!code ++]
} // [!code ++]
```

食い違いは、もう1種類あります。全部のFiberが拾い終わったのに、サーバーのDOMが余っている場合です。このときは、余ったDOMの親の `rest` に、まだ何か残っています。`findMismatch` で、両方をまとめて調べます。

```ts
// src/render.ts
function workLoop(): void {
  // ……
    commitRoot(wipRoot);
    wipRoot = null;
  }
}

// 食い違ったFiberを返す（なければ null）。DOMが余っていれば、その親を返す // [!code ++]
function findMismatch(root: Fiber): Fiber | null { // [!code ++]
  return hydrationMismatch ?? [root, ...adopted].find((f) => f.rest) ?? null; // [!code ++]
} // [!code ++]
```

あきらめるときに呼ぶのが `giveUpHydration` です。`hydrating` を `false` にして、描画し直します。すると普通の最初の描画になるので、サーバーのDOMは12-2の `clearContent` が片づけてくれます。

```ts
// src/render.ts
function findMismatch(root: Fiber): Fiber | null {
  return hydrationMismatch ?? [root, ...adopted].find((f) => f.rest) ?? null;
}

// サーバーのDOMを引き継ぐのをあきらめ、普通の最初の描画としてやり直す // [!code ++]
function giveUpHydration(): void { // [!code ++]
  const { type, props } = findMismatch(wipRoot!)!; // [!code ++]
  console.warn("サーバーの HTML と食い違ったので、全部作り直します:", type, props); // [!code ++]
  hydrating = false; // [!code ++]
  rerender(); // [!code ++]
} // [!code ++]
```

最後に、`workLoop` で計算が終わったところに、この分かれ道を足します。食い違いがあれば、反映せずにやり直します。

```ts
// src/render.ts
function workLoop(): void {
  // ……
    scheduleWork();
  } else if (wipRoot && hydrating && findMismatch(wipRoot)) { // [!code ++]
    giveUpHydration(); // [!code ++]
  } else if (wipRoot) {
```

### 動かしてみる

それでは、もう一度開いてみましょう。

![「描いた場所: ブラウザ」と出ている。Consoleに、食い違ったので全部作り直すという警告が出ている](./img/run-12-warn.png){.run style="width:344px"}

Consoleに警告が出て、「描いた場所: ブラウザ」になりました。正しい画面にはなりますが、全部作り直しているので、先に打った文字は消えます。食い違いは、**直してもらうものではなく、なくすもの**です。

::: info 補足：書いたとおりのHTMLなのに、食い違うことがある？
サーバーとブラウザで同じコンポーネントに同じ値を渡していても、食い違うことがあります。たとえば `<p>` の中に `<div>` を書いた場合です。HTMLの決まりで置けないので、ブラウザは読むときに `<p>` を途中で閉じてしまいます。`<table>` のすぐ下に `<tr>` を書いたときも、間に `<tbody>` が足されて、同じことになります。
:::

## 12-7：サーバーの値を、ブラウザに届ける

食い違いを起こさないために、サーバーで決めた値を、ブラウザにも届けられるようにします。

よくある食い違いは、時刻です。`Page` の中で `new Date()` を読むと、サーバーで呼んだ時刻と、ブラウザで呼んだ時刻がずれます。

これを防ぐのは、ライブラリではなく**利用者の責任**です。ライブラリは、コンポーネントの中で何をしているかまでは調べません。12-6で作ったとおり、できあがった結果が違うことに、あとから気づくだけです。

| すること | だれが |
| --- | --- |
| 呼ぶたびに変わる値を、コンポーネントの外で一度だけ作る | 利用者 |
| 作った値を、同じ `props` としてサーバーとブラウザの両方で渡す | 利用者（ふだんはNext.jsなどが代わりに行う） |
| いちばん上のコンポーネントに、最初の `props` を渡せるようにしておく | ライブラリ |
| できたFiberの木とDOMが食い違わないか調べる | ライブラリ |

3つ目は、もうできています。`renderToString` も `hydrate` も `createElement` の結果を受け取るので、そこに `props` を入れるだけです。

```ts
// イメージ
renderToString(createElement(Page, props));  // サーバー
hydrate(createElement(Page, props), root);   // ブラウザ
```

だから、`render.ts` や `render-to-string.ts` は変えません。ここから書くのは、ライブラリを**呼ぶ側**のコードです。`ssr.ts`、`server.ts`、`main.ts` は、`Page` とライブラリをつなぐ部分で、ふだんはNext.jsなどが代わりに受け持っています。

まず、サーバーで `props` を作って `Page` に渡します。ブラウザでも同じ `props` が要るので、HTMLと一緒に送れるように、JSONにもしておきます。

```ts
// src/ssr.ts
export function renderPage(): string { // [!code --]
  return renderToString(createElement(Page, null)); // [!code --]
} // [!code --]
export function renderPage(): { html: string; json: string } { // [!code ++]
  const props = { renderedAt: new Date().toLocaleTimeString() }; // [!code ++]
  return { // [!code ++]
    html: renderToString(createElement(Page, props)), // [!code ++]
    json: JSON.stringify(props).replace(/</g, "\\u003c"),  // 値の中の </script> で終わらないように // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`index.html` には、JSONを入れる場所を足します。

```html
<!-- index.html -->
    <div id="root"><!--ssr--></div>
    <script id="props" type="application/json"><!--props--></script> <!-- [!code ++] -->
```

`server.ts` では、HTMLとJSONを、それぞれの場所に入れます。

```ts
// server.ts
async function sendPage(url: string, res: ServerResponse): Promise<void> {
  // ……
  res.end(template.replace("<!--ssr-->", () => renderPage())); // [!code --]
  const { html, json } = renderPage(); // [!code ++]
  res.end(template.replace("<!--ssr-->", () => html).replace("<!--props-->", () => json)); // [!code ++]
```

::: info 補足：`props` に、何でも入れてよい？
`props` は、JSONにしてHTMLに書き込みました。そのため、JSONにできない関数などは入れられません。ページのソースからだれでも読めるので、秘密の値も入れないでください。
:::

ブラウザでは、それを読んで `Page` に渡します。実験用の3秒待ちも消しておきます。

```ts
// src/main.ts
await new Promise((resolve) => setTimeout(resolve, 3000)); // 実験用。最後に消す // [!code --]

hydrate(createElement(Page, null), root); // [!code --]
// サーバーが使ったのと同じ props を受け取る // [!code ++]
const props = JSON.parse(document.getElementById("props")!.textContent!); // [!code ++]

hydrate(createElement(Page, props), root); // [!code ++]
```

`Where` は、ここでは消しておきます。次のステップで、正しい形で作り直します。

```ts
// ui/Page.mx
// 実験用：どこで描いたか // [!code --]
function Where() { // [!code --]
  return jsx{ <p>描いた場所: {typeof window === "undefined" ? "サーバー" : "ブラウザ"}</p> }; // [!code --]
} // [!code --]

// 画面全体
export function Page() { // [!code --]
export function Page({ renderedAt }: { renderedAt: string }) { // [!code ++]
```

`Page` では、受け取った時刻を、いちばん上に出します。

```html
<!-- ui/Page.mx の Page の中 -->
    <div>
      <p>作った時刻: {renderedAt}</p> <!-- [!code ++] -->
```

置いてあった `<Where />` も消します。

```html
<!-- ui/Page.mx の Page の中 -->
      <ItemList length={3} />
      <Where /> <!-- [!code --] -->
```

### 動かしてみる

`server.ts` を変えたので、`npm run dev` を動かし直してください。それから、ページを開きます。

![いちばん上に「作った時刻」が出ている。Consoleに警告はない](./img/run-12-props.png){.run style="width:304px"}

時刻が出て、警告は出ません。

全体の流れを、動く順に並べておきます。

| | すること |
| --- | --- |
| <span style="white-space: nowrap">サーバー</span> | 1. 利用者のコードが、`props` を作る |
| | 2. `Page` に `props` を渡して、`renderToString` でHTMLを作る |
| | 3. HTMLと、`props` のJSONを送る |
| <span style="white-space: nowrap">ブラウザ</span> | 4. HTMLを表示する（見えるが、まだ動かない） |
| | 5. JSONから `props` を読む |
| | 6. `Page` に同じ `props` を渡して、`hydrate` で画面のDOMを拾う |
| | 7. あとは、普通の差分更新 |

`Page` は2と6で、同じ `props` を使って**2回呼ばれます**。計算が一度で済むのは、`props` だけです。だから、`Page` の中では「**呼ぶたびに結果が変わることをしない**」というのが、利用者の守る約束になります。

::: info 補足：JSが動く前に押したボタンは、どうなる？
表の4と6の間は、画面は見えているのに、JSはまだ動いていません。その間にボタンを押すと、その1回は失われます。押した時点では、まだ `onClick` が付いていないからです。入力欄に打った文字は残りますが、`text` の状態には入っていないので、次に1文字打つまで、あいさつの行には出ません。

「見えるけれど、まだ動かない」時間は、JSが大きいほど長くなります。
:::

## まだ残っていること

サーバーがHTMLを作り、ブラウザが引き継ぎ、あとは差分で更新する。1つにつながりました。

ただ、計算が減ったわけではありません。`Page` は両方で呼ばれ、Fiberも全部作られます。減ったのは、DOMを作り直す仕事と、その間の真っ白な時間です。

次は、Reactの `useEffect` を追加します。`Where` のような「ブラウザでだけ行うこと」も、そこに書けるようになります。

次へ：[ステップ13：useEffect](./13-use-effect)
