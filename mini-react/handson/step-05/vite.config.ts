import { defineConfig, type Plugin } from "vite";
import { execSync } from "node:child_process";

// 起動時・ビルド時と、ui/*.mx か minix のソース（*.hs）が変わったときに gen.sh を実行する
function minix(): Plugin {
  const gen = () => execSync("sh gen.sh", { stdio: "inherit" });
  return {
    name: "minix",
    enforce: "pre", // Vite 標準の解決より先に resolveId を通すため
    buildStart() {
      gen();
    },
    // "../ui/App.mx" を生成物 ui/App.mx.ts に向ける。
    // tsc・tsx は .mx.ts を探してくれるが、Vite は実在する .mx 本体を読みにいってしまうため
    resolveId(source, importer) {
      if (!source.endsWith(".mx")) return null;
      return this.resolve(source + ".ts", importer, { skipSelf: true });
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
