/** The panel Enhance. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { enhance } from "./Enhance.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "enhance", texts, provides: { panels: { enhance } } });
