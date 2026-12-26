export const sidebar = [
  { text: "はじめに", items: [
    { text: "目的と作るもの", link: "/mini-react/steps/00-intro" },
    { text: "JSXとminix", link: "/mini-react/steps/00-jsx" },
    { text: "画面になるまで", link: "/mini-react/steps/00-flow" },
    { text: "準備", link: "/mini-react/steps/00-setup" },
  ] },
  {
    text: "第1部 画面に出す",
    items: [
      { text: "1. createElement", link: "/mini-react/steps/01-create-element" },
      { text: "2. renderToString", link: "/mini-react/steps/02-render-to-string" },
      { text: "3. render", link: "/mini-react/steps/03-render" },
    ],
  },
  {
    text: "第2部 止まらずに更新する",
    items: [
      { text: "4. 素朴な再描画", link: "/mini-react/steps/04-rerender" },
      { text: "5. Fiber化", link: "/mini-react/steps/05-fiber" },
      { text: "6. 作業ループ", link: "/mini-react/steps/06-work-loop" },
      { text: "7. render/commitの分離", link: "/mini-react/steps/07-commit" },
      { text: "8. 差分更新", link: "/mini-react/steps/08-diff" },
    ],
  },
  {
    text: "第3部 コンポーネントに分ける",
    items: [
      { text: "9. 関数コンポーネント", link: "/mini-react/steps/09-function-component" },
      { text: "10. useState", link: "/mini-react/steps/10-use-state" },
      { text: "11. key", link: "/mini-react/steps/11-key" },
      { text: "おさらい：本物との対応", link: "/mini-react/steps/map" },
    ],
  },
  {
    text: "第4部 発展編",
    items: [
      { text: "12. ハイドレーション", link: "/mini-react/steps/12-hydration" },
      { text: "13. useEffect", link: "/mini-react/steps/13-use-effect" },
      { text: "14. ルーター", link: "/mini-react/steps/14-router" },
    ],
  },
  { text: "応用", items: [{ text: "15. Fiberデバッガ", link: "/mini-react/steps/15-debugger" }] },
  { text: "付録", items: [{ text: "JSX変換器 minix", link: "/mini-react/steps/minix" }] },
];
