import { pageView, type Actions, type State } from "../ui/Page.mx";
import { render } from "./render";

const root = document.getElementById("root")!;

// 状態
const state: State = { count: 0 };

// 状態から木を作り直して描画する
function update() {
  render(pageView(state, actions), root);
}

// 操作：状態を変えたら update を呼ぶ
const actions: Actions = {
  increment() {
    state.count++;
    update();
  },
};

update();  // 最初の描画