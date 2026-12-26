import { defineConfig } from "vitepress";

const sidebar = [
  { text: "はじめに", items: [
    { text: "目的と作るもの", link: "/steps/00-intro" },
    { text: "JSXとminix", link: "/steps/00-jsx" },
    { text: "画面になるまで", link: "/steps/00-flow" },
    { text: "準備", link: "/steps/00-setup" },
  ] },
  {
    text: "第1部 画面に出す",
    items: [
      { text: "1. createElement", link: "/steps/01-create-element" },
      { text: "2. renderToString", link: "/steps/02-render-to-string" },
      { text: "3. render", link: "/steps/03-render" },
    ],
  },
  {
    text: "第2部 止まらずに更新する",
    items: [
      { text: "4. 素朴な再描画", link: "/steps/04-rerender" },
      { text: "5. Fiber化", link: "/steps/05-fiber" },
      { text: "6. 作業ループ", link: "/steps/06-work-loop" },
      { text: "7. render/commitの分離", link: "/steps/07-commit" },
      { text: "8. 差分更新", link: "/steps/08-diff" },
    ],
  },
  {
    text: "第3部 コンポーネントに分ける",
    items: [
      { text: "9. 関数コンポーネント", link: "/steps/09-function-component" },
      { text: "10. useState", link: "/steps/10-use-state" },
      { text: "11. key", link: "/steps/11-key" },
      { text: "おさらい：本物との対応", link: "/steps/map" },
    ],
  },
  {
    text: "第4部 発展編",
    items: [
      { text: "12. ハイドレーション", link: "/steps/12-hydration" },
      { text: "13. useEffect", link: "/steps/13-use-effect" },
      { text: "14. ルーター", link: "/steps/14-router" },
    ],
  },
  { text: "応用", items: [{ text: "15. Fiberデバッガ", link: "/steps/15-debugger" }] },
  { text: "付録", items: [{ text: "JSX変換器 minix", link: "/steps/minix" }] },
];

// 1行目が次のどれかなら、全部の行を「足した行」として緑にする
//   （新しく作る）・（全部書き換える）・「-- Parser.hs の続き」（付録のminix）
const isAllAdded = (source: string) =>
  /（新しく作る）|（全部書き換える）|^-- \S+ の続き$/.test(source.split("\n")[0].trim());

const wholeFileIsAdded = {
  name: "whole-file-is-added",
  line(this: any, node: any, line: number) {
    if (isAllAdded(this.source) && line > 1) this.addClassToHast(node, ["diff", "add"]);
  },
  pre(this: any, node: any) {
    if (isAllAdded(this.source)) this.addClassToHast(node, "has-diff");
  },
};

// 足した行にはさまれた空行も緑にする（白く抜けると、別のコードに見えるため）
const blankBetweenAdded = {
  name: "blank-between-added",
  line(this: any, node: any, line: number) {
    const lines: string[] = this.source.split("\n");
    if (lines[line - 1] === undefined || lines[line - 1].trim() !== "") return;
    const before = lines.slice(1, line - 1).reverse().find((l) => l.trim() !== "");
    const after = lines.slice(line).find((l) => l.trim() !== "");
    const isAdded = (l: string | undefined) => l !== undefined && l.includes("[!code ++]");
    if (isAdded(before) && isAdded(after)) this.addClassToHast(node, ["diff", "add"]);
  },
};

export default defineConfig({
  lang: "ja",
  title: "mini-react を作る",
  description: "Reactの中身を、小さく作って確かめるハンズオン",
  base: "/build-your-own-x/",
  markdown: { codeTransformers: [wholeFileIsAdded, blankBetweenAdded] },
  themeConfig: {
    sidebar,
    outline: { level: [2, 3], label: "このページ" },
    socialLinks: [{ icon: "github", link: "https://github.com/YugoOtani/build-your-own-x/tree/main/mini-react" }],
    docFooter: { prev: false, next: false },
    darkModeSwitchLabel: "表示",
    sidebarMenuLabel: "ステップ",
    returnToTopLabel: "先頭へ",
  },
});
