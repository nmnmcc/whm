/** The accounts of a server beside the services here: what differs, and what staff take over. */
import { Array, Schema, SchemaIssue, Struct } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { CustomerId, ProductGroupId, ProductId, ServiceId } from "./Ids.ts";
import { PanelName } from "./Modules.ts";
import { Currency, Money } from "./Money.ts";
import { expects } from "./Problem.ts";
import { CustomerName, ProductName, ServiceName } from "./Reference.ts";
import { ServerTrouble } from "./Servers.ts";
import { Refusal } from "./Several.ts";
import { Email, HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { LiveServiceStatus } from "./Vocabulary.ts";

/** An account as its panel knows it. What it does not tell is empty. */
export const PanelAccount = Schema.Struct({
  /** What tells it apart from all others of the server. */
  id: Schema.String,
  username: Schema.String,
  domain: Schema.NullOr(HostName),
  /** Who has it there. */
  name: Schema.String,
  company: Schema.String,
  email: Schema.NullOr(Email),
  /** The plan or package that it has there. */
  plan: Schema.String,
  ip: Schema.String,
  suspended: Schema.Boolean,
  /** The day on which it was made. */
  since: Schema.NullOr(CalendarDate),
  /** The reseller whose account it is. The customers of a reseller are none of the operator's. */
  reseller: Schema.NullOr(Schema.String),
});
export type PanelAccount = typeof PanelAccount.Type;

/** An account that no service here has, with the records that fit it. */
export const StrayAccount = Schema.Struct({
  account: PanelAccount,
  /** Whose it is: the address that the panel knows, or else postmaster at its domain. Without either, nobody's. */
  address: Schema.NullOr(Email),
  /** The customer with this address, if there is one. */
  customer: Schema.NullOr(CustomerName),
});
export type StrayAccount = typeof StrayAccount.Type;

/** A plan of accounts that no service here has. */
export const StrayPlan = Schema.Struct({
  name: Schema.String,
  accounts: Schema.Int,
  /** The product that is set up with it, if there is one. */
  productId: Schema.NullOr(ProductId),
});
export type StrayPlan = typeof StrayPlan.Type;

const compared = { service: ServiceName, customer: CustomerName, username: Schema.String };

/** A service whose account says the same. */
export const AgreeingService = Schema.Struct(compared);
export type AgreeingService = typeof AgreeingService.Type;

/** A service whose account the server does not have. */
export const LostService = Schema.Struct({
  ...compared,
  status: LiveServiceStatus,
  /** What is not billed any more once it ends, in a month. Nothing if it is not billed again and again. */
  monthly: Schema.NullOr(Money),
});
export type LostService = typeof LostService.Type;

/** What a service and its account do not agree about. */
export const Difference = Schema.TaggedUnion({
  Domain: { here: Schema.NullOr(HostName), there: HostName },
  Username: { here: Schema.String, there: Schema.String },
  Address: { here: Schema.String, there: Schema.String },
  /** Only a plan that a product is set up with can be taken over, as the service gets that product. */
  Plan: { here: Schema.String, there: Schema.String, product: Schema.NullOr(ProductName) },
  Status: { here: LiveServiceStatus, there: LiveServiceStatus },
  /** The account is older than the service says. */
  Since: { here: CalendarDate, there: CalendarDate },
});
export type Difference = typeof Difference.Type;

export const DifferenceKind = Schema.Literals(["Domain", "Username", "Address", "Plan", "Status", "Since"]);
export type DifferenceKind = typeof DifferenceKind.Type;

/**
 * What can be changed at the panel too, so that its account says what the service says. Of all else the server knows
 * better.
 */
export const PanelKind = DifferenceKind.pick(["Plan", "Status"]);
export type PanelKind = typeof PanelKind.Type;

export const DifferentService = Schema.Struct({ ...compared, differences: Schema.Array(Difference) });
export type DifferentService = typeof DifferentService.Type;

const ComparedServer = Schema.Struct({ name: Schema.String, module: PanelName, hostname: HostName });

/** The accounts of a server beside its services here. */
export const Compared = Schema.TaggedStruct("Compared", {
  server: ComparedServer,
  /** When the server was asked. */
  at: Schema.DateTimeUtc,
  /** How many accounts it has, without those of resellers. */
  accounts: Schema.Int,
  /** Accounts that only the server has, and their plans. */
  stray: Schema.Array(StrayAccount),
  plans: Schema.Array(StrayPlan),
  /** Services that only exist here. */
  lost: Schema.Array(LostService),
  different: Schema.Array(DifferentService),
  /** Services that agree with their accounts in everything. */
  agreeing: Schema.Array(AgreeingService),
  /** How many accounts of resellers no service here has. */
  resold: Schema.Int,
  /** What accounts can become: the products that the panel sets up, with the cycles in which they can be billed. */
  products: Schema.Array(Schema.Struct({ ...ProductName.fields, cycles: Schema.Array(Cycle) })),
  /** Where a new product can belong, and the currency of its price. */
  groups: Schema.Array(Schema.Struct({ id: ProductGroupId, name: TranslatedLine })),
  currency: Currency,
});
export type Compared = typeof Compared.Type;

/** What the panel of a service has as its account, found by the same signs as when a whole server is compared. */
export const KnownAccount = Schema.TaggedUnion({
  Found: {
    ...Struct.pick(PanelAccount.fields, ["domain", "ip", "plan", "username"]),
    /** Whether it has no address of its own, but that of the server. A service need not say so. */
    isServerIp: Schema.Boolean,
    /** The product that is set up with its plan: that of the service, if it is. */
    product: Schema.NullOr(ProductName),
    status: LiveServiceStatus,
  },
  /** The server has no such account. */
  Missing: {},
  /** The service has no server, or one whose panel does not list what it has. */
  Unlisted: {},
  Unanswered: { trouble: ServerTrouble },
});
export type KnownAccount = typeof KnownAccount.Type;

/** What a look at the accounts of a server finds: the comparison, or why the server did not tell. */
export const Comparison = Schema.Union([
  Compared,
  Schema.TaggedStruct("Unanswered", { server: ComparedServer, trouble: ServerTrouble }),
]);
export type Comparison = typeof Comparison.Type;

/** What becomes of the accounts with one plan. */
export const PlanTakeover = Schema.Struct({
  plan: Schema.String,
  /** The IDs of those of its accounts that become services. */
  accounts: Schema.UniqueArray(Schema.String),
  /** Their product. Without one a new one is made, which nobody sees in the store. */
  productId: Schema.NullOr(ProductId),
  cycle: Cycle,
  /** What a new product costs in that cycle, in the default currency. */
  price: Price,
}).check(
  // A new product gets the name of its plan, so there is none without one.
  Schema.makeFilter(
    ({ accounts, plan, productId }) =>
      productId === null && plan === "" && accounts.length > 0
        ? { path: ["productId"], issue: new SchemaIssue.MissingKey(undefined) }
        : undefined,
    { expected: "a product", problem: { _tag: "Missing" } },
  ),
);
export type PlanTakeover = typeof PlanTakeover.Type;

/** When the services are due that come from accounts. */
export const FirstDue = Schema.TaggedUnion({
  /** The day on which the account was made, in each of its cycles. */
  Anniversary: {},
  /** The same day for all. */
  Day: { day: CalendarDate },
});
export type FirstDue = typeof FirstDue.Type;

const takeover = {
  /** Whose the accounts become. Without a customer each belongs to whoever has its address, or else to a new one. */
  customerId: Schema.NullOr(CustomerId),
  plans: Schema.Array(PlanTakeover).check(
    Schema.makeFilter(
      (plans: ReadonlyArray<PlanTakeover>) => new Set(Array.map(plans, ({ plan }) => plan)).size === plans.length,
      expects("unique"),
    ),
    Schema.makeFilter(
      (plans: ReadonlyArray<PlanTakeover>) => Array.some(plans, ({ accounts }) => accounts.length > 0),
      {
        expected: "an account",
        problem: { _tag: "TooFew", least: 1 },
      },
    ),
  ),
  /** Where new products belong. Without one there is a new group with the name of the server. */
  groupId: Schema.NullOr(ProductGroupId),
  due: FirstDue,
  /** Whether new customers get a mail with a link to choose a password. */
  invites: Schema.Boolean,
};

/** Makes services of accounts that only the server has. */
export const Takeover = Schema.Struct(takeover);
export type Takeover = typeof Takeover.Type;

/** A takeover with its accounts as staff see them, so that the server need not be asked before it is in earnest. */
export const PlannedTakeover = Schema.Struct({ ...takeover, accounts: Schema.Array(PanelAccount) });
export type PlannedTakeover = typeof PlannedTakeover.Type;

/** What came of it: accounts that could not be taken over stay as they are, and the others are services now. */
export const TakeoverResult = Schema.Struct({
  taken: Schema.Int,
  left: Schema.Array(Schema.Struct({ account: Schema.String, ...Refusal.fields })),
});
export type TakeoverResult = typeof TakeoverResult.Type;

/** What becomes of a difference. */
export const Settlement = Schema.TaggedUnion({
  /** The service says from now on what the server says. */
  Here: { serviceId: ServiceId, kind: DifferenceKind },
  /** The panel is told to give the account what the service says. */
  There: { serviceId: ServiceId, kind: PanelKind },
  /** A service whose account the server does not have ends. The server is asked for nothing. */
  End: { serviceId: ServiceId },
});
export type Settlement = typeof Settlement.Type;

/** Settles chosen differences, all at once. */
export const Settling = Schema.Struct({
  settlements: Schema.Array(Settlement).check(
    Schema.makeFilter((settlements: ReadonlyArray<Settlement>) => Array.isReadonlyArrayNonEmpty(settlements), {
      expected: "a choice",
      problem: { _tag: "TooFew", least: 1 },
    }),
    // A difference is settled on one side.
    Schema.makeFilter((settlements: ReadonlyArray<Settlement>) => {
      const subjects = Array.map(settlements, (one) => `${one.serviceId} ${one._tag === "End" ? "" : one.kind}`);
      return Array.dedupe(subjects).length === subjects.length;
    }, expects("unique")),
  ),
});
export type Settling = typeof Settling.Type;

/** What came of it. What the server did not say any more was left alone. */
export const Settled = Schema.Struct({
  /** How many differences are gone. */
  here: Schema.Int,
  /** How many changes are on their way to the panel. */
  there: Schema.Int,
});
export type Settled = typeof Settled.Type;

/** What the page lists: only what differs, only what agrees, or both. */
export const ComparisonView = Schema.Literals(["agreeing", "all"]);
export type ComparisonView = typeof ComparisonView.Type;
