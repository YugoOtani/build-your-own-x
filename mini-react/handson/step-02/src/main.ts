import { app } from "../ui/App.mx";
import { renderToString } from "./render-to-string";

const html = renderToString(app);

const view = document.createElement("div");
view.innerHTML = html;   // HTMLとして読ませる

const pre = document.createElement("pre");
pre.textContent = html;  // 文字のまま見せる

const style = document.createElement("style");
style.textContent = ".title { color: tomato; }";

document.head.append(style);
document.getElementById("root")!.append(view, pre);
