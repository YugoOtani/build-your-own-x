# 準備

空のフォルダから始めます。必要なものは、Node.jsと、Haskellのコンパイラ `ghc` です。

`ghc` が要るのは、JSXを変換するminixが、Haskellで書いてあるからです。最初に一度ビルドして、あとは道具として使うだけなので、Haskellを知らなくても先に進めます。

## 1. プロジェクトを作る

`mini-react` フォルダの中に、Viteで `web` というプロジェクトを作ります。

```sh
mkdir mini-react && cd mini-react
npm create vite@latest web -- --template vanilla-ts --no-interactive
```

## 2. minixを置く

minixは、できあがったものを持ってきます。`web` と同じ階層に、`minix` フォルダを置きます。

```sh
git clone --depth 1 https://github.com/YugoOtani/build-your-own-x.git tmp
mv tmp/mini-react/minix . && rm -rf tmp
```

## 3. いらないファイルを消し、道具を入れる

プロジェクトに最初から入っている見本のファイルは、使わないので消します。あわせて、必要な道具を入れます。

```sh
cd web
rm -r src/* public
mkdir ui
npm install
npm install -D tsx @types/node
```

`tsx` は、TypeScriptのファイルをNode.jsで直接動かす道具です。ここから先のコマンドは、全部 `web` フォルダで実行します。

フォルダは、こうなりました。

```txt
mini-react/
├── minix/       JSXを変換するライブラリ。触りません
└── web/
    ├── ui/      画面を書く場所（*.mx）
    └── src/     mini-reactの本体。ここを作っていきます
```

## 4. 変換を自動にする

`ui/` の `.mx` を、まとめて変換するスクリプトです。minixのビルドも、ここで行います。

```sh
# gen.sh（新しく作る）
# minix をビルドしてから、ui/*.mx を変換して ui/*.mx.ts（.mx の隣）に書き出す
set -e
cd "$(dirname "$0")"

# 1. minix をビルドする（Haskell のソースが変わっていなければ ghc は何もしない）
(cd ../minix && ghc -O -outputdir build Main.hs -o minix > /dev/null)

# 2. ui/*.mx を変換する
for f in ui/*.mx; do
  out="$f.ts"   # ui/App.mx → ui/App.mx.ts（.mx の隣に置く）
  # 一時ファイルに書いてから置き換える（失敗したら前回の結果を残す）
  if ../minix/minix < "$f" > "$out.tmp"; then
    mv "$out.tmp" "$out"
  else
    rm -f "$out.tmp"
    echo "minix: $f の変換に失敗しました" >&2
    exit 1
  fi
done
```

これを、Viteの起動時と、`.mx` を保存したときに呼ばせます。このファイルは道具の設定なので、そのまま貼り付けて大丈夫です。

```ts
// vite.config.ts（新しく作る）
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
```

## 5. 設定を2か所直す

エディタが `ui/` も調べるようにします。

```json
// tsconfig.json
  "include": ["src"] // [!code --]
  "include": ["src", "ui"] // [!code ++]
```

`index.html` では、画面の置き場所の名前を `root` に変えます。

```html
<!-- index.html -->
    <div id="app"></div> <!-- [!code --] -->
    <div id="root"></div> <!-- [!code ++] -->
```

これで準備ができました。

## コードの読み方

これから出てくるコードは、1行目がファイルの名前です。

```ts
// src/example.ts
const old = 1; // [!code --]
const added = 2; // [!code ++]
// ……
```

1. **緑の `+`** は足す行、**赤の `-`** は消す行です。
2. 印のない行は、場所を示すためのもので、もう書いてあります。
3. `// ……` は、省略です。そこは変えません。
4. 「新しく作る」と書いてあるものは、ファイル全体です。
5. 「全部書き換える」と書いてあるものは、今の中身を全部消して、緑の行に置き換えます。

実行結果の画像と時間は、ヘッドレスのChromeで実際に動かしたものです。画面のうち、その節の説明に関係のない行は、省いていることがあります。

::: info 補足：うまく動かないとき
各ステップの完成したコードを、[GitHub](https://github.com/YugoOtani/build-your-own-x/tree/main/mini-react/handson)に置いてあります。ステップ8なら、`step-08` フォルダです。自分のコードと見比べてください。
:::

次へ：[ステップ1：createElement](./01-create-element)
