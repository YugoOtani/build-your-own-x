import { Page, type Actions, type State } from "../ui/Page.mx";
import { render } from "./render";
import { createElement } from "./mini-react";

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

// 状態から木を作り直して描画する
// render後、workLoopが走る前にrenderが呼ばれたら、新しいpageViewがsetされてそれをもとに更新される
function update() {
  longest = 0;
  const start = performance.now();
  render(createElement(Page, { state, actions }), root);
  console.log(`render: ${(performance.now() - start).toFixed(1)} ms`);
}

const state: State = {
  count: 0,
  text: "",
  big: false,  
  items: Array.from({ length: 20000 }, (_, i) => `項目 ${i}`),
};

const actions: Actions = {
  increment() {
    state.count++;
    update();
  },
  setText(text) {
    state.text = text;
    update();
  },
  removeItem() {
    state.items = state.items.slice(0, -1);
    update();
  },
  toggleBig() {
    state.big = !state.big;
    update();
  }
};

update()