<script setup lang="ts">
import { computed, ref } from "vue";
// box: 箱の中身 / n: この描画で Counter が持っている値 / screen: 画面
const frames = [
  { what: "最初の描画。Counter を呼ぶ。箱がないので、0 を入れて作る。", hit: "box", box: "0", n: "—", screen: "—" },
  { what: "useState が、箱から読んだ値を返す。", hit: "n", box: "0", n: "0", screen: "—" },
  { what: "画面に出る。", hit: "screen", box: "0", n: "0", screen: "カウンター: 0" },
  { what: "押した。setN(1) が、箱に書く。n は変わらない。", hit: "box", box: "1", n: "0", screen: "カウンター: 0" },
  { what: "描画し直し。Counter がもう一度呼ばれ、同じ箱から読む。useState(0) の 0 は使わない。", hit: "n", box: "1", n: "1", screen: "カウンター: 0" },
  { what: "画面に出る。", hit: "screen", box: "1", n: "1", screen: "カウンター: 1" },
];
const cols = [["box", "箱", "Fiberにある"], ["n", "n", "この描画での値"], ["screen", "画面", ""]] as const;
const i = ref(0);
const f = computed(() => frames[i.value]);
</script>
<template>
  <figure class="player" data-player="Hook">
    <div class="bar">
      <button :disabled="i === 0" @click="i--">戻る</button>
      <button :disabled="i === frames.length - 1" @click="i++">進む</button>
      <span>{{ i + 1 }} / {{ frames.length }}</span>
    </div>
    <p aria-live="polite">{{ f.what }}</p>
    <div class="cols">
      <template v-for="([k, name, sub], c) in cols" :key="k">
        <span v-if="c" class="to" aria-hidden="true">→</span>
        <div :class="{ hit: f.hit === k, scr: k === 'screen' }"><b>{{ name }}</b><small>{{ sub || "&nbsp;" }}</small><code>{{ f[k] }}</code></div>
      </template>
    </div>
  </figure>
</template>
<style scoped>
.player { margin: 24px 0; border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 16px; font-size: 15px; }
.bar { display: flex; gap: 10px; align-items: center; }
.bar button { border: 1px solid var(--vp-c-text-3); border-radius: 6px; padding: 6px 16px; }
.bar button:disabled { opacity: .4; }
.bar button:focus-visible { outline: 2px solid var(--f-new); outline-offset: 2px; }
p { min-height: 3.6em; margin: 12px 0; line-height: 1.8; }
.cols { display: grid; grid-template-columns: 1fr auto 1fr auto 1.2fr; gap: 8px; align-items: center; }
.cols > div { border: 2px solid var(--vp-c-divider); border-radius: 8px; padding: 10px 8px; display: flex; flex-direction: column; align-items: center; min-width: 0; }
.cols > .hit { border-color: var(--f-new); } .cols > .scr.hit { border-color: var(--f-dom); }
small { color: var(--vp-c-text-2); font-size: 12px; } code { margin-top: 6px; background: none; padding: 0; text-align: center; min-height: 1.7em; }
.to { color: var(--vp-c-text-2); }
@media (max-width: 640px) { .cols { grid-template-columns: 1fr; } .to { justify-self: center; transform: rotate(90deg); line-height: 1; } .cols > div { flex-direction: row; justify-content: space-between; } code { margin: 0; } p { min-height: 5.4em; } }
</style>
