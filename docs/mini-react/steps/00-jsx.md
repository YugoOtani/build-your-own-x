# JSXとminix

作り始める前に、JSXの話をしておきます。Reactのコードでいちばん目立つ構文ですが、実は**Reactの本体ではありません**。

## JSXは、JavaScriptではない

Webページの中身は、HTMLのタグの入れ子でできています。この入れ子を、JavaScriptの関数だけで書くと、読みにくくなります。

```ts
createElement("div", null,
  createElement("h1", null, "買い物"),
  createElement("p", null, "あと", 3, "件"));
```

そこで、HTMLのような見た目で書けるようにした構文がJSXです。

```tsx
<div>
  <h1>買い物</h1>
  <p>あと{3}件</p>
</div>
```

ただしJSXは、JavaScriptの標準には入っていません。[仕様](https://facebook.github.io/jsx/)にも、ブラウザが実装するものではなく、変換して使うものだと書かれています。ブラウザにそのまま渡しても動きません。

そのため、動かす前に、下の形を上の形に**機械的に書き換えます**。ふだんは、BabelやTypeScriptがこの仕事をしています。

::: info 補足：JSXは、Reactのための構文ではないの？
広まったきっかけはReactですが、React専用ではありません。

1. **Reactの前からあった**：Facebookは、Reactの公開より前に、別の形のJSXを使っていました。作っていたのは、Reactの要素ではなくDOMです。
2. **仕様はReactから独立している**：2014年に、Reactとは別の[仕様](https://facebook.github.io/jsx/)としてまとめられました。決めているのは書き方だけで、`<h1>` が何を意味するかは決めていません（[当時の発表](https://legacy.reactjs.org/blog/2014/09/03/introducing-the-jsx-specification.html)）。
3. **ほかのライブラリも使っている**：PreactやSolidも、JSXで画面を書きます。変換した後の形は、ライブラリごとに違います。

意味が決まっていないので、何に変換するかは自由です。だから、自作のライブラリでもJSXが使えます。
:::

::: info 補足：今のReactは `createElement` ではない？
上のコードは `createElement` を呼んでいますが、今のReactのプロジェクトで変換結果を見ると、`jsx` という別の関数になっているはずです。React 17から選べるようになり、今はそちらが主流です。名前と引数の渡し方は違いますが、「タグを関数の呼び出しに書き換える」のは同じです。ここでは、手でも書きやすい `createElement` を使います。
:::

## JSXから `createElement` 呼び出しへの変換

JSXから `createElement` 呼び出しへの変換を行うライブラリも、自作のものを使います。名前は「minix」です。

Reactとの違いは、JSXを `jsx{ }` で囲むことです。

```tsx
const title = jsx{ <h1>買い物</h1> };
```

どこからがJSXなのかを `jsx{ }` で教えることで、minixがとても小さく済みます。それ以外のJavaScriptの部分は、ほとんどそのまま写すだけでよいからです。

本編では、minixは**用意された道具**として使います。次の2つだけ覚えておいてください。

1. `jsx{ }` を使うファイルは、`ui/` フォルダに `.mx` という拡張子で置く。
2. `npm run dev` で起動しておけば、保存するたびに、`.mx` ファイルの隣に `.mx.ts` という拡張子のファイルが生成される。中身は、JSXが `createElement` の呼び出しに置き換わったもの。

```txt
ui/
├── App.mx       自分で書く
└── App.mx.ts    minixが生成する。触りません
```

minixの作り方は、[付録](./minix)にまとめました。

次へ：[書いたコードが、画面になるまで](./00-flow)
