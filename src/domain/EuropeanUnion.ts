/** The European Union, as far as its value added tax goes: each state has a rate of its own. */
import { Array } from "effect";

import { CountryCode } from "./Text.ts";

export const memberStates: ReadonlyArray<CountryCode> = Array.map(
  [
    "AT",
    "BE",
    "BG",
    "CY",
    "CZ",
    "DE",
    "DK",
    "EE",
    "ES",
    "FI",
    "FR",
    "GR",
    "HR",
    "HU",
    "IE",
    "IT",
    "LT",
    "LU",
    "LV",
    "MT",
    "NL",
    "PL",
    "PT",
    "RO",
    "SE",
    "SI",
    "SK",
  ],
  (code) => CountryCode.make(code),
);

/** Areas of member states where their value added tax is not charged: the Canary Islands, Ceuta and Melilla. */
export const untaxedAreas = Array.map(["GC", "TF", "CE", "ML"], (area) => ({ country: CountryCode.make("ES"), area }));

/** The database in which the European Commission publishes the rates. The log of calls has it under this name. */
export const database = "TEDB";
