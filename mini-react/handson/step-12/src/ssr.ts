// サーバーで実行して、画面を HTML 文字列にする（ブラウザ不要）
import { Page } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";

export function renderPage(): { html: string; json: string } {
  const props = { renderedAt: new Date().toLocaleTimeString() };
  return {
    html: renderToString(createElement(Page, props)),
    json: JSON.stringify(props).replace(/</g, "\\u003c"),  // 値の中の </script> で終わらないように
  };
}
