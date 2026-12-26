# はじめに

## 目的

Reactを使っていると、画面は思いどおりに動くのに、その中で何が起きているのかは見えません。

1. `setState` を呼んだあとの再レンダリングはどのような仕組みで行われるのか？
2. 再レンダリングされるものとされないものの違いは？
3. SSR, CSR, SPAとの関係は？

このハンズオンの目的は、同じ仕組みを自分の手で作って、こうした疑問に「コードのここが、こうなっているから」と答えられるようになることです。

## 作るもの：小さなUIライブラリ「mini-react」

Reactと同じ使い方ができるUIライブラリを、一から作ります。名前は「mini-react」です。

完成すると、こう書けるようになります。

```tsx
import * as MiniReact from "../src/mini-react";
import { useState } from "../src/mini-react";

export function Counter() {
  const [count, setCount] = useState(0);
  return jsx{ <button onClick={() => setCount(count + 1)}>{count}</button> };
}
```

`import` 先が `react` ではなく、自分で作った `mini-react` になっています。JSXを `jsx{ }` で囲んでいること以外は、Reactと同じです。

### 書けるようになるもの

- HTMLのタグと属性：`<button className="a" onClick={() => alert("hi")}>押す</button>`
- 関数コンポーネント：`<Counter />`
- `useState`：`const [count, setCount] = useState(0)`
- `useEffect`：`useEffect(() => { … }, [count])`
- `Link`：`<Link to="/about">`

::: info 補足：Reactと同じには書けないもの
1. `<>…</>`（フラグメント）と `{...props}` は、minixが対応していません。
2. `{条件 && …}` は、条件が偽のときに `false` という文字が出ます。`{条件 ? … : ""}` と書きます。
3. `useMemo`、`memo`、Contextなどはありません。
:::

### 作り方の方針

1. **ほかのライブラリは使わない**：使うのは、ブラウザに最初から付いている機能だけです。
2. **本物のReactと同じ構造にする**：機能は絞りますが、中の仕組みと名前は、できるだけ本物に合わせます。
3. **速くするための工夫は省く**：仕組みを知るのが目的なので、`useMemo` や `memo` などは作りません。

次へ：[JSXとminix](./00-jsx)
