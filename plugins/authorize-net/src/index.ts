/** Authorize.net, through which customers pay by card or from a bank account on its page. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { authorizenet } from "./AuthorizeNet.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "authorize-net", texts, provides: { gateways: { authorizenet } } });
