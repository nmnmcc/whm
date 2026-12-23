/** Virtual machines of Virtualizor. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { texts } from "./texts.ts";
import { virtualizor } from "./Virtualizor.ts";

export default Plugin.make({ name: "virtualizor", texts, provides: { panels: { virtualizor } } });
