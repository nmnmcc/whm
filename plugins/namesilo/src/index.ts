/** Domains at NameSilo. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { namesilo } from "./NameSilo.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "namesilo", texts, provides: { registrars: { namesilo } } });
