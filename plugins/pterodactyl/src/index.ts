/** Game servers of Pterodactyl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { pterodactyl } from "./Pterodactyl.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "pterodactyl", texts, provides: { panels: { pterodactyl } } });
