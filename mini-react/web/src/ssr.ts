// Node で実行して、画面を HTML 文字列にして表示する（ブラウザ不要）
import { Page } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";

export function renderPage(): string {
    return renderToString(createElement(Page, null));
}
