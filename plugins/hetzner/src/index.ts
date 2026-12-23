/** Servers at Hetzner Cloud. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { hetzner } from "./Hetzner.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "hetzner", texts, provides: { panels: { hetzner } } });
