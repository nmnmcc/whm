/** The panel Virtualmin. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { texts } from "./texts.ts";
import { virtualmin } from "./Virtualmin.ts";

export default Plugin.make({ name: "virtualmin", texts, provides: { panels: { virtualmin } } });
