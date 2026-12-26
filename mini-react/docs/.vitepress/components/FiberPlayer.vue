<script setup lang="ts">
import { computed, ref } from "vue";
// Fiberの木。how は、このFiberへ来るときに使ったつながり
const nodes = [
  { name: "ROOT", x: 0, y: 0, how: "" },
  { name: "div", x: 0, y: 1, how: "child", dom: "<div></div>" },
  { name: "p", x: 0, y: 2, how: "child", dom: "<div><p></p></div>" },
  { name: '"count: "', x: 0, y: 3, how: "child", dom: "<div><p>count: </p></div>" },
  { name: '"0"', x: 1, y: 3, how: "sibling", dom: "<div><p>count: 0</p></div>" },
  { name: "button", x: 2, y: 2, how: "parent → sibling", dom: "<div><p>count: 0</p><button></button></div>" },
  { name: '"+1"', x: 2, y: 3, how: "child", dom: "<div><p>count: 0</p><button>+1</button></div>" },
];
const lines = [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6]];
const cx = (n: number) => 62 + nodes[n].x * 118;
const cy = (n: number) => 24 + nodes[n].y * 58;
const i = ref(0);
const next = computed(() => nodes[i.value + 1]);
</script>
<template>
  <figure class="player" data-player="Fiber">
    <div class="bar">
      <button :disabled="i === 0" @click="i--">戻る</button>
      <button :disabled="i === nodes.length - 1" @click="i++">進む</button>
      <span>{{ i + 1 }} / {{ nodes.length }}</span>
    </div>
    <svg viewBox="0 0 360 222" role="img" aria-label="Fiberの木と、今処理しているFiber">
      <line v-for="[a, b] in lines" :key="`${a}-${b}`" :x1="cx(a)" :y1="cy(a)" :x2="cx(b)" :y2="cy(b)" />
      <g v-for="(n, k) in nodes" :key="n.name" :class="k === i ? 'now' : k < i ? 'done' : k === i + 1 ? 'next' : 'yet'">
        <rect :x="cx(k) - 50" :y="cy(k) - 16" width="100" height="32" rx="6" />
        <text :x="cx(k)" :y="cy(k) + 5">{{ n.name }}</text>
      </g>
    </svg>
    <dl aria-live="polite">
      <dt>今</dt><dd><code>{{ nodes[i].name }}</code></dd>
      <dt>次</dt><dd><template v-if="next"><code>{{ next.name }}</code>（{{ next.how }}）</template><template v-else>なし（終わり）</template></dd>
      <dt>画面</dt><dd><code v-if="nodes[i].dom">{{ nodes[i].dom }}</code><template v-else>空</template></dd>
    </dl>
  </figure>
</template>
<style scoped>
.player { margin: 24px 0; border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 16px; font-size: 15px; }
.bar { display: flex; gap: 10px; align-items: center; }
.bar button { border: 1px solid var(--vp-c-text-3); border-radius: 6px; padding: 6px 16px; }
.bar button:disabled { opacity: .4; }
.bar button:focus-visible { outline: 2px solid var(--f-new); outline-offset: 2px; }
svg { display: block; width: 100%; max-width: 460px; margin: 16px 0; }
line { stroke: var(--vp-c-text-3); stroke-width: 1.5; }
rect { fill: var(--vp-c-bg); stroke: var(--vp-c-text-3); stroke-width: 1.5; }
text { text-anchor: middle; font: 14px var(--vp-font-family-mono); fill: var(--vp-c-text-1); }
.now rect { fill: var(--ov-now); stroke: var(--ov-now); } .now text { fill: var(--ov-on); font-weight: 700; }
.next rect { stroke: var(--ov-now); stroke-width: 2.5; }
.done rect { fill: var(--vp-c-bg-soft); }
.yet rect { stroke-dasharray: 4 4; } .yet text { fill: var(--vp-c-text-2); }
dl { display: grid; grid-template-columns: 3em 1fr; gap: 6px 8px; margin: 0; min-height: 112px; align-content: start; }
dt { font-weight: 700; } dd { margin: 0; overflow-wrap: anywhere; } dd code { font-size: 13px; }
</style>
