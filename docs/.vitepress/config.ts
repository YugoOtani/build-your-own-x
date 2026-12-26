import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vitepress";
import { sidebar as miniReact } from "../mini-react/sidebar";

const base = "/build-your-own-x/";

// 1行目が次のどれかなら、全部の行を「足した行」として緑にする
//   （新しく作る）・（全部書き換える）・「-- Parser.hs の続き」（付録のminix）
const isAllAdded = (source: string) =>
  /（新しく作る）|（全部書き換える）|^-- \S+ の続き$/.test(source.split("\n")[0].trim());

const wholeFileIsAdded = {
  name: "whole-file-is-added",
  line(this: any, node: any, line: number) {
    if (isAllAdded(this.source) && line > 1) this.addClassToHast(node, ["diff", "add"]);
  },
  pre(this: any, node: any) {
    if (isAllAdded(this.source)) this.addClassToHast(node, "has-diff");
  },
};

// 足した行にはさまれた空行も緑にする（白く抜けると、別のコードに見えるため）
const blankBetweenAdded = {
  name: "blank-between-added",
  line(this: any, node: any, line: number) {
    const lines: string[] = this.source.split("\n");
    if (lines[line - 1] === undefined || lines[line - 1].trim() !== "") return;
    const before = lines.slice(1, line - 1).reverse().find((l) => l.trim() !== "");
    const after = lines.slice(line).find((l) => l.trim() !== "");
    const isAdded = (l: string | undefined) => l !== undefined && l.includes("[!code ++]");
    if (isAdded(before) && isAdded(after)) this.addClassToHast(node, ["diff", "add"]);
  },
};

// 前のURL（/steps/…）で開いた人を、今のURL（/mini-react/steps/…）へ送る
function writeRedirects(outDir: string) {
  mkdirSync(join(outDir, "steps"), { recursive: true });
  for (const file of readdirSync(join(outDir, "mini-react/steps"))) {
    if (!file.endsWith(".html")) continue;
    const to = `${base}mini-react/steps/${file.replace(/\.html$/, "")}`;
    writeFileSync(join(outDir, "steps", file), `<!doctype html><meta charset="utf-8"><title>移動しました</title>
<script>location.replace("${to}" + location.hash)</script>
<a href="${to}">移動しました</a>
`);
  }
}

export default defineConfig({
  lang: "ja",
  title: "build-your-own-x",
  description: "普段使っている技術を、小さく作って確かめるハンズオン集",
  base,
  markdown: { codeTransformers: [wholeFileIsAdded, blankBetweenAdded] },
  buildEnd: ({ outDir }) => writeRedirects(outDir),
  themeConfig: {
    sidebar: { "/mini-react/": miniReact },
    outline: { level: [2, 3], label: "このページ" },
    socialLinks: [{ icon: "github", link: "https://github.com/YugoOtani/build-your-own-x/" }],
    docFooter: { prev: false, next: false },
    darkModeSwitchLabel: "表示",
    sidebarMenuLabel: "ステップ",
    returnToTopLabel: "先頭へ",
  },
});
