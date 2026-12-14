import * as MiniReact from "./mini-react";

const el = (
  <div id="app">
    <h1>Hello</h1>
    <p>count: {1}</p>
  </div>
);

console.log(JSON.stringify(el, null, 2));