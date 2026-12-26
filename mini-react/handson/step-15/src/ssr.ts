// サーバーで実行して、画面を HTML 文字列にする（ブラウザ不要）
import { Page, routes } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";
import { findRoute } from "./router";

export function renderPage(path: string): { status: number; html: string; json: string } {
  const props = { path, renderedAt: new Date().toLocaleTimeString() };
  return {
    status: findRoute(routes, path) ? 200 : 404,
    html: renderToString(createElement(Page, props)),
    json: JSON.stringify(props).replace(/</g, "\\u003c"),  // 値の中の </script> で終わらないように
  };
}
