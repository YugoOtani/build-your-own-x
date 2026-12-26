import { DebugPage } from "../ui/Debugger.mx";
import { createElement } from "./mini-react";
import { render } from "./render";

render(createElement(DebugPage, { path: location.pathname }), document.getElementById("root")!);
