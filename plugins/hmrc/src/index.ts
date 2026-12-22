/** HMRC, which says whether a VAT number of the United Kingdom is valid. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { hmrc } from "./Hmrc.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "hmrc", texts, provides: { authorities: { hmrc } } });
