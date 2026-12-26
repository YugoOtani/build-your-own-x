<script setup lang="ts">
import { computed, ref } from "vue";
type Frame = { phase: "計算" | "反映"; at: string; what: string; screen: string[]; off: string; changed: string[]; deleted: string[] };
const P = "<p>count: 0</p>", H = "<h1>count: 0</h1>", rest = ["<button>+1</button>", "…", "<input>"];
const frames: Frame[] = [
  { phase: "計算", at: "<div>", what: "子を前回と比べる。p と h1 は種類が違うので、前回の p を deleted に入れる。", screen: [P, ...rest], off: "", changed: [], deleted: ["p"] },
  { phase: "計算", at: "<h1>", what: "DOMを画面の外に作る。親の div は画面にあるので、まだ足さずに changed に入れる。", screen: [P, ...rest], off: "<h1></h1>", changed: ["h1"], deleted: ["p"] },
  { phase: "計算", at: '"count: "', what: "親の h1 は画面の外にある。足しても見えないので、その場で足す。", screen: [P, ...rest], off: "<h1>count: </h1>", changed: ["h1"], deleted: ["p"] },
  { phase: "計算", at: '"0"', what: "同じく、その場で h1 に足す。", screen: [P, ...rest], off: H, changed: ["h1"], deleted: ["p"] },
  { phase: "計算", at: "<input>", what: "前回と同じ種類なのでDOMは使い回す。onInput が新しい関数なので changed に入れる。", screen: [P, ...rest], off: H, changed: ["h1", "input"], deleted: ["p"] },
  { phase: "反映", at: "deleted の p", what: "画面から p を外す。", screen: rest, off: H, changed: ["h1", "input"], deleted: ["p"] },
  { phase: "反映", at: "changed の h1", what: "button の前に入れる。中の文字も一緒に画面に入る。", screen: [H, ...rest], off: "", changed: ["h1", "input"], deleted: ["p"] },
  { phase: "反映", at: "changed の input", what: "画面にある同じDOMの onInput を付け替える。最後に2つの配列を空にする。", screen: [H, ...rest], off: "", changed: [], deleted: [] },
];
const i = ref(0);
const f = computed(() => frames[i.value]);
</script>
<template>
  <figure class="player" data-player="Commit">
    <div class="bar">
      <button :disabled="i === 0" @click="i--">戻る</button>
      <button :disabled="i === frames.length - 1" @click="i++">進む</button>
      <span>{{ i + 1 }} / {{ frames.length }}</span>
      <b :class="f.phase === '反映' ? 'commit' : ''">{{ f.phase }}中</b>
      <code>{{ f.at }}</code>
    </div>
    <p class="what" aria-live="polite">{{ f.what }}</p>
    <div class="cols">
      <div><h4 class="d">画面のDOM</h4><code v-for="(s, n) in f.screen" :key="n + s">{{ s }}</code></div>
      <div><h4>画面の外のDOM</h4><code v-if="f.off">{{ f.off }}</code><span v-else>なし</span></div>
      <div><h4>changed</h4><code v-for="s in f.changed" :key="s">{{ s }}</code><span v-if="!f.changed.length">空</span></div>
      <div><h4>deleted</h4><code v-for="s in f.deleted" :key="s">{{ s }}</code><span v-if="!f.deleted.length">空</span></div>
    </div>
  </figure>
</template>
<style scoped>
.player { margin: 24px 0; border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 16px; font-size: 15px; }
.bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.bar button { border: 1px solid var(--vp-c-text-3); border-radius: 6px; padding: 6px 16px; }
.bar button:disabled { opacity: .4; }
.bar button:focus-visible { outline: 2px solid var(--f-new); outline-offset: 2px; }
.bar b { color: var(--f-new); } .bar b.commit { color: var(--f-dom); }
.what { min-height: 3.6em; margin: 12px 0; line-height: 1.8; }
.cols { display: grid; grid-template-columns: 1.4fr 1.4fr 1fr 1fr; gap: 12px; min-height: 172px; align-items: start; }
.cols h4 { margin: 0 0 8px; font-size: 14px; } .cols h4.d { color: var(--f-dom); }
.cols code { display: block; width: fit-content; margin-bottom: 6px; font-size: 13px; }
.cols span { color: var(--vp-c-text-2); }
@media (max-width: 640px) { .cols { grid-template-columns: 1fr 1fr; min-height: 290px; } }
</style>
