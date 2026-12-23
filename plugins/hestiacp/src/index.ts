/** The panel HestiaCP. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { hestiacp } from "./HestiaCP.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "hestiacp", texts, provides: { panels: { hestiacp } } });
