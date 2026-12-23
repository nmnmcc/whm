/** Virtual machines of SolusVM 2. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { solusvm2 } from "./SolusVm2.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "solusvm2", texts, provides: { panels: { solusvm2 } } });
