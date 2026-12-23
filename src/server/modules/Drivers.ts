/**
 * How wsctl asks servers whether they work, and where it reads the rates of
 * taxes and currencies. Every other system that it speaks to is reached by a
 * module of a plugin.
 */
import { Layer } from "effect";

import { ecb } from "./authorities/Ecb.ts";
import { tedb } from "./authorities/Tedb.ts";
import { dialing } from "./Dialing.ts";
import { ExchangeRates } from "./ExchangeRates.ts";
import { Probe } from "./Probe.ts";
import { StandardRates } from "./StandardRates.ts";

export const layer = Layer.mergeAll(
  Layer.effect(Probe, dialing),
  Layer.effect(StandardRates, tedb),
  Layer.effect(ExchangeRates, ecb),
);
