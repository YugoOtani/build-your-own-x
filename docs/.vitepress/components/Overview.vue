<script setup lang="ts">
// 全ページ共通の図
//   <Overview />            はじめて見せるとき。関数に説明が付き、作る3つが全部青くなる
//   <Overview :step="3" />  ステップ3の冒頭。説明はなく、ステップ3で作る関数だけ青くなる
const props = defineProps<{ step?: number }>();
const first = props.step === undefined;

// その関数を作る（作り直す）ステップ
const steps = {
  createElement: [1, 11],
  render: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  renderToString: [2, 9, 10, 12, 13],
};

// now：青（今作る） done：✓（もう作った） yet：点線（まだ）
function look(name: keyof typeof steps): "now" | "done" | "yet" {
  if (first || steps[name].includes(props.step!)) return "now";
  return steps[name][0] < props.step! ? "done" : "yet";
}
</script>

<template>
  <figure class="ov" role="group" aria-label="App.mxをminixがcreateElementの呼び出しに変換する。それをcreateElementの中身と合わせて実行すると、オブジェクトが返る。オブジェクトをrenderに渡すと画面に、renderToStringに渡すとHTMLの文字列になる">
    <div class="top">
      <div class="box file"><small>App.mx</small><code>&lt;h1&gt;Hello&lt;/h1&gt;</code></div>
      <div class="op">minix<i class="arw" /><small v-if="first">変換</small></div>
      <div class="src">
        <div class="box file"><small>App.mx.ts</small><code>createElement("h1", null, "Hello")</code></div>
        <div class="plus">＋</div>
        <div class="box fn" :class="look('createElement')"><code>createElement</code><small v-if="first">オブジェクトを作る</small></div>
      </div>
    </div>

    <div class="mid">
      <span class="v" />
      <span class="run"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M3 1.5v13l11-6.5z" /></svg>実行</span>
      <span class="v head" />
      <div class="box obj"><small v-if="first">画面の形を表すオブジェクト</small><code>{ type: "h1", props: { children: ["Hello"] } }</code></div>
    </div>

    <div class="fork"><span class="stem" /><span class="bar" /><span class="l" /><span class="r" /></div>

    <div class="two">
      <div>
        <div class="box fn" :class="look('render')"><code>render</code><small v-if="first">画面に出す</small></div>
        <span class="v head" />
        <div class="win"><strong>Hello</strong></div>
        <p><svg viewBox="0 0 20 16" width="20" height="16" class="ic"><rect x="1" y="1" width="18" height="11" rx="1.5" /><path d="M7 15h6M10 12v3" /></svg>ブラウザ</p>
      </div>
      <div>
        <div class="box fn" :class="look('renderToString')"><code>renderToString</code><small v-if="first">HTMLの文字列にする</small></div>
        <span class="v head" />
        <div class="box str"><code>"&lt;h1&gt;Hello&lt;/h1&gt;"</code></div>
        <p><svg viewBox="0 0 20 16" width="20" height="16" class="ic"><rect x="2" y="1" width="16" height="6" rx="1.5" /><rect x="2" y="9" width="16" height="6" rx="1.5" /><path d="M5 4h1M5 12h1" /></svg>サーバー</p>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.ov { --ln: var(--vp-c-text-3); --left: 176px; margin: 24px 0; line-height: 1.5; color: var(--vp-c-text-1); }
.ov code { padding: 0; background: none; color: inherit; font-size: 13px; }
.ov small { font-size: 12px; color: var(--vp-c-text-2); }
.box { border: 1.5px solid var(--ln); border-radius: 6px; padding: 10px 12px; background: var(--vp-c-bg); }
.file { display: flex; flex-direction: column; justify-content: center; }
.file code { white-space: nowrap; }

/* 上の段 */
.top { display: grid; grid-template-columns: 126px 50px 1fr; align-items: stretch; }
.top > .file { align-self: center; padding: 10px 8px; }
.op { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 13px; color: var(--vp-c-text-2); }
.op small { font-size: 12px; }
.arw { position: relative; width: 30px; height: 1.5px; background: var(--vp-c-text-2); }
.arw::after { content: ""; position: absolute; right: -1px; top: -4px; border-left: 7px solid var(--vp-c-text-2); border-top: 4.5px solid transparent; border-bottom: 4.5px solid transparent; }
.src { display: grid; grid-template-columns: 1fr 26px auto; align-items: stretch; padding: 8px; border-radius: 10px; background: var(--vp-c-bg-soft); outline: 1.5px solid var(--ln); }
.src .file { padding: 10px 8px; }
.plus { display: flex; align-items: center; justify-content: center; font-size: 18px; color: var(--vp-c-text-2); }

/* 作る関数 */
.fn { display: flex; flex-direction: column; align-items: center; justify-content: center; border-width: 2px; }
.ov .fn code { font-size: 14px; font-weight: 700; }
.now { background: var(--ov-now); border-color: var(--ov-now); color: var(--ov-on); }
.ov .now small { color: inherit; }
.done { border-color: var(--vp-c-text-1); }
.done code::before { content: "✓ "; }
.yet { border-style: dashed; color: var(--vp-c-text-3); }

/* 線 */
.v { position: relative; align-self: center; width: 1.5px; height: 14px; background: var(--vp-c-text-2); }
.v.head { height: 20px; }
.v.head::after, .fork .l::after, .fork .r::after { content: ""; position: absolute; left: -3.75px; bottom: -1px; border-top: 7px solid var(--vp-c-text-2); border-left: 4.5px solid transparent; border-right: 4.5px solid transparent; }
.mid { display: flex; flex-direction: column; margin-left: var(--left); }
.run { align-self: center; display: flex; align-items: center; gap: 6px; padding: 1px 12px; border: 1.5px solid var(--vp-c-text-2); border-radius: 99px; font-size: 13px; font-weight: 600; }
.run svg { fill: currentColor; }
.obj { align-self: center; display: flex; flex-direction: column; align-items: center; max-width: 100%; }
.fork { position: relative; height: 34px; }
.fork span { position: absolute; background: var(--vp-c-text-2); }
.fork .stem { left: calc(var(--left) + (100% - var(--left)) / 2); top: 0; width: 1.5px; height: 14px; }
.fork .bar { left: calc(25% - 6px); right: calc(25% - 6px); top: 14px; height: 1.5px; }
.fork .l, .fork .r { top: 14px; width: 1.5px; height: 20px; }
.fork .l { left: calc(25% - 6px); }
.fork .r { right: calc(25% - 6px); }

/* 下の段 */
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
.two > div { display: flex; flex-direction: column; }
.two p { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 8px 0 0; font-size: 13px; color: var(--vp-c-text-2); }
.ic { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.str, .win { min-height: 70px; }
.str { display: flex; align-items: center; justify-content: center; }
.win { border: 1.5px solid var(--ln); border-radius: 6px; text-align: center; }
.win::before { content: "● ● ●"; display: block; padding: 3px 8px; border-bottom: 1.5px solid var(--ln); color: var(--ln); font-size: 8px; letter-spacing: 2px; text-align: left; }
.win strong { font-size: 20px; line-height: 46px; }

@media (max-width: 640px) {
  .ov { --left: 0px; }
  .top { grid-template-columns: 1fr; }
  .top > .file { align-self: stretch; }
  .op { flex-direction: row; gap: 10px; height: 38px; }
  .op small { font-size: 12px; }
  .arw { width: 1.5px; height: 24px; order: -1; }
  .arw::after { right: auto; left: -3.75px; top: auto; bottom: -1px; border-top: 7px solid var(--vp-c-text-2); border-left: 4.5px solid transparent; border-right: 4.5px solid transparent; border-bottom: 0; }
  .src { grid-template-columns: 1fr; }
  .two { gap: 12px; }
  .ov .obj code { font-size: 11px; }
  .ov .two code { font-size: 12.5px; }
}
</style>
