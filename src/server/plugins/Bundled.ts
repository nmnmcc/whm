/**
 * The plugins that come with wsctl, in the order in which they load. They are
 * part of its source, and the server and the demo have the same.
 */
import authorizeNetPlugin from "@nmnmcc/wsctl-authorize-net";
import bankTransferPlugin from "@nmnmcc/wsctl-bank-transfer";
import gocardlessPlugin from "@nmnmcc/wsctl-gocardless";
import hmrcPlugin from "@nmnmcc/wsctl-hmrc";
import molliePlugin from "@nmnmcc/wsctl-mollie";
import paypalPlugin from "@nmnmcc/wsctl-paypal";
import stripePlugin from "@nmnmcc/wsctl-stripe";
import viesPlugin from "@nmnmcc/wsctl-vies";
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
  ["@nmnmcc/wsctl-vies", viesPlugin],
  ["@nmnmcc/wsctl-hmrc", hmrcPlugin],
] as const;

/** They have the version of wsctl, as they come with it. */
export const bundled: ReadonlyArray<Candidate> = Array.map(plugins, ([origin, plugin]) => ({
  source: "bundled",
  origin,
  version: packageJson.version,
  exported: Result.succeed(plugin),
}));
