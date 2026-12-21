/** Payments through PayPal, on a page of PayPal, with PayPal accounts kept for renewals if the operator wants. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { paypal } from "./PayPal.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "paypal", texts, provides: { gateways: { paypal } } });
