// Node で実行して、木を HTML 文字列にして表示する（ブラウザ不要）
import { app } from "../ui/App.mx";
import { renderToString } from "./render-to-string";

console.log(renderToString(app));
