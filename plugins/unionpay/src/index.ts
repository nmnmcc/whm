/** UnionPay's online payment for merchants in mainland China. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { texts } from "./texts.ts";
import { unionpay } from "./UnionPay.ts";

export { make, unionpay } from "./UnionPay.ts";

export default Plugin.make({ name: "unionpay", texts, provides: { gateways: { unionpay } }, migrations: "drizzle" });
