# mini-react を作る

React相当の小さなUIライブラリを、TypeScriptで1機能ずつ作っていくハンズオンです。少し書いては動かし、おかしなところを直しながら進めます。Reactを使ったことがあれば読めます。

<Overview />

青い3つの関数を、1つずつ作っていきます。

[はじめる](./steps/00-intro)

各ステップの完成したコードは、[GitHub](https://github.com/YugoOtani/build-your-own-x/tree/main/mini-react/handson) に置いてあります。

## 参考にしたもの

1. [Build your own React](https://pomb.us/build-your-own-react)：Fiberから `useState` までの、作る順番の元になった記事
2. [chibivue](https://ubugeeei.github.io/chibivue/)：Vueを小さく作る本。進め方の参考

## 注意点

1. 個人の学習用に作ったものです。コードとドキュメントはAIが生成したもので、誤りが含まれている可能性があります。正しさについては保証しませんので、自己責任でご利用ください。
2. 仕組みを知るための小さな実装です。実際のサービスでは使わないでください。
3. 本物のReactとは、省いたところや動きの違うところがあります。正確な仕様は、[Reactの公式ドキュメント](https://ja.react.dev/)で確かめてください。

## 著作権について

1. 「参考にしたもの」に挙げた記事と本の著作権は、それぞれの著者にあります。作る順番や進め方のほか、`performUnitOfWork` や `wipRoot` などコード中の一部の名前と処理の構成も、Build your own Reactと共通しています。
2. Reactの名称などの商標は、それぞれの権利者のものです。このハンズオンは非公式のもので、Reactの開発元や、参考にした記事と本の著者とは関係ありません。
3. 権利の面で問題のある箇所を見つけた方は、[GitHubのIssue](https://github.com/YugoOtani/build-your-own-x/issues)でお知らせください。確認して、修正や削除をします。
