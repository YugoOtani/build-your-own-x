import { Page } from "../ui/Page.mx";
import { createElement } from "./mini-react";
import { hydrate } from "./render";

const root = document.getElementById("root")!;

// 画面が描き直されるたびに、フレーム数と「描き直しの間隔の最大値」を表示する
const clock = document.getElementById("clock")!;
let frames = 0;
let last = performance.now();
let longest = 0;

function tick(now: number) {
  frames++;
  longest = Math.max(longest, now - last);
  last = now;
  clock.textContent = `フレーム: ${frames}　最長の間隔: ${longest.toFixed(0)} ms`;
  requestAnimationFrame(tick);  // 次の描き直しの前に、また呼んでもらう
}
requestAnimationFrame(tick);

// クリックのたびに、最大値を測り直す
root.addEventListener("click", () => { longest = 0; });


// サーバーが使ったのと同じ props を受け取る
const props = JSON.parse(document.getElementById("props")!.textContent!);

hydrate(createElement(Page, props), root);
