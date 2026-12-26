import { app } from "../ui/App.mx";
import { form } from "../ui/Form.mx";
import { render } from "./render";

const style = document.createElement("style");
style.textContent = ".title { color: tomato; }";
document.head.append(style);

const root = document.getElementById("root")!;
render(app, root);
render(form, root);
