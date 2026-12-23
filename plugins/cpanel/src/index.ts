/** The panel of cPanel & WHM. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { cpanel } from "./CPanel.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "cpanel", texts, provides: { panels: { cpanel } } });
