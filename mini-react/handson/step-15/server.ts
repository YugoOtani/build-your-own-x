// 画面の HTML を作って返すサーバー（開発用）
import { readFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { createServer as createVite } from "vite";

const vite = await createVite({ server: { middlewareMode: true }, appType: "custom" });

async function sendPage(url: string, res: ServerResponse): Promise<void> {
  const { renderPage } = await vite.ssrLoadModule("/src/ssr.ts");  // 毎回、最新のコードを読む
  const template = await vite.transformIndexHtml(url, readFileSync("index.html", "utf8"));
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const { pathname } = new URL(url, "http://localhost");  // "/about?x=1" → "/about"
  const { status, html, json } = renderPage(pathname);
  res.statusCode = status;
  res.end(template.replace("<!--ssr-->", () => html).replace("<!--props-->", () => json));
}

// サーバーでは描かず、HTML をそのまま返すページ
const STATIC_PAGES = [
  { prefix: "/debug/", file: "debug.html" },
  { prefix: "/target/", file: "target.html" },
];

async function sendStatic(url: string, file: string, res: ServerResponse): Promise<void> {
  const html = await vite.transformIndexHtml(url, readFileSync(file, "utf8"));
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(html);
}

const server = createServer((req, res) => {
  // JS などは Vite が返す。Vite が知らない URL だけが、2つ目の関数に来る
  vite.middlewares(req, res, () => {
    const page = STATIC_PAGES.find(({ prefix }) => req.url!.startsWith(prefix));
    const sent = page ? sendStatic(req.url!, page.file, res) : sendPage(req.url!, res);
    sent.catch((e) => {
      res.statusCode = 500;
      res.end(String(e));
    });
  });
});

server.listen(5173, () => console.log("http://localhost:5173/"));
