/** GoCardless, through which customers give a mandate for direct debits, from which invoices and renewals are collected. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { gocardless } from "./GoCardless.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "gocardless", texts, provides: { gateways: { gocardless } } });
