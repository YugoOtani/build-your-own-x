import { pageView, type Actions, type State } from "../ui/Page.mx";
import { render } from "./render";

const root = document.getElementById("root")!;

// 状態からオブジェクトを作り直して描画する
function update() {
  const start = performance.now();
  render(pageView(state, actions), root);
  console.log(`render: ${(performance.now() - start).toFixed(1)} ms`);
}

const state: State = {
  count: 0,
  text: "",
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
};

update();
