/** The packages that an operator has set up at a panel, and the products that they become. */
import { Array, Schema, SchemaIssue, Struct } from "effect";

import { Price } from "./Amount.ts";
import { ServerId } from "./Ids.ts";
import { PanelName } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { Shelf } from "./Products.ts";
import { ProductName } from "./Reference.ts";
import { ServerTrouble } from "./Servers.ts";
import { CurrencyCode, HostName, Line } from "./Text.ts";

/** Null is as much as one wants. */
const Most = Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))));

/** What an account with a package may have. What the panel does not tell is left out. */
export const PackageLimits = Schema.Struct({
  /** In megabytes. */
  disk: Most,
  /** In megabytes a month. */
  traffic: Most,
  /** The first one among them. */
  websites: Most,
  mailboxes: Most,
  databases: Most,
});
export type PackageLimits = typeof PackageLimits.Type;

/** Nothing is known of one limit, and null is none. */
type Limit = number | null | undefined;

const smaller = (one: Limit, other: Limit): Limit =>
  one === undefined || other === undefined
    ? undefined
    : one === null
      ? other
      : other === null
        ? one
        : Math.min(one, other);

/** The least that a customer can get, where servers have different packages of one name. */
export const leastOf = ([first, ...others]: Array.NonEmptyReadonlyArray<PackageLimits>): PackageLimits =>
  Array.reduce(others, first, (one, other) => ({
    disk: smaller(one.disk, other.disk),
    traffic: smaller(one.traffic, other.traffic),
    websites: smaller(one.websites, other.websites),
    mailboxes: smaller(one.mailboxes, other.mailboxes),
    databases: smaller(one.databases, other.databases),
  }));

/** One of these limits. The products of a section can be compared by it. */
export const Measure = Schema.Literals(Struct.keys(PackageLimits.fields));
export type Measure = typeof Measure.Type;

/** A package as its panel has it. */
export const PanelPackage = Schema.Struct({ name: Schema.NonEmptyString, limits: PackageLimits });
export type PanelPackage = typeof PanelPackage.Type;

/** A server on which products can be set up, with what it last told of its packages. */
export const PackageServer = Schema.Struct({
  id: ServerId,
  name: Schema.String,
  module: PanelName,
  /** The group of servers that it is in, or an empty text. */
  groupName: Schema.String,
  /** How many services it has now, and how many it may have. */
  accounts: Schema.Int,
  maxAccounts: Schema.NullOr(Schema.Int),
  /** None if it has none, or has not been asked yet. */
  packages: Schema.Array(PanelPackage),
});
export type PackageServer = typeof PackageServer.Type;

/** The servers of a panel, which are asked for their packages. */
export const PackageReading = Schema.Struct({ panel: PanelName });

export const PackageView = Schema.Struct({
  ...PanelPackage.fields,
  /** How many accounts of the server have it, if the panel tells that. */
  accounts: Schema.NullOr(Schema.Int),
  /** The products that are set up with it already. */
  products: Schema.Array(ProductName),
});
export type PackageView = typeof PackageView.Type;

const server = Schema.Struct({ name: Schema.String, module: PanelName, hostname: HostName });

/** What a look at the packages of a server finds: these, or why the server did not tell. */
export const Packages = Schema.Union([
  Schema.TaggedStruct("Packages", { server, packages: Schema.Array(PackageView) }),
  Schema.TaggedStruct("Unanswered", { server, trouble: ServerTrouble }),
]);
export type Packages = typeof Packages.Type;

/** A package that becomes a product. */
export const PackageChoice = Schema.Struct({
  /** Its name at the panel. */
  package: Schema.NonEmptyString,
  /** What the product is called in the language of the operator. */
  name: Line,
  /** What it costs each month and each year. Without a price it is not offered in that cycle. */
  monthly: Schema.NullOr(Price),
  annually: Schema.NullOr(Price),
}).check(
  Schema.makeFilter(
    ({ annually, monthly }) =>
      monthly === null && annually === null
        ? { path: ["monthly"], issue: new SchemaIssue.MissingKey(undefined) }
        : undefined,
    { expected: "a price", problem: { _tag: "Missing" } },
  ),
);
export type PackageChoice = typeof PackageChoice.Type;

/** Makes a draft of a product of each of some packages. */
export const PackageImport = Schema.Struct({
  place: Shelf,
  /** The currency of the prices. In every other one a product costs as much by the exchange rate. */
  currency: CurrencyCode,
  packages: Schema.Array(PackageChoice).check(
    Schema.makeFilter(
      (packages: ReadonlyArray<{ readonly package: string }>) =>
        new Set(Array.map(packages, (one) => one.package)).size === packages.length,
      expects("unique"),
    ),
    Schema.makeFilter((packages: ReadonlyArray<unknown>) => packages.length > 0, {
      expected: "a package",
      problem: { _tag: "TooFew", least: 1 },
    }),
  ),
});
export type PackageImport = typeof PackageImport.Type;
