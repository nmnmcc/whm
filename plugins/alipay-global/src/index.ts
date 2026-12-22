/** Alipay for merchants outside mainland China, through Antom: codes on computers, its app on telephones, and auto debit. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { alipayGlobal } from "./Antom.ts";
import { texts } from "./texts.ts";

export { alipayGlobal } from "./Antom.ts";

export default Plugin.make({
  name: "alipay-global",
  texts,
  provides: { gateways: { "alipay-global": alipayGlobal } },
  migrations: "drizzle",
});
