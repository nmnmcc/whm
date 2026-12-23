/** Domains at ResellerClub. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { resellerclub } from "./ResellerClub.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "resellerclub", texts, provides: { registrars: { resellerclub } } });
