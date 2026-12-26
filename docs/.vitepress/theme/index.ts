import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import CommitPlayer from "../components/CommitPlayer.vue";
import FiberPlayer from "../components/FiberPlayer.vue";
import HookPlayer from "../components/HookPlayer.vue";
import Overview from "../components/Overview.vue";
import "./figures.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("CommitPlayer", CommitPlayer);
    app.component("FiberPlayer", FiberPlayer);
    app.component("HookPlayer", HookPlayer);
    app.component("Overview", Overview);
  },
} satisfies Theme;
