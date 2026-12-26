# ハンズオンの完成コード

「mini-react を作る」の、各ステップを終えた時点のコードです。`step-08` なら、ステップ8を最後まで進めたものです。

動かすには、見たいステップのフォルダで次を実行します。`npm run dev` は中でminixをビルドするので、`ghc` が要ります。

```sh
cd step-08
npm install
npm run dev
```

ステップ1には、まだ画面がありません。`npm run dev` の代わりに、`sh gen.sh && npx tsx ui/playground.mx.ts` で動かします。

`minix/` は、`.mx` を変換する道具で、全ステップで共通です。

コードは原稿から自動で作っています。直すときは、原稿のほうを直してください。
