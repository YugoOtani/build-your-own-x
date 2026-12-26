# 書いたコードが、画面になるまで

Reactを使って書いたコードは、次の図のような流れでブラウザに表示されます。mini-reactも、同じ流れで作ります。

<Overview />

青い3つが、これから作る関数です。

1. **`createElement`**：タグの名前や中身を受け取り、オブジェクトにまとめて返す。
2. **`render`**：そのオブジェクトを受け取り、ブラウザの画面に出す。
3. **`renderToString`**：同じオブジェクトを受け取り、HTMLの文字列にして返す。画面のないサーバーで使う。

どれも、Reactに同じ役目のものがあります。

| 図の中 | Reactでは |
| --- | --- |
| minix | BabelやTypeScript |
| `createElement` | `react` というライブラリ |
| `render` | `react-dom/client` というライブラリ |
| `renderToString` | `react-dom/server` というライブラリ |

順に見ていきましょう。

## 1. minixが、JSXを `createElement` の呼び出しに書き換える

これは、動かす前に自分のPCで行います。文字を書き換えるだけで、まだ何も実行されません。

ブラウザに届くのは、書き換えた後の `App.mx.ts` です。

## 2. 実行すると、オブジェクトが返る

`createElement` の実装は、Reactでは `react` というライブラリに入っています。

`createElement` が返すのは、**ただのオブジェクト**です。

```ts
// イメージ
createElement("h1", null, "Hello");
// → { type: "h1", props: { children: ["Hello"] } }
```

タグの中にタグがあれば、オブジェクトも入れ子になります。画面全体が、1つの大きなオブジェクトになるわけです。

ただのオブジェクトなので、作っただけでは画面に出ません。

## 3. `render` が、オブジェクトからDOMを操作する

**DOM**は、画面の中身を表すもので、ブラウザが持っています。ブラウザは、DOMのとおりに画面を描きます。

| | `createElement` のオブジェクト | DOM |
| --- | --- | --- |
| 作るのは | `createElement` | `render` |
| 変えると | 何も起きない | 画面が変わる |

`render` は、**渡されたオブジェクトのとおりに、DOMを作る・直す**関数です。

```ts
// イメージ
render(オブジェクト, 画面の置き場所);
// → h1 のDOMを作る → "Hello" を入れる → 画面の置き場所につなぐ
```

Reactでは、この仕事を `react-dom` というライブラリが行っています。

## 4. 例：ボタンを押したとき

**ボタンを押して、表示が `0` から `1` に変わるまで**を追ってみます。画面のコードは、これです。

```tsx
function Counter() {
  const [count, setCount] = useState(0);
  return jsx{ <button onClick={() => setCount(count + 1)}>{count}</button> };
}
```

流れを図にすると、こうなります。

![ボタンを押すと、count が 0 から 1 に変わり、新しいオブジェクトができ、render がDOMに反映するまでの1周](./img/update-loop.svg)

1. ボタンを押すと、`onClick` の関数が呼ばれます。
2. `count` が `0` から `1` に変わります。画面は、まだ `0` のままです。
3. 新しい `count` で、`<button>` のオブジェクトを作り直します。画面は、まだ `0` のままです。
4. `render` が、新しいオブジェクトのとおりにDOMを直します。ここで初めて、画面が `1` になります。

DOMを直接書き換えるコードは、どこにも書いていません。**新しいオブジェクトを作って、もう一度 `render` に渡す**だけです。`useState` を使った場合、2〜4の処理は、`setState`（この例では `setCount`）がまとめて行います。

## 5. どこで動くかは、CSRとSSRで違う

ここまでは、全部ブラウザで動く場合の話でした。これを**CSR**（クライアントサイドレンダリング）といいます。一方、最初のHTMLをサーバーで作るのが、**SSR**（サーバーサイドレンダリング）です。

![CSRでは、ブラウザが空のHTMLとJSを受け取り、createElement と render で画面を作る。SSRでは、サーバーが createElement と renderToString で中身入りのHTMLを作って送り、ブラウザはすぐに表示したあと、createElement と hydrate で押せるようにする](./img/csr-ssr.svg)

::: info 補足：図の「JS」には、何が入っているの？
画面を作るのに要るJavaScriptが、全部入っています。

| 中身 | Reactでは | このハンズオンでは |
| --- | --- | --- |
| 自分が書いた画面（変換後） | `App.jsx` など | `App.mx.ts` など |
| ライブラリ | `react`、`react-dom` | `mini-react.ts`、`render.ts` |
| 最初に `render` か `hydrate` を呼ぶファイル | `main.jsx` など | `main.ts` |

ほかに `npm install` で入れて使っているものがあれば、それも入ります。

SSRでも、自分が書いた画面のコードはブラウザに届きます。押されたあとに画面を作り直すのは、ブラウザだからです。`renderToString` はサーバーだけで使うので、入りません。
:::

違うのは、**最初の画面をどちらが作るか**です。SSRは、JSが動く前から中身が見えます。ただ、HTMLには関数が入らないので、まだ押せません。

そこで、ブラウザでも同じオブジェクトを作り、もう出ているDOMにイベントを付けます。これが `hydrate`（ハイドレーション）です。このため、`createElement` はサーバーとブラウザの両方で動きます。

操作されたあとは、どちらも4と同じです。

このハンズオンでは、第3部までをCSRで進めます。`renderToString` はステップ2で先に作っておき、第4部で `hydrate` を作ると、SSRがつながります。

## 作る順番

| | 作るもの |
| --- | --- |
| **第1部** ステップ1〜3 | `createElement`、`renderToString`、`render` |
| **第2部** ステップ4〜8 | `render` の中身 |
| **第3部** ステップ9〜11 | 関数コンポーネント、`useState`、`key` |
| **第4部** ステップ12〜14 | `hydrate`、`useEffect`、ルーター |
| **応用** ステップ15 | Fiberデバッガ |

第2部は、ずっと `render` の中の話です。「オブジェクトを渡すと、DOMがそのとおりになる」という役目は変えずに、中身を作り直していきます。

次へ：[準備](./00-setup)
