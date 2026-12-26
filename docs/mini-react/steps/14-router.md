# ステップ14：ルーター

## このステップでやること

発展編の最後は、**ルーター**です。

普通のリンクで別のページへ移ると、ブラウザは新しいHTMLを読み込んで、画面を最初から作り直します。コンポーネントの状態も、全部捨てられます。

これに対して、HTMLを読み込むのは最初の1回だけにして、そのあとはJSがURLと画面を切り替える作りがあります。これを**SPA**（シングルページアプリケーション）と呼びます。読み直さないので、状態を残したままページを移れます。ReactでSPAを作るときによく使われるのが、React Routerです。

このステップでは、React Routerの `<Link>` や `/items/:id` にあたる機能を、mini-reactにも追加してみましょう。最初の1ページはサーバーが作り、そのあとはSPAとして動くようにします。使うのは、これまでに作った `useState` と `useEffect` だけです。`render.ts` は変えません。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 14-1 | `findRoute` | URLごとに、違うページを出せる |
| 14-2 | `Link` | 読み直さずに、URLだけを変えられる |
| 14-3 | `usePath`、`navigate` | リンクでも「戻る」でも、画面が切り替わる |
| 14-4 | `isPlainClick` | リンクを新しいタブでも開ける |
| 14-5 | `matchPath` | `/items/1` のようなURLから、値を取り出せる |
| 14-6 | `Page` に `key` を付ける | ページを移ったら、状態を最初からにできる |

## 14-1：URLごとに、ページを選ぶ

URLによって、違うページが出るようにします。まず、URLとページの対応表から、当てはまる行を返す関数 `findRoute` を作ります。

対応表は、サーバーとブラウザで**同じもの**を使います。同じURLから同じオブジェクトができるので、引き継ぐときに食い違いません。

```ts
// src/router.ts（新しく作る）
// URL とページを結び付ける
import type { Component } from "./mini-react";

export type Route = { pattern: string; page: Component };

// path に当てはまる行を返す（なければ undefined）
export function findRoute(routes: Route[], path: string): Route | undefined {
  return routes.find((route) => route.pattern === path);
}
```

次に、ページを用意します。これまでの `Page` は、トップページの中身になります。名前を `Home` に変えて、新しい `Page` を下に書きます。

```ts
// ui/Page.mx
import { useEffect, useState } from "../src/mini-react";
import { findRoute, type Route } from "../src/router"; // [!code ++]
// ……
// 画面全体 // [!code --]
export function Page({ renderedAt }: { renderedAt: string }) { // [!code --]
// トップページ // [!code ++]
function Home({ renderedAt }: { renderedAt: string }) { // [!code ++]
```

下に足すのは、ほかのページと、どのページにも出る `Header`、対応表の `routes`、そして新しい `Page` です。

```tsx
// ui/Page.mx

// このサイトについて // [!code ++]
function About() { // [!code ++]
  return jsx{ <p>mini-reactで作ったサイトです。</p> }; // [!code ++]
} // [!code ++]

// 当てはまるページがないとき // [!code ++]
function NotFound() { // [!code ++]
  return jsx{ <p>ページが見つかりません</p> }; // [!code ++]
} // [!code ++]

// どのページにも出る、上の部分 // [!code ++]
function Header() { // [!code ++]
  const [memo, setMemo] = useState(""); // [!code ++]
  return jsx{ // [!code ++]
    <header> // [!code ++]
      <a href="/">トップ</a> <a href="/about">このサイトについて</a> // [!code ++]
      <input // [!code ++]
        value={memo} // [!code ++]
        placeholder="メモ" // [!code ++]
        onInput={(e: Event) => setMemo((e.target as HTMLInputElement).value)} /> // [!code ++]
    </header> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`routes` は、`findRoute` に渡す対応表です。どのURLでどのコンポーネントを出すかを、1行ずつ書きます。サーバーでも使うので、`export` しておきます。

```ts
// ui/Page.mx

// URL とページの対応表 // [!code ++]
export const routes: Route[] = [ // [!code ++]
  { pattern: "/", page: Home }, // [!code ++]
  { pattern: "/about", page: About }, // [!code ++]
]; // [!code ++]
```

最後が、新しい `Page` です。今のURLを `path` として受け取り、`Header` の下に、そのURLに合うページを出します。

```tsx
// ui/Page.mx

// 画面全体 // [!code ++]
export function Page({ path, renderedAt }: { path: string; renderedAt: string }) { // [!code ++]
  const Current = findRoute(routes, path)?.page ?? NotFound; // [!code ++]
  return jsx{ // [!code ++]
    <div> // [!code ++]
      <Header /> // [!code ++]
      <Current renderedAt={renderedAt} /> // [!code ++]
    </div> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

1. **`findRoute(routes, path)`**：対応表から、`path` に当てはまる行を探します。`/about` なら `{ pattern: "/about", page: About }` です。
2. **`?.page`**：見つかった行から、出すコンポーネントを取り出します。見つからなければ `findRoute` は `undefined` を返すので、ここも `undefined` になります。
3. **`?? NotFound`**：`undefined` なら、代わりに `NotFound` を使います。

選んだコンポーネントは、変数 `Current` に入ります。`About` も `NotFound` も関数なので、値として変数に入れられます。大文字で始まる変数は、`<Current />` のように書くと、中身の関数がコンポーネントとして呼ばれます。

ここまでの3つは、どれもファイルの最後に、順に足していきます。

サーバーでは、開かれたURLを `path` として渡します。見つからなければ、404にします。

```ts
// src/ssr.ts
import { Page } from "../ui/Page.mx"; // [!code --]
import { Page, routes } from "../ui/Page.mx"; // [!code ++]
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";
import { findRoute } from "./router"; // [!code ++]

export function renderPage(): { html: string; json: string } { // [!code --]
  const props = { renderedAt: new Date().toLocaleTimeString() }; // [!code --]
export function renderPage(path: string): { status: number; html: string; json: string } { // [!code ++]
  const props = { path, renderedAt: new Date().toLocaleTimeString() }; // [!code ++]
  return {
    status: findRoute(routes, path) ? 200 : 404, // [!code ++]
```

`server.ts` では、URLから `path` を取り出して渡し、200か404かも、レスポンスに付けます。

```ts
// server.ts
async function sendPage(url: string, res: ServerResponse): Promise<void> {
  // ……
  const { html, json } = renderPage(); // [!code --]
  const { pathname } = new URL(url, "http://localhost");  // "/about?x=1" → "/about" // [!code ++]
  const { status, html, json } = renderPage(pathname); // [!code ++]
  res.statusCode = status; // [!code ++]
```

`main.ts` は、変えなくて大丈夫です。`path` も `props` に入って届くので、ブラウザも同じページを描きます。

### 動かしてみる

それでは、`npm run dev` を動かし直して、`/`、`/about`、`/zzz` を開いてみましょう。

![/ では count、/about では「mini-reactで作ったサイトです。」、/zzz では「ページが見つかりません」と出る](./img/run-14-pages.png){.run style="width:700px"}

それぞれ違う画面が出ます。

次に、上のメモ欄に何か打ってから、リンクを押します。

![メモ欄に「買い物」と打ってからリンクを押すと、/about に移って、メモ欄が空になる](./img/run-14-reload.png){.run style="width:594px"}

ページは移りました。その代わり、**メモが消えています**。ページをまるごと読み直したので、状態もなくなっています。

## 14-2：読み直さないリンク

メモが消えないように、ページを読み直さずに移動するリンクを作ります。利用者が、`<a>` の代わりにこう書けるようにしましょう。

```tsx
// イメージ
<Link to="/about">このサイトについて</Link>
```

`<a>` と違って、押しても状態は残ります。

ブラウザには、読み直さずにURLだけを変える `history.pushState` があります。`Link` が押されたら、ふつうの移動を止めて、代わりにこれを呼びます。まず、必要なものを `import` します。

```ts
// src/router.ts
import type { Component } from "./mini-react"; // [!code --]
import { createElement, type Component, type MiniElement } from "./mini-react"; // [!code ++]
```

`pushState` を呼ぶ `navigate` と、それを使う `Link` を足します。

```ts
// src/router.ts

// ページを読み直さずに、URL だけを変える // [!code ++]
export function navigate(to: string): void { // [!code ++]
  history.pushState(null, "", to); // [!code ++]
} // [!code ++]

// 読み直さずに移動するリンク // [!code ++]
export function Link({ to, children }: { to: string; children: MiniElement[] }): MiniElement { // [!code ++]
  const onClick = (e: MouseEvent) => { // [!code ++]
    e.preventDefault();  // ブラウザによるページの移動を止める // [!code ++]
    navigate(to); // [!code ++]
  }; // [!code ++]
  return createElement("a", { href: to, onClick }, children); // [!code ++]
} // [!code ++]
```

画面でも、`<a>` の代わりに `Link` を使います。

```ts
// ui/Page.mx
import { findRoute, type Route } from "../src/router"; // [!code --]
import { findRoute, Link, type Route } from "../src/router"; // [!code ++]
```

使うのは、`Header` の中です。

```html
<!-- ui/Page.mx の Header の中 -->
      <a href="/">トップ</a> <a href="/about">このサイトについて</a> <!-- [!code --] -->
      <Link to="/">トップ</Link> <Link to="/about">このサイトについて</Link> <!-- [!code ++] -->
```

::: info 補足：`<button>` ではだめなの？
`<button>` でも、ページは切り替えられます。`<a href>` にしているのは、普通のリンクの動きも残したいからです。`<a href>` なら、JSが届く前に押しても普通のリンクとして動きます。リンク先のコピーもできます。普通のリンクの上に、近道を足しているだけの形です。
:::

### 動かしてみる

もう一度、メモ欄に打ってから、リンクを押してみましょう。

![リンクを押すと、URLは /about に変わり、メモは残る。画面はトップページのまま](./img/run-14-url.png){.run style="width:594px"}

URLは `/about` に変わり、メモも残りました。あとは画面だけですが、トップページのままです。URLが変わっても、描画し直すきっかけがありません。

## 14-3：URLが変わったら、描画し直す

URLが変わったら、画面も切り替わるようにします。描画し直すきっかけは、`setState` です。だから、今のURLを**状態**にしてしまいます。

URLの変わり方は2つあります。

| きっかけ | ブラウザは知らせてくれるか |
| --- | --- |
| 「戻る」「進む」 | `popstate` イベントが届く |
| `pushState` を呼ぶ | 知らせてくれない |

下のほうは、自分で同じイベントを出して、そろえてしまいましょう。

```ts
// src/router.ts
import { createElement, type Component, type MiniElement } from "./mini-react"; // [!code --]
import { createElement, useEffect, useState, type Component, type MiniElement } from "./mini-react"; // [!code ++]
// ……
// ページを読み直さずに、URL だけを変える // [!code --]
// ページを読み直さずに、URL を変えて画面を切り替える // [!code ++]
export function navigate(to: string): void {
  history.pushState(null, "", to);
  dispatchEvent(new PopStateEvent("popstate"));  // pushState は知らせてくれないので、自分で知らせる // [!code ++]
}
```

今のURLを状態として持つ関数は、`usePath` という名前にします。

```ts
// src/router.ts

// 今の path。URL が変わると、描画し直す。initial はサーバーが使った path // [!code ++]
export function usePath(initial: string): string { // [!code ++]
  const [path, setPath] = useState(initial); // [!code ++]
  useEffect(() => { // [!code ++]
    const update = () => setPath(location.pathname); // [!code ++]
    addEventListener("popstate", update); // [!code ++]
    return () => removeEventListener("popstate", update); // [!code ++]
  }, []); // [!code ++]
  return path; // [!code ++]
} // [!code ++]
```

最初の値に `location.pathname` を使わず、`initial` で受け取っているのは、サーバーに `location` がないからです。サーバーが使った `path` をそのまま渡すので、引き継ぐときにも食い違いません。

`usePath` は、`useState` と `useEffect` を呼んでいるだけの、普通の関数です。こういう関数を**カスタムフック**と呼びます。箱は呼ばれた順番で決まるので、`Page` の中に直接書いたのと同じ動きになります。

```ts
// ui/Page.mx
import { findRoute, Link, type Route } from "../src/router"; // [!code --]
import { findRoute, Link, usePath, type Route } from "../src/router"; // [!code ++]
// ……
export function Page({ path, renderedAt }: { path: string; renderedAt: string }) {
  const Current = findRoute(routes, path)?.page ?? NotFound; // [!code --]
  const current = usePath(path); // [!code ++]
  const Current = findRoute(routes, current)?.page ?? NotFound; // [!code ++]
```

### 動かしてみる

それでは、リンクを押してから、「戻る」を押してみましょう。

![リンクを押すと /about の画面に変わり、戻るとトップの画面に戻る。メモはずっと残っている](./img/run-14-path.png){.run style="width:700px"}

リンクでも「戻る」でも、画面が切り替わります。メモも残っています！

トップページから離れると、Consoleに「停止」が出ます。`Home` ごと消えたので、中のタイマーも、ステップ13の仕組みが止めてくれました。

## 14-4：新しいタブでも開けるようにする

`Link` には、直しておきたいところがあります。Ctrl（Macは⌘）を押しながらリンクを押すと、新しいタブで開くはずです。ところが、今の画面が切り替わってしまいます。`preventDefault` で、ブラウザの便利な動きまで止めているからです。

そこで、普通のクリックのときだけ引き受けて、ほかはブラウザに任せます。

```ts
// src/router.ts
export function Link({ to, children }: { to: string; children: MiniElement[] }): MiniElement {
  const onClick = (e: MouseEvent) => {
    if (!isPlainClick(e)) return;  // 新しいタブで開くなどは、ブラウザに任せる // [!code ++]
    e.preventDefault();  // ブラウザによるページの移動を止める
```

普通のクリックかどうかは、`isPlainClick` で調べます。

```ts
// src/router.ts

// 左ボタンだけの、普通のクリックか // [!code ++]
function isPlainClick(e: MouseEvent): boolean { // [!code ++]
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey; // [!code ++]
} // [!code ++]
```

新しいタブで開いた `/about` は、サーバーが作ります。先に、サーバーをURLごとに分けておいたおかげです。

## 14-5：URLから、値を取り出す

パラメータの付いたURLにも、対応できるようにします。対応表に、こう書けるようになることを目指します。

```ts
// イメージ
{ pattern: "/items/:id", page: ItemPage }
```

当てはまるかどうかは、`/` で区切って、同じ位置どうしを比べて決めます。

```txt
/items/:id   →  ""  "items"  ":id"
/items/3     →  ""  "items"  "3"     → { id: "3" }
```

この比べ方を、`matchPath` という関数にして、`findRoute` の下に足します。当てはまれば、取り出した値を `{ id: "3" }` の形で返します。この形の型が `Params` です。

```ts
// src/router.ts
export type Route = { pattern: string; page: Component };
export type Params = { [name: string]: string }; // [!code ++]
// ……
// "/items/:id" と "/items/3" → { id: "3" }。当てはまらなければ null // [!code ++]
function matchPath(pattern: string, path: string): Params | null { // [!code ++]
  const names = pattern.split("/"); // [!code ++]
  const values = path.split("/"); // [!code ++]
  const matches = names.length === values.length // [!code ++]
    && names.every((name, i) => (isParam(name) ? values[i] !== "" : name === values[i])); // [!code ++]
  if (!matches) return null; // [!code ++]

  const pairs = names.map((name, i) => [name, values[i]]).filter(([name]) => isParam(name)); // [!code ++]
  return Object.fromEntries(pairs.map(([name, value]) => [name.slice(1), decodeURIComponent(value)])); // [!code ++]
} // [!code ++]

function isParam(name: string): boolean { // [!code ++]
  return name.startsWith(":"); // [!code ++]
} // [!code ++]
```

1. **前半**：当てはまるかを調べます。型とURLを `/` で区切り、数が同じで、全部の位置が合えば当てはまります。`:` で始まる位置は、空でなければ何でも構いません。
2. **後半**：`:` で始まる位置の値だけを取り出します。`name.slice(1)` は、`":id"` から `:` を外して `"id"` にするためです。

`decodeURIComponent` を通すのは、URLの中の日本語が `%E3%81%82` のような形になっているので、元の文字に戻すためです。

`findRoute` は、対応表を上から順に `matchPath` で調べるように変えます。取り出した値も画面で使うので、ページと一緒に返します。

```ts
// src/router.ts
export type Params = { [name: string]: string };
export type Match = { page: Component; params: Params }; // [!code ++]

// path に当てはまる行を返す（なければ undefined） // [!code --]
export function findRoute(routes: Route[], path: string): Route | undefined { // [!code --]
  return routes.find((route) => route.pattern === path); // [!code --]
} // [!code --]
// path に当てはまる最初の行を探し、そのページと、取り出した値を返す（なければ null） // [!code ++]
export function findRoute(routes: Route[], path: string): Match | null { // [!code ++]
  for (const { pattern, page } of routes) { // [!code ++]
    const params = matchPath(pattern, path); // [!code ++]
    if (params) return { page, params }; // [!code ++]
  } // [!code ++]
  return null; // [!code ++]
} // [!code ++]
```

次は画面です。項目1つのページ `ItemPage` を、対応表の `routes` の上に作ります。取り出した値は、`params` として受け取ります。

```tsx
// ui/Page.mx
import { findRoute, Link, usePath, type Route } from "../src/router"; // [!code --]
import { findRoute, Link, usePath, type Params, type Route } from "../src/router"; // [!code ++]
// ……
// 項目1つのページ // [!code ++]
function ItemPage({ params }: { params: Params }) { // [!code ++]
  const [likes, setLikes] = useState(0); // [!code ++]
  const next = Number(params.id) + 1; // [!code ++]
  useEffect(() => { document.title = `項目 ${params.id}`; }, [params.id]); // [!code ++]
  return jsx{ // [!code ++]
    <section> // [!code ++]
      <h1>項目 {params.id}</h1> // [!code ++]
      <button onClick={() => setLikes((n) => n + 1)}>いいね {likes}</button> // [!code ++]
      <Link to={`/items/${next}`}>次の項目へ</Link> // [!code ++]
    </section> // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`params` の値は、URLから切り出した文字です。次の番号を計算するところでは、`Number` で数に直しています。

作ったページを、対応表に足します。

```ts
// ui/Page.mx
export const routes: Route[] = [
  { pattern: "/", page: Home },
  { pattern: "/about", page: About },
  { pattern: "/items/:id", page: ItemPage }, // [!code ++]
];
```

`Header` には、項目1へのリンクを足します。

```html
<!-- ui/Page.mx の Header の中 -->
      <Link to="/">トップ</Link> <Link to="/about">このサイトについて</Link> <!-- [!code --] -->
      <Link to="/">トップ</Link> <Link to="/about">このサイトについて</Link> <Link to="/items/1">項目 1</Link> <!-- [!code ++] -->
```

最後に `Page` です。`findRoute` の結果から、ページと一緒に `params` も取り出します。

```ts
// ui/Page.mx
export function Page({ path, renderedAt }: { path: string; renderedAt: string }) {
  // ……
  const Current = findRoute(routes, current)?.page ?? NotFound; // [!code --]
  const { page: Current, params } = findRoute(routes, current) ?? { page: NotFound, params: {} }; // [!code ++]
```

`page: Current` は、`page` を `Current` という名前の変数で受け取る書き方です。当てはまる行がなければ、`NotFound` と空の `params` を使います。

取り出した `params` を、ページに渡します。

```html
<!-- ui/Page.mx の Page の中 -->
      <Current renderedAt={renderedAt} /> <!-- [!code --] -->
      <Current params={params} renderedAt={renderedAt} /> <!-- [!code ++] -->
```

### 動かしてみる

それでは、「項目 1」を開いて、「いいね」を3回押してから、「次の項目へ」を押します。

![項目1でいいねを3にしてから次へ進むと、項目2のいいねも3になっている](./img/run-14-carry.png){.run style="width:594px"}

見出しは「項目 2」に変わりました。では、いいねの数はどうでしょうか。まだ押していない項目2が、3になっています。項目1の数が、付いたままです。

## 14-6：残す状態と、捨てる状態

項目1も項目2も、同じ場所にいる、同じ `ItemPage` です。`params` が変わっても、`render` には「同じコンポーネントに、違う `props` が来た」としか見えません。

ステップ11で作った `key` が、ここで役に立ちます。`key` にURLを渡して、ページごとに別のコンポーネントだと教えます。

```html
<!-- ui/Page.mx の Page の中 -->
      <Current params={params} renderedAt={renderedAt} /> <!-- [!code --] -->
      <Current key={current} params={params} renderedAt={renderedAt} /> <!-- [!code ++] -->
```

### 動かしてみる

それでは、もう一度、同じように押してみましょう。

![項目1でいいねを3にしてから次へ進むと、項目2のいいねは0。メモは残っている](./img/run-14-reset.png){.run style="width:594px"}

できました！　項目2の「いいね」が、きちんと0から始まるようになりました。`Header` のメモのほうは、残したまま移動できています。

| コンポーネント | 移動すると | 理由 |
| --- | --- | --- |
| `Header` | 状態が残る | いつも同じ場所に、同じコンポーネントでいる |
| `Current` | 状態が消える | `key` が変わるので、別のコンポーネントになる |

どのページにも出る枠は `Current` の外に置く。それだけで、残すものと捨てるものを選べます。

::: info 補足：タブのタイトルが、前のページのままになる
状態のほかにも、前のページのまま残るものがあります。「項目 1」から「このサイトについて」へ移ると、タブは「項目 1」のままです。

タイトルを決めているのは、14-5で作った `ItemPage` の、この行だけだからです。

```tsx
// ui/Page.mx の ItemPage の中
useEffect(() => { document.title = `項目 ${params.id}`; }, [params.id]);
```

`useEffect` を `About` にも書けば直ります。何度も書くなら、`usePath` のように、カスタムフックにまとめられます。

```ts
// イメージ
function useTitle(title: string): void {
  useEffect(() => { document.title = title; }, [title]);
}
```
:::

## できあがり

URLを開いてからリンクを押すまでが、全部自分の作ったコードで動いています。

| すること | 動くもの | ステップ |
| --- | --- | --- |
| URLを開く | `findRoute` → `renderToString` | 1、2、14 |
| JSが届く | `hydrate` → `useEffect` | 12、13 |
| ボタンを押す | `setState` → Fiberの計算 → `commitRoot` | 5〜11 |
| リンクを押す | `pushState` → `setPath` → 差分だけ反映 → 後始末 | 13、14 |

ルーターを作るのに、`render.ts` は1行も変えませんでした。React Routerのようなライブラリが、React本体とは別に作れるのも、同じ理由です。

残っていることも、挙げておきます。

1. リンクで移った先のデータを、サーバーから取ってくる仕組みがない。トップに戻っても、「作った時刻」は最初のままです。
2. 1つの状態が変わっただけでも、全部のコンポーネントを呼び直している。
3. スクロールの位置が、移動しても変わらない。

1を引き受けているのが、Next.jsのようなフレームワークです。2は、本物のReactが力を入れて減らしているところです。

ここまで作った目で、ぜひ[本物のReact](https://github.com/facebook/react)のコードを開いてみてください。知っている名前が、たくさん見つかるはずです。

次へ：[応用：Fiberデバッガ](./15-debugger)
