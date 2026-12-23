/**
 * The plugins that come with wsctl, in the order in which they load. They are
 * part of its source, and the server and the demo have the same.
 */
import alipayPlugin from "@nmnmcc/wsctl-alipay";
import alipayGlobalPlugin from "@nmnmcc/wsctl-alipay-global";
import authorizeNetPlugin from "@nmnmcc/wsctl-authorize-net";
import bankTransferPlugin from "@nmnmcc/wsctl-bank-transfer";
import cpanelPlugin from "@nmnmcc/wsctl-cpanel";
import directadminPlugin from "@nmnmcc/wsctl-directadmin";
import einvoicebePlugin from "@nmnmcc/wsctl-einvoicebe";
import enhancePlugin from "@nmnmcc/wsctl-enhance";
import gocardlessPlugin from "@nmnmcc/wsctl-gocardless";
import hestiacpPlugin from "@nmnmcc/wsctl-hestiacp";
import hetznerPlugin from "@nmnmcc/wsctl-hetzner";
import hmrcPlugin from "@nmnmcc/wsctl-hmrc";
import interworxPlugin from "@nmnmcc/wsctl-interworx";
import molliePlugin from "@nmnmcc/wsctl-mollie";
import namecheapPlugin from "@nmnmcc/wsctl-namecheap";
import namesiloPlugin from "@nmnmcc/wsctl-namesilo";
import paypalPlugin from "@nmnmcc/wsctl-paypal";
import pleskPlugin from "@nmnmcc/wsctl-plesk";
import proxmoxPlugin from "@nmnmcc/wsctl-proxmox";
import pterodactylPlugin from "@nmnmcc/wsctl-pterodactyl";
import resellerclubPlugin from "@nmnmcc/wsctl-resellerclub";
import solusvm1Plugin from "@nmnmcc/wsctl-solusvm1";
import solusvm2Plugin from "@nmnmcc/wsctl-solusvm2";
import stripePlugin from "@nmnmcc/wsctl-stripe";
import unionpayPlugin from "@nmnmcc/wsctl-unionpay";
import viesPlugin from "@nmnmcc/wsctl-vies";
import virtualizorPlugin from "@nmnmcc/wsctl-virtualizor";
import virtualminPlugin from "@nmnmcc/wsctl-virtualmin";
import wechatPayPlugin from "@nmnmcc/wsctl-wechat-pay";
import { Array, Result } from "effect";

import packageJson from "../../../package.json" with { type: "json" };
import type { Candidate } from "./Loader.ts";

const plugins = [
  ["@nmnmcc/wsctl-bank-transfer", bankTransferPlugin],
  ["@nmnmcc/wsctl-stripe", stripePlugin],
  ["@nmnmcc/wsctl-paypal", paypalPlugin],
  ["@nmnmcc/wsctl-gocardless", gocardlessPlugin],
  ["@nmnmcc/wsctl-mollie", molliePlugin],
  ["@nmnmcc/wsctl-authorize-net", authorizeNetPlugin],
  ["@nmnmcc/wsctl-alipay", alipayPlugin],
  ["@nmnmcc/wsctl-alipay-global", alipayGlobalPlugin],
  ["@nmnmcc/wsctl-wechat-pay", wechatPayPlugin],
  ["@nmnmcc/wsctl-unionpay", unionpayPlugin],
  ["@nmnmcc/wsctl-vies", viesPlugin],
  ["@nmnmcc/wsctl-hmrc", hmrcPlugin],
  ["@nmnmcc/wsctl-cpanel", cpanelPlugin],
  ["@nmnmcc/wsctl-plesk", pleskPlugin],
  ["@nmnmcc/wsctl-directadmin", directadminPlugin],
  ["@nmnmcc/wsctl-enhance", enhancePlugin],
  ["@nmnmcc/wsctl-hestiacp", hestiacpPlugin],
  ["@nmnmcc/wsctl-interworx", interworxPlugin],
  ["@nmnmcc/wsctl-virtualmin", virtualminPlugin],
  ["@nmnmcc/wsctl-proxmox", proxmoxPlugin],
  ["@nmnmcc/wsctl-virtualizor", virtualizorPlugin],
  ["@nmnmcc/wsctl-solusvm1", solusvm1Plugin],
  ["@nmnmcc/wsctl-solusvm2", solusvm2Plugin],
  ["@nmnmcc/wsctl-hetzner", hetznerPlugin],
  ["@nmnmcc/wsctl-pterodactyl", pterodactylPlugin],
  ["@nmnmcc/wsctl-namecheap", namecheapPlugin],
  ["@nmnmcc/wsctl-namesilo", namesiloPlugin],
  ["@nmnmcc/wsctl-resellerclub", resellerclubPlugin],
  ["@nmnmcc/wsctl-einvoicebe", einvoicebePlugin],
] as const;

/** They have the version of wsctl, as they come with it. Where they lie is known where there are files. */
export const bundled: ReadonlyArray<Candidate> = Array.map(plugins, ([origin, plugin]) => ({
  source: "bundled",
  origin,
  version: packageJson.version,
  directory: null,
  exported: Result.succeed(plugin),
}));
