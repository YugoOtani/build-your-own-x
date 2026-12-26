# ステップ11：key

## このステップでやること

コンポーネントに状態を持たせられるようになりました。`<Count />` を2つ並べれば、それぞれが自分の数を持ちます。

ただ、コンポーネントを見分ける方法は、ステップ8からずっと「同じ順番の、同じ種類」です。一覧の順番が変わると、これでは足りません。

このステップで、`key` という目印を使えるようにします。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 11-1 | `createElement` の手直し | `<li key={id}>` |
| 11-2 | `matchChildren` | 行を足しても消しても、状態が正しい行に残る |
| 11-3 | `markMoved` | 並べ替えると、画面の順番も変わる |

## 「いいね」が、隣の行に移る

まず、困るところを見ておきます。一覧に「いいね」と、並べ替えのボタンを足してください。

```ts
// ui/Page.mx
function Item({ text }: { text: string }) {
  return jsx{ <li>{text}</li> }; // [!code --]
  const [likes, setLikes] = useState(0); // [!code ++]
  return jsx{ <li>{text} <button onClick={() => setLikes((n) => n + 1)}>いいね {likes}</button></li> }; // [!code ++]
}
// ……
function ItemList({ length }: { length: number }) {
  const [items, setItems] = useState(Array.from({ length }, (_, i) => `項目 ${i}`));
  const [next, setNext] = useState(length);  // 次に足す項目の番号 // [!code ++]
  const add = () => { // [!code ++]
    setItems((xs) => [`項目 ${next}`, ...xs]); // [!code ++]
    setNext((n) => n + 1); // [!code ++]
  }; // [!code ++]
```

ボタンは、「1件消す」の代わりに、次の5つを並べます。

```html
<!-- ui/Page.mx の ItemList の中 -->
      <button onClick={() => setItems((xs) => xs.slice(0, -1))}>1件消す</button> <!-- [!code --] -->
      <button onClick={add}>先頭に足す</button> <!-- [!code ++] -->
      <button onClick={() => setItems((xs) => xs.slice(1))}>先頭を消す</button> <!-- [!code ++] -->
      <button onClick={() => setItems((xs) => [...xs].reverse())}>逆順</button> <!-- [!code ++] -->
      <button onClick={() => setItems((xs) => [...xs.slice(-1), ...xs.slice(0, -1)])}>末尾を先頭へ</button> <!-- [!code ++] -->
      <button onClick={() => setItems((xs) => [...xs.slice(1), ...xs.slice(0, 1)])}>先頭を末尾へ</button> <!-- [!code ++] -->
```

項目0に2回、項目1に1回「いいね」してから、「先頭を消す」を押します。

![いいねは項目0が2、項目1が1、項目2が0。先頭を消すと、項目1が2、項目2が1になる](./img/run-11-shift.png){.run style="width:654px"}

消えたのは項目0なのに、いいねの数は**その場に残って**、隣の行のものになりました。ステップ8では「書き換えが多い」だけでしたが、今度は結果が間違っています。

原因は、箱の引き継ぎ方ではなく、**引き継ぐ相手の選び方**です。

![順番で選ぶと項目1が項目0の箱を受け取り、key で選ぶと項目1が自分の箱を受け取る](./img/key-match.svg)

「何番目か」ではなく「どの項目か」で相手を選べば、直るはずです。ただ、どの行がどの項目なのかは、ライブラリには分かりません。知っているのは、一覧を書く利用者だけです。

そこで、利用者が `key` という目印を付けて、「どの項目か」を伝えられるようにしましょう。こう書けるようになることを目指します。

```tsx
// イメージ
<Item key={x} text={x} />
```

並びが変わっても、`key` が同じなら同じ行とみなします。

## 11-1：`key` を受け取る

まず、JSXに書いた `key` を、`createElement` で受け取れるようにします。

`key` は、画面に出すものでも、コンポーネントが受け取るものでもありません。`render` が、前回の相手を探すときに読む目印です。だから `props` の外に出します。文字の要素には `key` を書く場所がないので、いつも `null` です。

```ts
// src/mini-react.ts
export type MiniElement = { type: string | Component; props: Props }; // [!code --]
export type MiniElement = { // [!code ++]
  type: string | Component; // [!code ++]
  key: string | null; // 兄弟の中での目印。なければ null // [!code ++]
  props: Props; // [!code ++]
}; // [!code ++]
// ……
function createTextElement(text: string | number): MiniElement {
  return {
    type: "TEXT_ELEMENT",
    key: null, // [!code ++]
```

`createElement` には、JSXに書いた属性が、`key` も含めて `props` にまとめて届きます。そこから `key` だけを抜き取り、残りの `rest` を、今までの `props` の代わりに並べます。

```ts
// src/mini-react.ts
export function createElement(
  // ……
): MiniElement {
  const { key, ...rest } = props ?? {}; // key だけを抜き取る // [!code ++]
  return {
    type,
    key: key === undefined ? null : String(key), // [!code ++]
    props: {
      ...props, // 属性を、そのまま並べる // [!code --]
      ...rest, // [!code ++]
```

`key` を `String` で文字列にそろえているのは、`key={1}` と `key="1"` を同じ目印にするためです。

一覧の `Item` に、`key` を付けておきます。

```html
<!-- ui/Page.mx の ItemList の中 -->
        {items.map((x) => jsx{ <Item text={x} /> })} <!-- [!code --] -->
        {items.map((x) => jsx{ <Item key={x} text={x} /> })} <!-- [!code ++] -->
```

まだ使っていないので、動きは変わりません。

::: info 補足：コンポーネントの中で `key` を読める？
`Item` には、`key={x}` と `text={x}` で、同じ値を2回渡しています。`key` だけにして、コンポーネントの中で読めばよさそうですが、読めません。`props` から抜き取っているからです。同じ値をコンポーネントの中でも使いたいときは、`text={x}` のように、別の名前でも渡します。本物のReactも同じです。
:::

## 11-2：`key` で相手を探す

次に、受け取った `key` を使って、引き継ぐ相手を探せるようにします。

まず、Fiberにも `key` を持たせます。前回の子と今回の子の `key` を比べるには、前回の分を覚えておく必要があるからです。

```ts
// src/render.ts
export type Fiber = {
  type: string | Component; // タグの名前か、関数
  key: string | null; // [!code ++]
// ……
function startRender(el: MiniElement, container: Element): void {
  // ……
    type: "ROOT",
    key: null, // [!code ++]
```

`ROOT` はいつも1つだけで、兄弟がいません。見分ける必要がないので `null` です。

### `reconcileChildren` を、処理ごとの関数に分ける

直すのは、前回の子と比べて子のFiberを作る `reconcileChildren` です。

今の `reconcileChildren` は、1つの `for` の中で、相手選びも、Fiber作りも、つなぐのも、消すものを集めるのも、全部行っています。また、前回の子を先頭から1つずつ進めているので、離れた場所にいる相手は見つけられません。まずは、この関数のリファクタリングから行いましょう。

1つの `for` で全部行うのをやめて、処理ごとに関数に分けます。

1. **`childrenOf`**：前回の子を、配列にする
2. **`matchChildren`**：今回の子が、それぞれ前回のどの子を引き継ぐかを決める
3. **`createFiber`**：決まったとおりに、子のFiberを作る
4. **`linkChildren`**：できたFiberを、親と兄弟につなぐ

`matchChildren` が決めたことは、あとの関数でも使います。そこで、「どの子が、どの子を引き継ぐか」を表す型を先に決めます。今回の子が `NewChild`、前回の子が `OldChild` です。

```ts
// src/render.ts

// 今回の子1つと、その相手 // [!code ++]
type NewChild = { // [!code ++]
  el: MiniElement;     // createElement が作ったオブジェクト // [!code ++]
  old: Fiber | null;   // 引き継ぐ前回の Fiber（null なら新しい子） // [!code ++]
}; // [!code ++]

// 前回の子1つと、引き継がれたかどうか // [!code ++]
type OldChild = { // [!code ++]
  fiber: Fiber;        // 前回の Fiber // [!code ++]
  used: boolean;       // 今回の子に引き継がれたか（false なら消す） // [!code ++]
}; // [!code ++]
```

ここから `linkChildren` までは、書いた順に、ファイルの最後へ足していきます。

今回の子を並べた配列を `news`、前回の子を並べた配列を `olds` とします。「先頭を消す」を押したときに、こうなるのが目標です。

```ts
// イメージ
news = [
  { el: 項目1, old: 前回の項目1 },
  { el: 項目2, old: 前回の項目2 },
];
olds = [
  { fiber: 前回の項目0, used: false }, // 引き継がれなかったので、消す
  { fiber: 前回の項目1, used: true },
  { fiber: 前回の項目2, used: true },
];
```

この形さえできれば、Fiberを作るには `news` を、消すものを集めるには `olds` を見るだけで済みます。

それでは、1つずつ作っていきましょう。まず `childrenOf` です。Fiberの子は `child` と `sibling` でつながっているので、それをたどって配列にします。

```ts
// src/render.ts

// 子の Fiber を、配列にして返す // [!code ++]
function childrenOf(fiber: Fiber | null): Fiber[] { // [!code ++]
  const children: Fiber[] = []; // [!code ++]
  for (let f = fiber?.child ?? null; f; f = f.sibling) children.push(f); // [!code ++]
  return children; // [!code ++]
} // [!code ++]
```

引数に `null` も受け取れるようにしているのは、初めて描画するときには、前回のFiberがないからです。そのときは空の配列を返します。

次に、相手を決める `matchChildren` です。ここではまだ `key` を使わず、今までと同じ「同じ順番の、同じ `type`」で選びます。

```ts
// src/render.ts

// 同じ順番で、type も同じものどうしを、結び付ける // [!code ++]
function matchChildren(news: NewChild[], olds: OldChild[]): void { // [!code ++]
  for (const [i, n] of news.entries()) { // [!code ++]
    const o = olds[i]; // [!code ++]
    if (o && o.fiber.type === n.el.type) { // [!code ++]
      n.old = o.fiber; // [!code ++]
      o.used = true; // [!code ++]
    } // [!code ++]
  } // [!code ++]
} // [!code ++]
```

相手が見つかったら、今回の子の `old` に前回のFiberを入れ、前回の子には `used` の印を付けます。見つからなければ、どちらも最初の値のままです。

相手が決まったので、`createFiber` で子のFiberを作ります。

```ts
// src/render.ts

// 今回の子から Fiber を作る。前回の Fiber があれば、DOM と状態を引き継ぐ // [!code ++]
function createFiber({ el, old }: NewChild, parent: Fiber): Fiber { // [!code ++]
  return { // [!code ++]
    type: el.type, // [!code ++]
    key: el.key, // [!code ++]
    props: el.props, // [!code ++]
    dom: old ? old.dom : null, // [!code ++]
    parent, // [!code ++]
    child: null, // [!code ++]
    sibling: null, // [!code ++]
    alternate: old, // [!code ++]
    hooks: old ? old.hooks : [], // [!code ++]
  }; // [!code ++]
} // [!code ++]
```

`dom` と `hooks` の引き継ぎ方は、今までと同じです。`same` を調べていたところが、`old` があるかどうかに変わっただけです。

最後に `linkChildren` です。`childrenOf` とは逆に、配列のFiberを `child` と `sibling` でつなぎます。

```ts
// src/render.ts

// 子の Fiber を、child と sibling でつなぐ // [!code ++]
function linkChildren(parent: Fiber, children: Fiber[]): void { // [!code ++]
  parent.child = children[0] ?? null; // [!code ++]
  children.forEach((f, i) => { f.sibling = children[i + 1] ?? null; }); // [!code ++]
} // [!code ++]
```

4つの関数がそろったので、`reconcileChildren` を書き換えましょう。長かった `for` が、関数を順に呼ぶだけになります。

```ts
// src/render.ts
// 今回の子と前回の子を比べて、子のFiberを作る。いなくなった子は deleted に入れる
function reconcileChildren(fiber: Fiber): void { // [!code --]
  let prev: Fiber | null = null; // [!code --]
  let old: Fiber | null = fiber.alternate ? fiber.alternate.child : null; // 前回の最初の子 // [!code --]
  for (const childEl of childElements(fiber)) { // [!code --]
    const same = old !== null && old.type === childEl.type; // [!code --]
    const newFiber: Fiber = { // [!code --]
      type: childEl.type, // [!code --]
      props: childEl.props, // [!code --]
      dom: same ? old!.dom : null, // [!code --]
      parent: fiber, // [!code --]
      child: null, // [!code --]
      sibling: null, // [!code --]
      alternate: same ? old : null, // [!code --]
      hooks: same ? old!.hooks : [], // [!code --]
    }; // [!code --]
    if (old) { // [!code --]
      old.alternate = null; // ここでも前々回の木を切り離す // [!code --]
      if (!same) deleted.push(domChild(old)); // 1. 種類が違った // [!code --]
      old = old.sibling;    // 前回の子も1つ進める // [!code --]
    } // [!code --]
    if (prev === null) { // [!code --]
      fiber.child = newFiber;   // 最初の子 // [!code --]
    } else { // [!code --]
      prev.sibling = newFiber;  // 2番目からは、1つ前の子の兄弟 // [!code --]
    } // [!code --]
    prev = newFiber; // [!code --]
  } // [!code --]
  for (; old; old = old.sibling) deleted.push(domChild(old)); // 2. 余った // [!code --]
} // [!code --]
function reconcileChildren(parent: Fiber): void { // [!code ++]
  const news: NewChild[] = childElements(parent).map((el) => ({ el, old: null })); // [!code ++]
  const olds: OldChild[] = childrenOf(parent.alternate).map((fiber) => ({ fiber, used: false })); // [!code ++]
  matchChildren(news, olds); // [!code ++]
  linkChildren(parent, news.map((n) => createFiber(n, parent))); // [!code ++]
  for (const o of olds) if (!o.used) deleted.push(domChild(o.fiber)); // [!code ++]
  for (const o of olds) o.fiber.alternate = null;  // 前々回の木を切り離す // [!code ++]
} // [!code ++]
```

最初の2行で、`news` と `olds` を作ります。相手はまだ決まっていないので、`old` は全部 `null`、`used` は全部 `false` です。`matchChildren` がそこを埋め、`createFiber` と `linkChildren` が子のFiberを作ってつなぎます。

消すものは、前は「種類が違った」と「余った」の2か所で集めていました。今は、`used` が `false` のものを集める1か所だけです。

::: info 補足：`used` は、Fiberに持たせてもよいのでは？
`OldChild` という型を作らなくても、前回のFiberに直接書いておけば済みそうに見えます。

```ts
// イメージ
old.used = true; // OldChild ではなく、前回のFiberに書く
```

ですが、それだと困ることがあります。前回のFiberは、**今の画面の記録**でもあるからです。計算が途中で捨てられると、書き込んだ `used: true` が残ってしまい、次の計算で「もう引き継がれた」と間違えます。`OldChild` なら、`reconcileChildren` のたびに作り直すので残りません。
:::

### 相手を、`key` で選ぶ

リファクタリングが終わりました。相手の選び方はまだ変えていないので、画面の動きは前と同じです。

ここまで来れば、`key` を使うために直すのは `matchChildren` だけです。前回の子を `key` から引ける `Map` にしておき、今回の子の `key` で探します。

```ts
// src/render.ts
// 同じ順番で、type も同じものどうしを、結び付ける // [!code --]
// 目印（key。なければ何番目か）と type が同じものどうしを、結び付ける // [!code ++]
function matchChildren(news: NewChild[], olds: OldChild[]): void {
  const oldsByKey = new Map(olds.map((o, i) => [o.fiber.key ?? i, o] as const)); // [!code ++]
  for (const [i, n] of news.entries()) {
    const o = olds[i]; // [!code --]
    if (o && o.fiber.type === n.el.type) { // [!code --]
    const o = oldsByKey.get(n.el.key ?? i); // [!code ++]
    if (o && !o.used && o.fiber.type === n.el.type) { // [!code ++]
```

1. **`o.fiber.key ?? i`**：`key` がない子は、これまでどおり「何番目か」を目印にします。
2. **`!o.used`**：同じ `key` が2つあると、2つの子が同じ相手を見つけてしまいます。もう引き継がれた相手は選ばないことで、1つのDOMを2つのFiberで取り合わないようにしています。

### 動かしてみる

それでは、もう一度「いいね」を2・1・0にして、「先頭を消す」を押してみましょう。

![先頭を消すと、項目1が1、項目2が0になる](./img/run-11-key.png){.run style="width:654px"}

直りました！　「先頭に足す」も、正しく動きます。

では「逆順」はどうでしょうか。

![逆順を押しても、項目0、項目1、項目2の並びのまま](./img/run-11-still.png){.run style="width:654px"}

並びは、押す前と同じままです。

## 11-3：場所が変わったものを動かす

今の「逆順」では、3つの `Item` は全員、相手が見つかります。文字も同じなので、書き換えるものもありません。Fiberの木は新しい順番になったのに、**DOMの順番を直す人がいない**のです。

動かすには、`insertBefore` がそのまま使えます。もう画面にあるDOMを渡すと、元の場所から外れて、新しい場所へ移ります。

ただし、**動かすDOMはなるべく減らします**。前回と前後の関係が変わっていないものは、触らずに置いておきます。

::: info 補足：全部を並べ直せばよいのでは？
正しい画面にはなります。ただ、DOMは動かすとフォーカスが外れます。毎回全部を並べ直すと、1文字打つたびにフォーカスが外れる、ステップ4の画面に逆戻りです。
:::

`A B C` が `C A B` に変わったときを考えます。今回の順に、前回の番号を並べてみます。

| 今回の順 | 前回の番号 | ここまでの最大 | |
| --- | --- | --- | --- |
| C | 2 | | そのまま |
| A | 0 | 2 | 0 < 2 → 動かす |
| B | 1 | 2 | 1 < 2 → 動かす |

**それまでの最大より小さければ、動かします**。小さいということは、「前回は自分より後ろにいた子に、追い越された」ということだからです。残った子どうしは、番号が小さい順に並んでいるので、触らなくても順番は正しくなります。

これをコードにします。まず、Fiberに、何番目かを表す `index` と、動かすかどうかの `moved` を足します。

```ts
// src/render.ts
export type Fiber = {
  type: string | Component; // タグの名前か、関数
  key: string | null;
  index: number; // 兄弟の中で何番目か // [!code ++]
  // ……
  hooks: Hook[]; // コンポーネントの状態。useState を呼んだ順に並ぶ
  moved: boolean; // 前回もいたが、DOMを動かす必要があるか // [!code ++]
}
// ……
function startRender(el: MiniElement, container: Element): void {
  // ……
    key: null,
    index: 0, // [!code ++]
    // ……
    hooks: [],
    moved: false, // [!code ++]
  };
```

次に、動かすかどうかを決めます。引き継ぐ相手が分かっていれば決められるので、`NewChild` にも `moved` を足して、相手と一緒に持たせます。

```ts
// src/render.ts
function reconcileChildren(parent: Fiber): void {
  const news: NewChild[] = childElements(parent).map((el) => ({ el, old: null })); // [!code --]
  const news: NewChild[] = childElements(parent).map((el) => ({ el, old: null, moved: false })); // [!code ++]
// ……
type NewChild = {
  // ……
  old: Fiber | null;   // 引き継ぐ前回の Fiber（null なら新しい子）
  moved: boolean;      // 引き継ぐ DOM を動かすか // [!code ++]
};
```

最初は全部 `false` にしておき、動かすものだけを `true` にします。それを行うのが `markMoved` です。上の表で考えたことを、そのまま書きます。

```ts
// src/render.ts

// 自分より前に、「前回は自分より後ろにいた子」がいれば、動かす // [!code ++]
function markMoved(parent: Fiber, news: NewChild[]): void { // [!code ++]
  let maxIndex = -1; // ここまでに見た子の、前回の番号の最大 // [!code ++]
  for (const n of news) { // [!code ++]
    if (!n.old) continue; // [!code ++]
    if (n.old.index < maxIndex) n.moved = true; // [!code ++]
    else maxIndex = n.old.index; // [!code ++]
  } // [!code ++]
} // [!code ++]
```

`n.old.index` が「前回の番号」、`maxIndex` が「ここまでの最大」です。相手のいない新しい子は、動かすのではなく追加するので、飛ばします。

これだけだと、1つ足りないものがあります。`key` が付いているのは `Item` ですが、`Item` は関数コンポーネントなので、DOMを持っていません。動かしたいのは、`Item` が返した `<li>` のほうです。

そこで、親が「動かす」と決まった関数コンポーネントなら、その印を子に引き継ぎます。

```ts
// src/render.ts
function markMoved(parent: Fiber, news: NewChild[]): void {
  // 動かすと決まった関数コンポーネントの子なら、代わりに動く（関数コンポーネントはDOMを持たない） // [!code ++]
  if (typeof parent.type === "function" && parent.moved) { // [!code ++]
    for (const n of news) if (n.old) n.moved = true; // [!code ++]
    return; // [!code ++]
  } // [!code ++]

  let maxIndex = -1; // ここまでに見た子の、前回の番号の最大
```

できた `markMoved` を、`reconcileChildren` から呼びます。相手が決まってからでないと番号を比べられないので、`matchChildren` のあとです。

```ts
// src/render.ts
function reconcileChildren(parent: Fiber): void {
  // ……
  matchChildren(news, olds);
  markMoved(parent, news); // [!code ++]
  linkChildren(parent, news.map((n) => createFiber(n, parent))); // [!code --]
  linkChildren(parent, news.map((n, i) => createFiber(n, i, parent))); // [!code ++]
```

`createFiber` には、何番目かの `i` も渡すようにしました。受け取った `index` と、決まった `moved` を、Fiberに書き込みます。この `index` が、次に描画するときの「前回の番号」になります。

```ts
// src/render.ts
function createFiber({ el, old }: NewChild, parent: Fiber): Fiber { // [!code --]
function createFiber({ el, old, moved }: NewChild, index: number, parent: Fiber): Fiber { // [!code ++]
  // ……
    sibling: null,
    index, // [!code ++]
    moved, // [!code ++]
    alternate: old,
```

あとは反映するだけです。まず、`moved` のFiberも、反映するときに見つかるように `changed` へ入れます。

```ts
// src/render.ts
function prepareDom(fiber: Fiber): void {
  // ……
    if (propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber); // [!code --]
    if (fiber.moved || propsChanged(fiber.alternate.props, fiber.props)) changed.push(fiber); // [!code ++]
```

`commitRoot` では、「`props` を書き換える」と「DOMの場所を移動する」を別々に調べます。`moved` は、「`props` の代わりに場所を直す」印ではなく、「`props` に**加えて**、場所も直す」印だからです。並べ替えと同時に文字も変わったなら、両方を行います。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
    if (fiber.alternate) {
      updateDom(fiber.dom!, fiber.alternate.props, fiber.props); // 書き換え
    } else { // [!code --]
    } // [!code ++]
    if (isNew(fiber) || fiber.moved) { // [!code ++]
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加 // [!code --]
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加か移動 // [!code ++]
    }
```

### 動かしてみる

それでは、「逆順」を押します。

![逆順を押すと、項目1、項目2、項目0の順に並ぶ](./img/run-11-wrong.png){.run style="width:654px"}

動きましたが、順番が違います。項目2、項目1、項目0になってほしいのに、項目1が先頭です。

項目1を入れるとき、後ろの項目0を目印にしました。ところが項目0も、**このあと動く予定**です。動く前の、古い場所を目印にしていたわけです。

目印にしてよいのは、「画面にあって、しかも動かない」DOMだけです。それを調べる関数 `isPlaced` を作ります。

```ts
// src/render.ts

// もう画面にあって、場所も変わらないか（DOM を持つ Fiber にだけ聞く） // [!code ++]
function isPlaced(fiber: Fiber): boolean { // [!code ++]
  return !isNew(fiber) && !fiber.moved; // [!code ++]
} // [!code ++]
```

目印を探す `nextDomOnPage` では、`isNew` の代わりに `isPlaced` で選びます。画面にあるだけでは足りなくなったので、名前も `nextPlacedDomOnPage` に変えます。

```ts
// src/render.ts
// 同じDOMの中で後ろに並ぶもののうち、もう画面にある最初のDOM（なければ null） // [!code --]
function nextDomOnPage(fiber: Fiber): Node | null { // [!code --]
// 同じDOMの中で後ろに並ぶもののうち、場所が決まっている最初のDOM（なければ null） // [!code ++]
function nextPlacedDomOnPage(fiber: Fiber): Node | null { // [!code ++]
  // ……
      if (!isNew(d)) return d.dom; // [!code --]
      if (isPlaced(d)) return d.dom; // [!code ++]
```

`commitRoot` では、新しい名前で呼びます。「追加か移動が要る」という条件は、ちょうど `isPlaced` の逆なので、こちらも書き換えておきます。

```ts
// src/render.ts
function commitRoot(root: Fiber): void {
  // ……
    if (isNew(fiber) || fiber.moved) { // [!code --]
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextDomOnPage(fiber)); // 追加か移動 // [!code --]
    if (!isPlaced(fiber)) { // [!code ++]
      insertBefore(domParent(fiber).dom!, fiber.dom!, nextPlacedDomOnPage(fiber)); // 追加か移動 // [!code ++]
    }
```

もう一度、「逆順」を押してみます。続けて、「末尾を先頭へ」も押します。

![逆順で項目2、1、0の順になり、続けて末尾を先頭へ動かすと項目0、2、1の順になる。いいねの数も一緒に動く](./img/run-11-moved.png){.run style="width:700px"}

「逆順」も「末尾を先頭へ」も、いいねごと正しい場所に移るようになりました！

## `key` の付け方

`key` は、付ければよいというものではありません。中身を知った今なら、理由が分かります。

| `key` | 起きること | 理由 |
| --- | --- | --- |
| 配列の番号 | 付けないのと同じ | 先頭を消すと、番号が1つずつ詰まる |
| `Math.random()` | 状態が毎回消える | 相手が1つも見つからない |
| 同じ値が2つ | 状態が別の行に付いたり、消えたりする | `Map` には、最後の1つしか残らない |

付けるのは、「何番目か」ではなく「**何であるか**」です。ふつうは、データが持っているIDを使います。

::: info 補足：一覧でないところに `key` を付けると？
`key` は一覧のためのものに見えますが、どのコンポーネントにも付けられます。使いみちは、わざと状態を捨てることです。`<Memo key={who} name={who} />` のように書くと、`who` が変わったとき、同じ場所にいても別のコンポーネントとみなされます。中の入力欄は空から始まります。ステップ14で、ページを切り替えるときに使います。
:::

::: info 補足：`key` を付けると、速くなる？
追加や削除は軽くなります。たとえば、先頭を消しても、全部の行を書き換えなくて済みます。

ただし、大きく並べ替えると遅くなることもあります。`key` がなければ文字を書き換えるだけのところを、DOMを動かすことになるからです。

`key` は、速くするためというより、**今回のどの行が、前回のどの行なのか**を、利用者がライブラリに伝えるためのものです。ライブラリは、伝えられた `key` をそのまま信じます。だから、同じ `key` が2つあったり、毎回変わったりすれば、状態は別の行に付いたり、消えたりします。`key` を付けただけで、正しい画面になるわけではありません。
:::

## まだ残っていること

コンポーネント、状態、一覧がそろいました。Reactらしい画面を、自分のライブラリで書けます。第3部はここまでです。

第4部は発展編です。ReactやReact Routerにある機能を、mini-reactにも1つずつ追加して、仕組みを見ていきます。

本物のReactでいうと、`matchChildren` は `mapRemainingChildren`、`markMoved` は `placeChild` にあたります。動かすかどうかの決め方も、本物と同じです。

その前に、ここまで作ったものを、本物と見比べておきましょう。

次へ：[おさらい：本物のReactとの対応](./map)
