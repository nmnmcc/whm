/**
 * The plugins that come with wsctl, in the order in which they load. They are
 * part of its source, and the server and the demo have the same.
 */
import alipayPlugin from "@nmnmcc/wsctl-alipay";
import alipayGlobalPlugin from "@nmnmcc/wsctl-alipay-global";
import authorizeNetPlugin from "@nmnmcc/wsctl-authorize-net";
import bankTransferPlugin from "@nmnmcc/wsctl-bank-transfer";
import gocardlessPlugin from "@nmnmcc/wsctl-gocardless";
import hmrcPlugin from "@nmnmcc/wsctl-hmrc";
import molliePlugin from "@nmnmcc/wsctl-mollie";
import paypalPlugin from "@nmnmcc/wsctl-paypal";
import stripePlugin from "@nmnmcc/wsctl-stripe";
import unionpayPlugin from "@nmnmcc/wsctl-unionpay";
import viesPlugin from "@nmnmcc/wsctl-vies";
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
] as const;

/** They have the version of wsctl, as they come with it. Where they lie is known where there are files. */
export const bundled: ReadonlyArray<Candidate> = Array.map(plugins, ([origin, plugin]) => ({
  source: "bundled",
  origin,
  version: packageJson.version,
  directory: null,
  exported: Result.succeed(plugin),
}));
