import { pageView, type Actions, type State } from "../ui/Page.mx";
import { render } from "./render";

const root = document.getElementById("root")!;

// 状態から木を作り直して描画する
function update() {
  render(pageView(state, actions), root);
}

const state: State = { count: 0, text: "" };  // ← text を追加

const actions: Actions = {
  increment() {
    state.count++;
    update();
  },
  setText(text) {        // ← 追加
    state.text = text;
    update();
  },
};

update()