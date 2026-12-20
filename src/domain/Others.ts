/** Services of other makers on the pages for customers: one that counts visits, and a script such as that of a chat. */
import { Schema } from "effect";

import { expects } from "./Problem.ts";
import { HostName, Line, WebAddress } from "./Text.ts";

/** A service that counts visits. wsctl writes its script from what identifies the site there. */
export const Statistics = Schema.Union([
  Schema.TaggedStruct("Google", {
    measurementId: Schema.String.check(Schema.isPattern(/^G-[A-Z0-9]{4,16}$/, expects("measurement_id"))),
  }),
  Schema.TaggedStruct("Matomo", { url: WebAddress, site: Schema.Int.check(Schema.isGreaterThan(0)) }),
  Schema.TaggedStruct("Plausible", { url: WebAddress, domain: HostName }),
]);
export type Statistics = typeof Statistics.Type;

export const StatisticsService = Schema.Literals(["Google", "Matomo", "Plausible"]);
export type StatisticsService = typeof StatisticsService.Type;

/** The names by which visitors know them. */
export const nameOfStatistics: Readonly<Record<StatisticsService, string>> = {
  Google: "Google Analytics",
  Matomo: "Matomo",
  Plausible: "Plausible",
};

/** A host that a script loads from or talks to. `*.example.com` stands for every host below `example.com`. */
const ScriptHost = Schema.String.check(
  Schema.isMaxLength(253),
  Schema.isPattern(/^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/, expects("host")),
);

/** What a maker gives to put into pages, without the element around it. */
const ScriptCode = Schema.String.check(
  Schema.isMaxLength(20_000),
  Schema.makeFilter((code) => !/<\/?script/i.test(code), expects("script")),
);

/** A script of another maker, such as that of a chat. It runs on the pages for customers as if wsctl had written it. */
export const OwnScript = Schema.Struct({
  /** What visitors know it by, if they are asked. */
  name: Line,
  code: ScriptCode,
  hosts: Schema.Array(ScriptHost).check(Schema.isMaxLength(20)),
  /** Whether it runs only once a visitor has agreed. */
  asks: Schema.Boolean,
  /** Whether it writes styles into the page, which nothing else may. */
  styles: Schema.Boolean,
  /** Whether it learns who is signed in, such as a chat that greets them by name. */
  identifies: Schema.Boolean,
});
export type OwnScript = typeof OwnScript.Type;

/** What a page for customers runs of other makers. A script that asks runs only once the visitor has agreed. */
export const OthersView = Schema.Struct({
  scripts: Schema.Array(
    Schema.Struct({
      src: Schema.String,
      name: Schema.String,
      asks: Schema.Boolean,
      /** Whether it counts visits, and so learns of paid orders. */
      counts: Schema.Boolean,
      identifies: Schema.Boolean,
    }),
  ),
});
export type OthersView = typeof OthersView.Type;

/** A paid order as statistics learn of it: what was bought and for how much, and nothing about who bought it. */
export const PaidOrder = Schema.Struct({
  number: Schema.String,
  value: Schema.String,
  currency: Schema.String,
  items: Schema.Array(
    Schema.Struct({ id: Schema.String, name: Schema.String, category: Schema.String, price: Schema.String }),
  ),
});
export type PaidOrder = typeof PaidOrder.Type;
