/** VIES, in which the European Commission passes questions about VAT numbers on to the member states. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { texts } from "./texts.ts";
import { vies } from "./Vies.ts";

export default Plugin.make({ name: "vies", texts, provides: { authorities: { vies } } });
