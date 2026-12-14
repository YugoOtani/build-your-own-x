import { app } from "../ui/App.mx";
import { renderToString } from "./render-to-string";

const html = renderToString(app);

// 1. HTML として解釈させて表示する（SSR で届いた HTML を表示するのと同じ）
const view = document.createElement("div");
view.innerHTML = html;

// 2. 文字列をそのまま表示する
const pre = document.createElement("pre");
pre.textContent = html;

// class が効いているかを見るための CSS
const style = document.createElement("style");
style.textContent = ".title { color: tomato; }";

document.head.append(style);
document.body.replaceChildren(view, document.createElement("hr"), pre);