/** The panel DirectAdmin. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { directadmin } from "./DirectAdmin.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "directadmin", texts, provides: { panels: { directadmin } } });
