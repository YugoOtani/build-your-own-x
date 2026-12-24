// Node で実行して、画面を HTML 文字列にして表示する（ブラウザ不要）
import { Page, type Actions, type State } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { renderToString } from "./render-to-string";

const state: State = { count: 0, text: "", big: false, items: ["りんご", "みかん"] };
const nop = () => {};  // HTML に関数は出ないので、何もしない関数でよい
const actions: Actions = { increment: nop, setText: nop, removeItem: nop, toggleBig: nop };

console.log(renderToString(createElement(Page, { state, actions })));
