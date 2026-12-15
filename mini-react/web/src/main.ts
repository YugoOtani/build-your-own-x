import { app } from "../ui/App.mx";
import type { MiniElement } from "./mini-react";
import { render } from "./render";

// class が効いているかを見るための CSS（ステップ2と同じ）
const style = document.createElement("style");
style.textContent = ".title { color: tomato; }";
document.head.append(style);

const root = document.getElementById("root")!;

// el を自分用の div に render し、その下に答え合わせを出す
function show(el: MiniElement) {
  const container = document.createElement("div");
  const pre = document.createElement("pre");
  root.append(container, pre);

  render(el, container);

}

show(app);