# Mini-React
Javascript標準の機能だけを使い、Reactの内部実装を体験する. 

## 作るもの
- Minix: 本格的なJSXの構文解析をしたくないので、サブセット言語として用いる言語
    * JSX部分を jsx {} と書く
    * jsxが予約語になるのでJavascript部分にjsxという識別子は使えない
- `minix/`: MinixからJavascriptを生成するParser, CodeGenerator
- `web/`: 出力したJavascriptが生成したオブジェクトを解釈するランタイム

## 実行手順
1.  `npm run dev`: `minix/`ディレクトリでパーサー+ジェネレータをバイナリで出力し、それを用いて`web/ui`ディレクトリにある`.mx`ファイルをもとに`.mx.ts`ファイルを同じ`web/ui`ディレクトリ（`.mx`の隣）に生成する
    * 観察ポイント: 生成された`.ts`ファイルは`.mx`ファイルを機械的にJavascriptに変換しただけのものであり、`createElement`などDOM要素を操作するJavascriptを呼んでいる。
