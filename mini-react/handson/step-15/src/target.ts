import { targets } from "../ui/Target.mx";
import { createElement } from "./mini-react";
import { record } from "./record";
import { observe, render } from "./render";

const name = location.pathname.split("/").pop()!; // "/target/list" → "list"

observe(record);
render(createElement(targets[name], null), document.getElementById("root")!);
