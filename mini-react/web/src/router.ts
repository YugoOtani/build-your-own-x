// URL とページを結び付ける
import { createElement, useEffect, useState, type Component, type MiniElement } from "./mini-react";

export type Route = { pattern: string; page: Component };
export type Params = { [name: string]: string };
export type Match = { page: Component; params: Params };

export function navigate(to: string): void {
  history.pushState(null, "", to);
  dispatchEvent(new PopStateEvent("popstate")); // 移動を表すイベント
}

// 読み直さずに移動するリンク
export function Link({ to, children }: { to: string; children: MiniElement[] }): MiniElement {
  const onClick = (e: MouseEvent) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();  // ブラウザによるページの移動を止める
    navigate(to);
  };
  return createElement("a", { href: to, onClick }, children);
}

// path に当てはまる最初の行を探し、そのページと、path から取り出した値を返す（なければ null）
export function findRoute(routes: Route[], path: string): Match | null {
  for (const { pattern, page } of routes) {
    const params = matchPath(pattern, path);
    if (params) return { page, params };
  }
  return null;
}

// "/items/:id" と "/items/3" → { id: "3" }。当てはまらなければ null
function matchPath(pattern: string, path: string): Params | null {
  const names = pattern.split("/");
  const values = path.split("/");
  const matches = names.length === values.length
    && names.every((name, i) => (isParam(name) ? values[i] !== "" : name === values[i]));
  if (!matches) return null;

  const pairs = names.map((name, i) => [name, values[i]]).filter(([name]) => isParam(name));
  return Object.fromEntries(pairs.map(([name, value]) => [name.slice(1), decodeURIComponent(value)]));
}

function isParam(name: string): boolean {
  return name.startsWith(":");
}

// 今の path。URL が変わると、描画し直す。initial はサーバーが使った path
export function usePath(initial: string): string {
  const [path, setPath] = useState(initial);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    addEventListener("popstate", update);
    return () => removeEventListener("popstate", update);
  }, []);
  return path;
}

function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}