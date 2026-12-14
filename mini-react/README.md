# Mini-React
Javascript標準の機能だけを使い、Reactの内部実装を体験する. 

## 作るもの
- Minix: 本格的なJSXの構文解析をしたくないので、サブセット言語として用いる言語
    * JSX部分を jsx {} と書く
    * jsxが予約語になるのでJavascript部分にjsxという識別子は使えない
- `minix/`: MinixからJavascriptを生成するParser, CodeGenerator
- `web/`: 出力したJavascriptが生成したオブジェクトを解釈するランタイム