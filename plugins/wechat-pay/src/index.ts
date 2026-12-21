/**
 * WeChat Pay, in mainland China and outside it. Both regions speak APIv3
 * alike, with other addresses, names of fields and currencies, so they are
 * two modules of one plugin.
 *
 * @since 0.1.0
 */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { texts } from "./texts.ts";
import { wechatPay } from "./WeChatPay.ts";
import { wechatPayGlobal } from "./WeChatPayGlobal.ts";

export { wechatPay, wechatPayGlobal };

export default Plugin.make({
  name: "wechat-pay",
  texts,
  provides: { gateways: { "wechat-pay": wechatPay, "wechat-pay-global": wechatPayGlobal } },
  migrations: "drizzle",
});
