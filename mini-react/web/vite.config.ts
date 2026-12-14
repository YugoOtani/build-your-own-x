import { defineConfig, type Plugin } from "vite";
import { execSync } from "node:child_process";

// 起動時・ビルド時と、ui/*.mx か minix のソース（*.hs）が変わったときに gen.sh を実行する
function minix(): Plugin {
  const gen = () => execSync("sh gen.sh", { stdio: "inherit" });
  return {
    name: "minix",
    buildStart() {
      gen();
    },
    configureServer(server) {
      server.watcher.add(["ui", "../minix"]);
      server.watcher.on("change", (file) => {
        if (!file.endsWith(".mx") && !file.endsWith(".hs")) return;
        try {
          gen();
        } catch {
          // エラーの内容は gen.sh が表示している
        }
      });
    },
  };
}

export default defineConfig({ plugins: [minix()] });