/** The panel InterWorx. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { interworx } from "./InterWorx.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "interworx", texts, provides: { panels: { interworx } } });
