/** Stripe, through which customers pay by card or bank account, in its form on the page or on a page of Stripe. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { stripe } from "./Stripe.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "stripe", texts, provides: { gateways: { stripe } } });
