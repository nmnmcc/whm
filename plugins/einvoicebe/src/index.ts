/** The access point e-invoice.be to Peppol. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { einvoicebe } from "./EInvoiceBe.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "einvoicebe", texts, provides: { accessPoints: { einvoicebe } } });
