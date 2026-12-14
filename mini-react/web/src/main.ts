import { app } from "../ui/App.mx";

// まだ render がないので、できた木をそのまま表示する
const pre = document.createElement("pre");
pre.textContent = JSON.stringify(app, null, 2);
document.body.replaceChildren(pre);