# ステップ6：作業ループ

<Overview :step="6" />

## 書けるようになること

ステップ5で、`render` の中身は、Fiberを1つずつ処理する形になりました。どこまで進んだかは、`nextUnitOfWork` だけを見れば分かります。

ただ、せっかく止められるのに、まだ最後まで一気に回しています。2万件の一覧では、押すたびに画面が固まったままです。

このステップでは、**5ミリ秒ごとに手を止めて**、ブラウザに順番を譲ります。新しい書き方は増えません。

| 節 | 作るところ | できるようになること |
| --- | --- | --- |
| 6-1 | `tick` | 固まった時間が見える |
| 6-2 | `workLoop` の締め切り | 5ミリ秒で手を止める。一覧は途中で終わる |
| 6-3 | `scheduleWork` | 続きから再開して、固まりにくくなる |
| 6-4 | コードは変えない | 新しく出た問題が分かる |

## 6-1：固まった時間を見えるようにする

まず、どれくらい固まっているのかを、数字で見られるようにしておきましょう。画面が描き直される間隔を測って、いちばん長かったものを表示します。

`#root` の外に、表示の場所を作ります。

```html
<!-- index.html -->
    <p id="clock"></p> <!-- [!code ++] -->
    <div id="root"></div>
```

測るのは、`tick` という関数です。画面が描き直されるたびに、呼んでもらいます。

```ts
// src/main.ts
const root = document.getElementById("root")!;

// 画面が描き直されるたびに、フレーム数と「描き直しの間隔の最大値」を表示する // [!code ++]
const clock = document.getElementById("clock")!; // [!code ++]
let frames = 0; // [!code ++]
let last = performance.now(); // [!code ++]
let longest = 0; // [!code ++]

function tick(now: number) { // [!code ++]
  frames++; // [!code ++]
  longest = Math.max(longest, now - last); // [!code ++]
  last = now; // [!code ++]
  clock.textContent = `フレーム: ${frames}　最長の間隔: ${longest.toFixed(0)} ms`; // [!code ++]
  requestAnimationFrame(tick);  // 次の描き直しの前に、また呼んでもらう // [!code ++]
} // [!code ++]
requestAnimationFrame(tick); // [!code ++]
// ……
function update() {
  longest = 0; // [!code ++]
  const start = performance.now();
```

`requestAnimationFrame` に渡した関数は、画面を描き直す直前に呼ばれます。固まっている間は呼ばれないので、間隔が開いた分だけ、固まっていたことになります。`update` で `longest` を0に戻しているのは、押すたびに測り直すためです。

### 動かしてみる

それでは、`+1` を押してみましょう。数え続けていたフレーム数が一瞬止まり、「最長の間隔」が大きくなります。

![最長の間隔が 283 ms、Consoleの render は 45.9 ms](./img/run-06-clock.png){.run style="width:334px"}

8回押して測ると、280〜480 msでした（2万件、ヘッドレスのChrome。以下も同じ環境）。Consoleの `render: ○○ ms` は40〜70 msほどなので、残りは、そのあとにブラウザが行うレイアウト計算と描画の時間です。

## 6-2：5ミリ秒で手を止める

測れるようになったので、固まらないように直していきます。`workLoop` に、締め切りを付けましょう。1つ処理するたびに時計を見て、5ミリ秒を過ぎていたら抜けます。

```ts
// src/render.ts
// 1回に続けて作業する時間（ミリ秒） // [!code ++]
const SLICE_MS = 5; // [!code ++]

// 残りがなくなるまで、Fiberを1つずつ処理する // [!code --]
// 締め切りまで、Fiberを1つずつ処理する // [!code ++]
function workLoop(): void {
  while (nextUnitOfWork) { // [!code --]
  const deadline = performance.now() + SLICE_MS; // [!code ++]
  while (nextUnitOfWork && performance.now() < deadline) { // [!code ++]
    nextUnitOfWork = performUnitOfWork(nextUnitOfWork);
  }
  if (nextUnitOfWork) { // [!code ++]
    console.log(`中断: 次は ${label(nextUnitOfWork)}`); // [!code ++]
  } else { // [!code ++]
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`); // [!code ++]
  } // [!code ++]
}
```

「完了」までの時間も出せるように、始めた時刻も覚えておきます。

```ts
// src/render.ts
let nextUnitOfWork: Fiber | null = null; // 次に処理するFiber。進み具合は、これ1つ

let startedAt = 0; // [!code ++]
// ……
export function startRender(el: MiniElement, container: Element): void {
  startedAt = performance.now(); // [!code ++]
  container.replaceChildren();
```

### 動かしてみる

それでは、動かしてみましょう。

![一覧が項目1083で終わっていて、Consoleに「中断: 次は 項目 1084」と出ている](./img/run-06-cut.png){.run style="width:334px"}

カウンターは出ますが、一覧が途中で終わっています（どこで終わるかは、PCの速さによって変わります）。手を止めたまま、だれも続きを始めていないからです。続きの場所は、`nextUnitOfWork` に残っています。

## 6-3：続きを予約する

止まったところから、続きを始められるようにします。続きを予約する関数 `scheduleWork` を作って、あとで `workLoop` をもう一度呼ぶように、ブラウザに頼みましょう。

使うのは、ブラウザに最初から付いている `queueMicrotask` という関数です。渡した関数を、**今動いているJavaScriptが終わった直後に**呼んでもらえます。`Promise` の `then` に渡した関数が、少しあとで呼ばれるのと同じ仕組みです。試してみましょう。

```ts
// src/render.ts
function workLoop(): void {
  // ……
  if (nextUnitOfWork) {
    console.log(`中断: 次は ${label(nextUnitOfWork)}`); // [!code --]
    scheduleWork(); // [!code ++]
  } else {
    console.log(`完了: ${(performance.now() - startedAt).toFixed(1)} ms`);
  }
}

// workLoop の続きを予約する // [!code ++]
function scheduleWork(): void { // [!code ++]
  queueMicrotask(workLoop); // [!code ++]
} // [!code ++]
```

一覧は最後まで出ました。では、`+1` を押してみます。

![最長の間隔が 283 ms のまま](./img/run-06-micro.png){.run style="width:334px"}

短くなっていれば成功ですが、「最長の間隔」は変わっていません。

### ブラウザに、順番は回っているか

ブラウザは、だいたいこの繰り返しで動いています。

![タスクを1つ実行し、マイクロタスクを空になるまで実行し、描き直して、また次のタスクへ戻る](./img/event-loop.svg)

`queueMicrotask` で頼んだものは、2に入ります。2は**空になるまで続く**ので、抜けるたびに次を足していると、いつまでも3に進めません。関数からは抜けたのに、順番は譲っていなかったわけです。

続きは、1の**別のタスク**として並べる必要があります。それには、`MessageChannel` が使えます。

`MessageChannel` は、`port1` と `port2` という2つの口がつながった、通信用の部品です。これも、ブラウザに最初から付いています。`port2` の `postMessage` で送ると、`port1` の `onmessage` に入れておいた関数が呼ばれます。もともとは、別の `iframe` やWorkerとやり取りするためのものです。

ここで使いたいのは、通信ではありません。`onmessage` が、**新しいタスクとして**呼ばれるという性質です。だから、送る中身は空（`null`）で構いません。`scheduleWork` の中身を、これに入れ替えます。

```ts
// src/render.ts
const channel = new MessageChannel(); // [!code ++]
let scheduled = false; // 予約が、もう列に入っているか // [!code ++]

channel.port1.onmessage = () => { // [!code ++]
  scheduled = false; // [!code ++]
  workLoop(); // [!code ++]
} // [!code ++]

// workLoop の続きを予約する
function scheduleWork(): void {
  queueMicrotask(workLoop); // [!code --]
  if (scheduled) return; // [!code ++]
  scheduled = true; // [!code ++]
  channel.port2.postMessage(null); // [!code ++]
}
```

`scheduled` は、予約がもう列に入っているかどうかです。入っていれば、`scheduleWork` は何もしないので、予約が重なりません。

`onmessage` は `workLoop` を呼び、`workLoop` は、残りがあれば `scheduleWork` でまた送ります。1周の流れは、こうなります。

![タスク1で port1.onmessage が workLoop を呼び、port2.postMessage で送ると、メッセージはタスクの列に入る。ブラウザがクリックや描き直しを済ませたあと、タスク2で port1.onmessage が受け取る](./img/message-channel.svg)

1. **送る**：`port2.postMessage` を呼んでも、`onmessage` はその場では動きません。メッセージが、タスクの列に並ぶだけです。
2. **ブラウザに順番が回る**：タスク1の `onmessage` が終わると、ブラウザがクリックの処理や描き直しを行えます。順番が回るのは、`postMessage` を呼んだときではなく、**`onmessage` が終わったとき**です。
3. **受け取る**：ブラウザが列からメッセージを取り出し、`port1` の `onmessage` を呼びます。ここがタスク2です。`workLoop` が、`nextUnitOfWork` から続きを始めます。

タスクは1つずつ動くので、`workLoop` の途中に、クリックの処理が割り込むことはありません。

::: info 補足：先に `scheduled = false` にしてもいいの？
`onmessage` では、`workLoop` を呼ぶ**前に**、`scheduled` を `false` に戻しています。

```ts
// src/render.ts の、今の onmessage
channel.port1.onmessage = () => {
  scheduled = false; // ここ
  workLoop();
}
```

`scheduled` は、作業している間ずっと立てておくフラグのように見えます。それなら、戻すのは `workLoop` が終わってからのはずです。先に戻すと、作業の途中でもう1つの `workLoop` が動いてしまいそうです。

ですが、`scheduled` が表しているのは「作業中か」ではなく、「**予約が列に入っているか**」です。`onmessage` が呼ばれた時点で、その予約はもう列から出ています。だから、ここで `false` に戻すのが正しいのです。

| 起きること | 列 | `scheduled` |
| --- | --- | --- |
| `render` が予約する | 1件 | `true` |
| `onmessage` が始まる | 空 | `false` |
| `workLoop` が続きを予約する | 1件 | `true` |
| クリックで `render` が呼ばれる | 1件のまま | `true` |

予約はいつも1件までなので、`workLoop` が二重に動くこともありません。逆に、`workLoop` の**あとで** `false` にすると、続きの予約が「もう入っている」と断られて、描画が途中で止まります。
:::

::: info 補足：`setTimeout` ではだめなの？
あとで別のタスクとして呼んでもらうだけなら、`setTimeout(workLoop, 0)` のほうが見慣れています。実際、それでも動きます。

ただ、続けて呼ぶと、1回ごとに最低4ミリ秒待たされます。5ミリ秒働くたびに4ミリ秒待つのでは、もったいありません。本物のReactも、ブラウザでは `MessageChannel` を使っています。
:::

`render` を呼んだときの最初の1回も、予約から始めるようにします。

```ts
// src/render.ts
export function render(el: MiniElement, container: Element): void {
  startRender(el, container);
  workLoop(); // [!code --]
  scheduleWork(); // [!code ++]
}
```

### 動かしてみる

もう一度、`+1` を押してみましょう。

![最長の間隔が 100 ms に縮んでいる](./img/run-06-channel.png){.run style="width:334px"}

`+1` を押しても、フレーム数がほとんど止まらなくなりました！

| | 最長の間隔 | 完了 |
| --- | --- | --- |
| ステップ5 | 280〜480 ms | — |
| `queueMicrotask` | 280〜630 ms | 40〜90 ms |
| `MessageChannel` | 80〜130 ms | 270〜550 ms |

「完了」の時間は、むしろ延びています。作業の量は同じで、合間にブラウザの仕事が挟まるようになったからです。速くなったのではなく、**待っている間も動ける**ようになった、ということです。

「5ミリ秒で区切ったのに、間隔が5ミリ秒ではないの？」と思うかもしれません。区切れるのは自分のJSだけです。要素の位置を決めるレイアウト計算は、ブラウザが途中で止めずに行います。

## 6-4：描画の途中で操作してみる

固まりにくくなった代わりに、新しい問題も出てきます。コードは変えずに、描画の途中で何が見えるようになったのかを、確かめておきましょう。

違いが分かりにくければ、`main.ts` の `length` を一時的に `200000` にしてください。

まず、**作りかけが見えます**。`+1` を押すと一覧が消えて、上から伸びていきます。数字でも見てみましょう。`+1` を押してから、画面にある `<li>` を数えたものです（2万件のまま）。

| 押してから | 画面にある `<li>` |
| --- | --- |
| 32 ms | 841件 |
| 48 ms | 5054件 |
| 132 ms | 7701件 |
| 246 ms | 13068件 |
| 402 ms | 20000件 |

もう1つ、**途中で押すと、やり直しになります**。伸びている間にもう一度 `+1` を押すと、また最初から伸び始めます。`startRender` が、`nextUnitOfWork` を新しい `ROOT` で上書きするからです。

::: info 補足：捨てるなら、続きから再開できなくてもいいのでは？
途中まで伸びた一覧は、もう一度押すと捨てられました。`startRender` に、次の代入があるからです。

```ts
// src/render.ts の startRender の中
nextUnitOfWork = { type: "ROOT", /* …… */ }; // 途中まで進んでいても、ROOT に戻る
```

それなら、`nextUnitOfWork` で進み具合を覚えて、続きから再開できるようにした意味がないようにも見えます。

ですが、捨てるのは、途中で新しい更新が来たときだけです。

1. **新しい更新が来ないとき**：5ミリ秒ごとに譲っては、続きから再開します。再開できないと、譲るたびに最初へ戻って、いつまでも終わりません。
2. **新しい更新が来たとき**：古い画面を仕上げても無駄なので、捨てて新しいオブジェクトから始めます。

進み具合が `nextUnitOfWork` 1つに入っているので、続けるならそのまま使い、捨てるなら上書きするだけで済みます。
:::

## まだ残っていること

計算を区切って、その間もブラウザが動けるようになりました。

その代わり、作りかけの画面が見えるようになってしまいました。止めた瞬間の画面を、ブラウザが描いてしまうからです。次は、できあがるまで見せないようにします。

本物のReactでいうと、`scheduleWork` のあたりは `scheduler` というパッケージです。ただし本物は、クリックや入力による更新は区切らずに終わらせます。区切るのは、`startTransition` で「急がない」と印を付けた更新などです。

次へ：[ステップ7：render/commitの分離](./07-commit)
