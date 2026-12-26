/**
 * The accounts of a server beside the services that are set up there. What
 * only the server has becomes a service, what only wsctl has ends, and where
 * the two differ, staff choose which of them is right: then the service takes
 * over what its account says, or the panel is told what the service says.
 *
 * Whatever staff choose, the server is asked again, so that nothing is done
 * that the server does not say now.
 */
import { Array, Effect, HashMap, Match, Number, Option, pipe, Predicate, Record, Result, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import {
  type Compared,
  type Comparison,
  type Difference,
  type DifferenceKind,
  type FirstDue,
  KnownAccount,
  type LostService,
  type PanelAccount,
  PanelKind,
  type PlannedTakeover,
  type PlanTakeover,
  type Settled,
  type Settlement,
  type Settling,
  type StrayAccount,
  type Takeover,
  type TakeoverResult,
} from "#domain/Comparison";
import type { Consequence, Consequences } from "#domain/Consequences";
import * as Cycle from "#domain/Cycle";
import { agree } from "#domain/Discount";
import { Refused } from "#domain/Errors";
import type { CustomerId, ProductGroupId, ProductId, ServerId, ServiceId } from "#domain/Ids";
import { type PanelName, planNamed } from "#domain/Modules";
import { renewedAs } from "#domain/Settings";
import { Email } from "#domain/Text";
import type { AccountEntry, Entries } from "#domain/Unentered";
import { isLiveService, OpenServiceStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { foretold } from "./Consequences.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { alignPlan, askAccounts, mailCustomer, provision } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import { isReached, proof } from "./Logins.ts";
import * as Modules from "./Modules.ts";
import type { Listed } from "./modules/Panel.ts";
import { Account, asked, auditAccount, first, inquiry, known, Office, operation, withAccount } from "./Operation.ts";
import * as PanelChoices from "./PanelChoices.ts";
import * as PanelPackages from "./PanelPackages.ts";
import { panelOf } from "./plugins/Registry.ts";
import * as Pricing from "./Pricing.ts";
import * as ProductGroups from "./ProductGroups.ts";
import * as Products from "./Products.ts";
import * as Provisioning from "./Provisioning.ts";
import { itemName, ofName, ofProduct } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";
import * as ServerServices from "./ServerServices.ts";
import * as Services from "./Services.ts";
import * as Trials from "./Trials.ts";

/** What the server and its services are, as far as they are compared. */
const recordsOf = Effect.fnUntraced(function* (id: ServerId) {
  const { read } = yield* Database;
  const server = yield* asked(read.query.servers.findFirst({ where: { id } }));
  const services = yield* read.query.services.findMany({
    where: { serverId: id, status: { in: [...OpenServiceStatus.literals] } },
    columns: {
      id: true,
      customerId: true,
      productId: true,
      custom: true,
      domain: true,
      username: true,
      ip: true,
      status: true,
      registeredOn: true,
      choices: true,
      packageName: true,
      moduleData: true,
    },
    with: {
      product: { columns: { ...ofProduct.columns, moduleSettings: true } },
      customer: ofName,
    },
    orderBy: { id: "asc" },
  });
  const { plan: key } = (yield* panelOf(server.module)).nature;
  const chosen = yield* read.query.optionValues.findMany({
    where: { id: { in: Array.flatMap(services, ({ choices }) => Array.map(choices, Struct.get("value"))) } },
    columns: { id: true, moduleValue: true },
    with: { option: { columns: { moduleKey: true } } },
  });
  const products = yield* read.query.products.findMany({
    where: { module: server.module },
    columns: { ...ofProduct.columns, moduleSettings: true, payType: true },
    with: { prices: { columns: { cycle: true } } },
    orderBy: { position: "asc", id: "asc" },
  });
  const planOf = ({ choices, packageName, product }: (typeof services)[number]): string =>
    pipe(
      chosen,
      Array.findFirst(
        ({ id: value, option }) => option.moduleKey === key && Array.some(choices, (choice) => choice.value === value),
      ),
      Option.map(Struct.get("moduleValue")),
      Option.getOrUndefined,
      (named) => PanelChoices.packageFor(key, { packageName }, named, product),
    );
  return {
    server,
    services: Array.map(services, (service) => ({ ...service, plan: planOf(service) })),
    products: Array.map(products, (product) => ({
      ...product,
      plan: PanelPackages.packageOf(key, product.moduleSettings),
    })),
  };
});

type Records = Effect.Success<ReturnType<typeof recordsOf>>;
type Kept = Records["services"][number];

/** The ways in which an account and a service are the same, the surest first. */
const ways: ReadonlyArray<(account: Listed, service: Kept) => boolean> = [
  ({ data }, { moduleData }) =>
    !Record.isEmptyRecord(data) && Record.every(data, (value, key) => moduleData[key] === value),
  ({ username }, service) => username !== "" && username === service.username,
  ({ domain }, service) => domain !== null && domain === service.domain,
];

interface Pairing {
  readonly pairs: ReadonlyArray<readonly [Listed, Kept]>;
  readonly accounts: ReadonlyArray<Listed>;
  readonly services: ReadonlyArray<Kept>;
}

/** Each account with the service that has it, and what is left on either side. */
export const pair = (accounts: ReadonlyArray<Listed>, services: ReadonlyArray<Kept>): Pairing =>
  Array.reduce(ways, { pairs: [], accounts, services } satisfies Pairing, (before: Pairing, isSame) =>
    Array.reduce(
      before.accounts,
      { pairs: before.pairs, accounts: [], services: before.services },
      (pairing: Pairing, account) =>
        Option.match(
          Array.findFirst(pairing.services, (service) => isSame(account, service)),
          {
            onNone: () => ({ ...pairing, accounts: [...pairing.accounts, account] }),
            onSome: (service) => ({
              ...pairing,
              pairs: [...pairing.pairs, [account, service] as const],
              services: Array.filter(pairing.services, (other) => other !== service),
            }),
          },
        ),
    ),
  );

/** What an account is called in lists. */
const nameOf = ({ domain, username }: PanelAccount) => domain ?? username;

const statusOf = ({ suspended }: Pick<PanelAccount, "suspended">) => (suspended ? "suspended" : "active");

/** What a service says differently from its account. A service that is still being set up says nothing yet. */
const differencesOf = (
  account: Listed,
  service: Kept,
  { server, products }: Pick<Records, "products" | "server">,
): ReadonlyArray<Difference> => {
  if (!isLiveService(service.status)) return [];
  const here = service.ip === "" ? server.ip : service.ip;
  const product = Array.findFirst(products, ({ plan }) => plan === account.plan);
  return Array.getSomes([
    Option.liftPredicate(
      { _tag: "Domain", here: service.domain, there: account.domain },
      (difference): difference is Extract<Difference, { _tag: "Domain" }> =>
        Predicate.isNotNull(difference.there) && difference.there !== difference.here,
    ),
    Option.liftPredicate(
      { _tag: "Username", here: service.username, there: account.username } as const,
      ({ there }) => there !== "" && there !== service.username,
    ),
    Option.liftPredicate(
      { _tag: "Address", here, there: account.ip } as const,
      ({ there }) => there !== "" && here !== "" && there !== here,
    ),
    Option.liftPredicate(
      {
        _tag: "Plan",
        here: service.plan,
        there: account.plan,
        product: Option.getOrNull(Option.map(product, Struct.pick(["id", "name"]))),
      } as const,
      ({ there }) => there !== "" && there !== service.plan,
    ),
    Option.liftPredicate(
      { _tag: "Status", here: service.status, there: statusOf(account) } as const,
      ({ there }) => there !== service.status,
    ),
    pipe(
      Option.fromNullishOr(account.since),
      // An account is made after its service, unless the service was entered for it later.
      Option.filter((since) => CalendarDate.isBefore(since, service.registeredOn)),
      Option.map((there) => ({ _tag: "Since", here: service.registeredOn, there }) as const),
    ),
  ]);
};

/** Who has the account, by the address that the panel knows, or else one that every domain has. */
const addressOf = ({ domain, email }: PanelAccount): Email | null =>
  email ?? (domain === null ? null : Email.make(`postmaster@${domain}`));

const customersOf = Effect.fnUntraced(function* (accounts: ReadonlyArray<PanelAccount>) {
  const { read } = yield* Database;
  const addresses = Array.filter(Array.map(accounts, addressOf), Predicate.isNotNull);
  const found = yield* read.query.customers.findMany({
    where: { email: { in: [...addresses] } },
    columns: { ...ofName.columns, email: true },
    with: { ...ofName.with, owner: proof },
  });
  return HashMap.fromIterable(
    pipe(
      found,
      Array.filter(({ email, owner }) => isReached(email, owner)),
      Array.map((customer) => [customer.email, Struct.omit(customer, ["email", "owner"])] as const),
    ),
  );
});

/** What the server has besides its services, and where it says something else. */
const compare = Effect.fnUntraced(function* (records: Records, accounts: ReadonlyArray<Listed>) {
  const { read } = yield* Database;
  const { products, services } = records;
  const pairing = pair(accounts, services);
  const ours = pipe(
    pairing.accounts,
    Array.filter(({ reseller }) => reseller === null),
    Array.sortWith(nameOf, String.Order),
  );
  const resold = pairing.accounts.length - ours.length;
  const customers = yield* customersOf(ours);
  const stray = Array.map(ours, (account): StrayAccount => {
    const address = addressOf(account);
    return {
      account: Struct.omit(account, ["data"]),
      address,
      customer: pipe(
        Option.fromNullishOr(address),
        Option.flatMap((email) => HashMap.get(customers, email)),
        Option.getOrNull,
      ),
    };
  });
  const lost = Array.flatMap(pairing.services, (service): ReadonlyArray<Omit<LostService, "monthly">> =>
    isLiveService(service.status)
      ? [
          {
            service: { id: service.id, product: itemName(service), domain: service.domain },
            customer: service.customer,
            username: service.username,
            status: service.status,
          },
        ]
      : [],
  );
  const incomes = yield* ServerServices.incomesOf(Array.map(lost, ({ service }) => service.id));
  const pairs = Array.sortWith(pairing.pairs, ([account]) => nameOf(account), String.Order);
  const compared = Array.map(pairs, ([account, service]) => ({
    service: { id: service.id, product: itemName(service), domain: service.domain },
    customer: service.customer,
    username: service.username,
    differences: differencesOf(account, service, records),
  }));
  const [different, agreeing] = Array.partition(compared, (one) =>
    Array.isReadonlyArrayNonEmpty(one.differences)
      ? Result.succeed(one)
      : Result.fail(Struct.omit(one, ["differences"])),
  );
  const plans = pipe(
    Array.groupBy(ours, Struct.get("plan")),
    Record.toEntries,
    Array.sortWith(([name]) => name, String.Order),
    Array.map(([name, same]) => ({
      name,
      accounts: same.length,
      productId: Option.getOrNull(
        Option.map(
          Array.findFirst(products, ({ plan }) => plan !== "" && plan === name),
          Struct.get("id"),
        ),
      ),
    })),
  );
  return {
    _tag: "Compared",
    server: Struct.pick(records.server, ["name", "module", "hostname"]),
    at: (yield* Office).now,
    accounts: accounts.length - resold,
    stray,
    plans,
    lost: Array.map(lost, (one) => ({ ...one, monthly: Option.getOrNull(HashMap.get(incomes, one.service.id)) })),
    different,
    agreeing,
    resold,
    products: Array.map(products, ({ id, name, payType, prices }) => ({
      id,
      name,
      cycles: payType === "recurring" ? Array.dedupe(Array.map(prices, Struct.get("cycle"))) : [payType],
    })),
    groups: yield* read.query.productGroups.findMany({
      columns: { id: true, name: true },
      orderBy: { position: "asc", id: "asc" },
    }),
    currency: yield* Effect.map(Currencies.standard, Struct.pick(["code", "decimals"])),
  } satisfies Compared;
});

/** The accounts of a server. Those of trials are no customer's, and end by themselves. */
const accountsOf = Effect.fnUntraced(function* (id: ServerId) {
  const accounts = yield* Provisioning.accounts(id);
  const tried = yield* inquiry(Trials.accountsAt(id));
  return Array.filter(accounts, ({ username }) => !Array.contains(tried, username));
});

/** What a server has besides its services, and where the two differ. */
export const view = Effect.fn("Comparison.view")(function* (id: ServerId) {
  return yield* accountsOf(id).pipe(
    Effect.flatMap((accounts) => inquiry(Effect.flatMap(recordsOf(id), (records) => compare(records, accounts)))),
    Effect.catchTag("ModuleError", (failure) =>
      Effect.map(
        inquiry(Effect.map(recordsOf(id), ({ server }) => Struct.pick(server, ["name", "module", "hostname"]))),
        (server): Comparison => ({ _tag: "Unanswered", server, trouble: Provisioning.troubleOf(failure) }),
      ),
    ),
  );
});

const knownOf = (
  id: ServiceId,
  { products, server, services }: Records,
  accounts: ReadonlyArray<Listed>,
): KnownAccount =>
  Option.match(
    // All services take part, so that an account of another one is never taken for this one's.
    Array.findFirst(pair(accounts, services).pairs, ([, service]) => service.id === id),
    {
      onNone: () => ({ _tag: "Missing" }),
      onSome: ([account, service]) => ({
        _tag: "Found",
        ...Struct.pick(account, ["domain", "ip", "plan", "username"]),
        isServerIp: account.ip === server.ip,
        product: pipe(
          products,
          // An option of the service can say which plan it has, whatever that of its product is.
          Array.findFirst(({ id: productId, plan }) =>
            service.plan === account.plan ? productId === service.productId : plan !== "" && plan === account.plan,
          ),
          Option.map(Struct.pick(["id", "name"])),
          Option.getOrNull,
        ),
        status: statusOf(account),
      }),
    },
  );

/** What the panel of a service has as its account. */
export const accountOf = Effect.fn("Comparison.accountOf")(function* (id: ServiceId) {
  const { serverId } = yield* inquiry(
    Database.use(({ read }) => asked(read.query.services.findFirst({ where: { id }, columns: { serverId: true } }))),
  );
  if (serverId === null || !(yield* Provisioning.listsAccounts(serverId)))
    return KnownAccount.make({ _tag: "Unlisted" });
  return yield* accountsOf(serverId).pipe(
    Effect.flatMap((accounts) => inquiry(Effect.map(recordsOf(serverId), (records) => knownOf(id, records, accounts)))),
    Effect.catchTag("ModuleError", (failure) =>
      Effect.succeed<KnownAccount>({ _tag: "Unanswered", trouble: Provisioning.troubleOf(failure) }),
    ),
  );
});

/**
 * Asks the server, and compares what it says with the records as they are then, while nobody else does. What still
 * differs afterwards is counted anew.
 */
const anew = <A, E, R>(
  id: ServerId,
  act: (records: Records, accounts: ReadonlyArray<Listed>) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const accounts = yield* accountsOf(id);
    const records = yield* inquiry(recordsOf(id));
    const done = yield* act(records, accounts);
    yield* operation(askAccounts(id));
    return done;
  }).pipe(exclusively(`server:${id}`));

/** The first day that is not paid for, of something billed in a cycle that began on a day. */
const dueOf = (
  cycle: Cycle.Cycle,
  since: CalendarDate.CalendarDate,
  due: FirstDue,
  today: CalendarDate.CalendarDate,
) => {
  if (!Cycle.isRecurring(cycle)) return null;
  if (due._tag === "Day") return due.day;
  const months = Cycle.monthsOf(cycle);
  const anchor = CalendarDate.dayOfMonth(since);
  const cycles = Array.range(1, Math.ceil(CalendarDate.daysUntil(since, today) / 28 / months) + 1);
  return pipe(
    Array.map(cycles, (count) => CalendarDate.addMonths(since, count * months, anchor)),
    Array.findFirst((day) => CalendarDate.isAfter(day, today)),
    Option.getOrElse(() => CalendarDate.addMonths(today, months, anchor)),
  );
};

/** The group that new products of a server belong to. */
const groupFor = Effect.fnUntraced(function* (chosen: ProductGroupId | null, name: string) {
  if (Predicate.isNotNull(chosen)) return chosen;
  const { settings } = yield* Office;
  return yield* ProductGroups.addNamed({ [settings.language]: name }, { hidden: true });
});

/** A product for the accounts of a plan, which only staff give to customers. */
const productFor = Effect.fnUntraced(function* (
  module: PanelName,
  { cycle, plan, price }: PlanTakeover,
  groupId: ProductGroupId,
) {
  const { settings } = yield* Office;
  const { fields, name, nature } = yield* panelOf(module);
  const named = planNamed({ fields, name, plan: nature.plan }, plan);
  return yield* Products.addPlain({
    groupId,
    name: { [settings.language]: plan },
    kind: "hosting",
    delivery: named === null ? { _tag: "Staff" } : { _tag: "Account", plan: named, serverGroup: "" },
    requireDomain: false,
    status: "unlisted",
    payment: yield* Products.plainPayment(cycle, price),
  });
});

/** The customer of an account: the one that staff chose, or whose address it has, or a new one. */
const ownerFor = Effect.fnUntraced(function* (
  account: PanelAccount,
  { customerId, invites }: Pick<Takeover, "customerId" | "invites">,
) {
  if (customerId !== null) return { customerId, isNew: false };
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const email = addressOf(account);
  if (email === null) return yield* refuse("address_unknown");
  const found = yield* read.query.customers.findMany({
    where: { email },
    columns: { id: true, email: true },
    with: { owner: proof },
    orderBy: { id: "asc" },
  });
  const customer = Array.findFirst(found, ({ owner }) => isReached(email, owner));
  if (Option.isSome(customer)) return { customerId: customer.value.id, isNew: false };
  const { code } = yield* Currencies.standard;
  const added = yield* Accounts.create(
    {
      name: account.name || account.company || account.domain || account.username,
      company: account.company,
      address: null,
      phone: null,
      taxId: "",
      language: settings.language,
      timeZone: null,
      marketing: "none",
      email,
      currency: code,
    },
    invites,
  );
  return { customerId: added, isNew: true };
});

/** The service of an account, for its customer. */
const enter = Effect.fnUntraced(function* (
  serverId: ServerId,
  account: Listed,
  productId: ProductId,
  {
    cycle,
    due,
    price = null,
  }: {
    readonly cycle: Cycle.Cycle;
    readonly due: FirstDue;
    /** What staff have agreed with the customer. Without it the service costs what the price list says. */
    readonly price?: Amount.Amount | null;
  },
) {
  const { today } = yield* Office;
  const { customer } = yield* Account;
  if (customer.status === "closed") return yield* refuse("account_closed");
  const product = yield* known(Pricing.findProduct(productId, customer.currency));
  const buyer = yield* Pricing.buyerOf(customer);
  const listed = yield* Pricing.list(product, buyer, { choices: [], cycle, quantity: 1 });
  const since = account.since ?? today;
  const nextDue = dueOf(listed.cycle, since, due, today);
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.services)
        .values({
          customerId: customer.id,
          productId,
          serverId,
          status: statusOf(account),
          suspension: account.suspended ? { _tag: "Staff", note: "" } : null,
          suspendedOn: account.suspended ? today : null,
          domain: account.domain,
          username: account.username,
          ip: account.ip,
          cycle: listed.cycle,
          firstAmount: Amount.zero,
          recurringAmount: agree(Cycle.isRecurring(listed.cycle) ? (price ?? listed.fees.price) : Amount.zero),
          anchorDay: CalendarDate.dayOfMonth(nextDue ?? since),
          registeredOn: since,
          nextDue,
          nextInvoice: nextDue,
          choices: listed.choices,
          moduleData: account.data,
        })
        .returning({ id: tables.services.id }),
    ),
  );
  const service = yield* Services.serviceFrom(id);
  yield* auditAccount({ _tag: "ServiceTakenOver", ...(yield* Services.reference(service)) });
  return id;
});

/** What became of an account that is not a service now. */
type Left = TakeoverResult["left"][number];

const leftBy = (account: string, { detail, rule }: Refused): Left => ({
  account,
  rule,
  ...(detail === undefined ? {} : { detail }),
});

/** An account that is a service now. */
interface Taken {
  readonly serviceId: ServiceId;
  readonly customerId: CustomerId;
  readonly isNew: boolean;
}

/**
 * Makes services of chosen accounts that only the server has. Each of them on its own: what one lacks leaves the
 * others.
 */
const enterAll = Effect.fnUntraced(function* (
  { server, services }: Records,
  accounts: ReadonlyArray<Listed>,
  { customerId, due, groupId, invites, plans }: Takeover,
) {
  const stray = Array.filter(pair(accounts, services).accounts, ({ reseller }) => reseller === null);
  // An account is taken over with the plan under which staff saw it, unless it has changed since.
  const chosen = Array.flatMap(plans, (plan) =>
    Array.map(plan.accounts, (accountId) => ({
      accountId,
      plan,
      account: Array.findFirst(stray, (account) => account.id === accountId && account.plan === plan.plan),
    })),
  );
  const unmade = Array.filter(
    plans,
    ({ plan, productId }) =>
      productId === null && Array.some(chosen, (one) => one.plan.plan === plan && Option.isSome(one.account)),
  );
  const made = Array.isReadonlyArrayEmpty(unmade)
    ? []
    : yield* operation(
        Effect.gen(function* () {
          const group = yield* groupFor(groupId, server.name);
          return yield* Effect.forEach(unmade, (plan) =>
            Effect.map(productFor(server.module, plan, group), (productId) => [plan.plan, productId] as const),
          );
        }),
      );
  const productOf = ({ plan, productId }: PlanTakeover) =>
    productId ??
    Option.getOrNull(
      Option.map(
        Array.findFirst(made, ([name]) => name === plan),
        ([, product]) => product,
      ),
    );
  const entered = yield* Effect.forEach(chosen, ({ account, accountId, plan }) => {
    const productId = productOf(plan);
    return Option.isNone(account) || productId === null
      ? Effect.succeed(Result.fail(leftBy(accountId, new Refused({ rule: "reference_missing" }))))
      : operation(
          Effect.gen(function* () {
            const owner = yield* ownerFor(account.value, { customerId, invites });
            const service = enter(server.id, account.value, productId, { cycle: plan.cycle, due });
            return { ...owner, serviceId: yield* withAccount(owner.customerId)(service) } satisfies Taken;
          }),
        ).pipe(
          Effect.map(Result.succeed),
          Effect.catchTag("Refused", (refused) => Effect.succeed(Result.fail(leftBy(nameOf(account.value), refused)))),
        );
  });
  return { taken: Array.getSuccesses(entered), left: Array.getFailures(entered) };
});

export const takeOver = Effect.fn("Comparison.takeOver")(function* (id: ServerId, takeover: Takeover) {
  const { left, taken } = yield* anew(id, (records, accounts) => enterAll(records, accounts, takeover));
  return { taken: taken.length, left } satisfies TakeoverResult;
});

/** Who becomes a customer with the accounts, and when each service is billed for the first time. */
/**
 * Makes a service of each account that staff have chosen, with a customer, a product, a day and a price of its own.
 * Answers for each whether it is one now, or why it is none.
 */
export const enterChosen = Effect.fn("Comparison.enterChosen")(function* (
  id: ServerId,
  entries: ReadonlyArray<AccountEntry>,
  { isAligned, isMailed }: Pick<Entries, "isAligned" | "isMailed">,
) {
  return yield* anew(id, ({ server, services }, accounts) => {
    const stray = Array.filter(pair(accounts, services).accounts, ({ reseller }) => reseller === null);
    return Effect.forEach(entries, ({ account: accountId, customerId, cycle, nextDue, price, productId }) =>
      Option.match(
        Array.findFirst(stray, (account) => account.id === accountId),
        {
          onNone: () => Effect.succeedSome(new Refused({ rule: "reference_missing" })),
          onSome: (account) =>
            operation(
              withAccount(customerId)(
                Effect.gen(function* () {
                  const due: FirstDue = nextDue === null ? { _tag: "Anniversary" } : { _tag: "Day", day: nextDue };
                  const serviceId = yield* enter(server.id, account, productId, { cycle, due, price });
                  if (isAligned) yield* alignments.Plan(serviceId);
                  if (isMailed) yield* mailCustomer(customerId, { _tag: "ServiceWelcome", serviceId });
                }),
              ),
            ).pipe(
              Effect.as(Option.none<Refused>()),
              Effect.catchTags({
                Refused: (refused) => Effect.succeedSome(refused),
                NotFound: () => Effect.succeedSome(new Refused({ rule: "reference_missing" })),
              }),
            ),
        },
      ),
    );
  });
});

const consequencesOf = Effect.fnUntraced(function* (taken: ReadonlyArray<Taken>) {
  const found = yield* Effect.forEach(taken, ({ customerId, isNew, serviceId }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const { customer } = yield* Account;
        const { services } = yield* Renewals.upcoming;
        const invoicedOn = yield* Renewals.invoicedOn;
        const added: Consequences = isNew ? [{ _tag: "Customer", ...Struct.pick(customer, ["name", "email"]) }] : [];
        const billed = pipe(
          services,
          Array.filter(({ id, price }) => id === serviceId && price.amount > 0),
          Array.map(({ begins, cycle, price, ...service }): Consequence => ({
            _tag: "Renewal",
            service: Struct.pick(service, ["id", "product", "domain"]),
            day: invoicedOn(renewedAs(cycle), begins),
            of: price,
          })),
        );
        return [...added, ...billed];
      }),
    ),
  );
  return Array.flatten(found);
});

/** What a takeover brings with it. If none of the accounts can be taken over, it is refused as the first of them is. */
export const foresee = Effect.fn("Comparison.foresee")(function* (
  id: ServerId,
  { accounts, ...takeover }: PlannedTakeover,
) {
  const records = yield* inquiry(recordsOf(id));
  const listed = Array.map(accounts, (account): Listed => ({ ...account, data: {} }));
  return yield* foretold(
    [],
    Effect.gen(function* () {
      const { left, taken } = yield* enterAll(records, listed, takeover);
      const [refused] = left;
      if (Array.isReadonlyArrayEmpty(taken) && refused !== undefined)
        return yield* new Refused(Struct.omit(refused, ["account"]));
      return yield* consequencesOf(taken);
    }),
  );
});

type Corrected = Partial<Services.Service>;

/** What a service takes over of a difference. Its plan comes with a product, which a service has. */
const correctionOf = (difference: Difference): Option.Option<Corrected> =>
  Match.valueTags(difference, {
    Domain: ({ there }) => Option.some<Corrected>({ domain: there }),
    Username: ({ there }) => Option.some<Corrected>({ username: there }),
    Address: ({ there }) => Option.some<Corrected>({ ip: there }),
    // The options of another product are no choices of this one.
    Plan: ({ product }) =>
      Option.map(Option.fromNullishOr(product), ({ id }): Corrected => ({ productId: id, choices: [] })),
    Status: ({ there }) =>
      Option.some<Corrected>(
        there === "suspended" ? { status: there, suspension: { _tag: "Staff", note: "" } } : { status: there },
      ),
    Since: ({ there }) => Option.some<Corrected>({ registeredOn: there }),
  });

/** What the server says is written down at the service. Answers for how many differences. */
const correct = Effect.fnUntraced(function* (service: Kept, differences: ReadonlyArray<Difference>) {
  const values = Array.getSomes(Array.map(differences, correctionOf));
  if (Array.isReadonlyArrayEmpty(values)) return 0;
  yield* Services.update(
    service.id,
    Array.reduce(values, {}, (all, one) => ({ ...all, ...one })),
  );
  yield* auditAccount({
    _tag: "ServiceCorrected",
    ...(yield* Services.reference(yield* Services.serviceFrom(service.id))),
  });
  return values.length;
});

/** The work that has the panel give an account what its service says. */
const alignments = {
  Plan: alignPlan,
  Status: (serviceId: ServiceId) => provision(serviceId, "alignStatus"),
} satisfies Record<PanelKind, unknown>;

/** Settles what staff chose of a service and its account, of which they may have seen more than there is now. */
const settlePair = Effect.fnUntraced(function* (
  [account, service]: readonly [Listed, Kept],
  records: Records,
  chosen: ReadonlyArray<Settlement>,
) {
  const differences = differencesOf(account, service, records);
  const isOn = (side: "Here" | "There") => (kind: DifferenceKind) =>
    Array.some(chosen, (one) => one._tag === side && one.kind === kind);
  const [here, there] = [isOn("Here"), isOn("There")];
  const corrected = yield* correct(
    service,
    Array.filter(differences, ({ _tag }) => here(_tag)),
  );
  const told = Array.filter(
    PanelKind.literals,
    (kind) => there(kind) && Array.some(differences, ({ _tag }) => _tag === kind),
  );
  yield* Effect.forEach(told, (kind) => alignments[kind](service.id), { discard: true });
  return { here: corrected, there: told.length } satisfies Settled;
});

/** Ends the record of a service whose account the server does not have. Nothing is asked of the server. */
const endLost = Effect.fnUntraced(function* (service: Kept) {
  const found = yield* Services.serviceFrom(service.id);
  yield* Services.ended(found);
  yield* auditAccount({ _tag: "ServiceLost", ...(yield* Services.reference(found)) });
  return { here: 1, there: 0 } satisfies Settled;
});

/** Settles chosen differences, those of each service at once. */
export const settle = Effect.fn("Comparison.settle")(function* (id: ServerId, { settlements }: Settling) {
  const chosenOf = ({ id: serviceId }: Kept) => Array.filter(settlements, (one) => one.serviceId === serviceId);
  const settled = yield* anew(id, (records, accounts) =>
    Effect.gen(function* () {
      const { pairs, services } = pair(accounts, records.services);
      const lost = Array.filter(
        services,
        (service) => isLiveService(service.status) && Array.some(chosenOf(service), ({ _tag }) => _tag === "End"),
      );
      const ended = yield* Effect.forEach(lost, (service) =>
        operation(withAccount(service.customerId)(endLost(service))),
      );
      const changed = Array.filter(pairs, ([, service]) => Array.isReadonlyArrayNonEmpty(chosenOf(service)));
      const agreed = yield* Effect.forEach(changed, (both) =>
        operation(withAccount(both[1].customerId)(settlePair(both, records, chosenOf(both[1])))),
      );
      return [...ended, ...agreed];
    }),
  );
  const sum = (side: "here" | "there") => Number.sumAll(Array.map(settled, Struct.get(side)));
  return { here: sum("here"), there: sum("there") } satisfies Settled;
});

/** How many differences there are: whatever one side says otherwise, and what only one of them has. */
export const countOf = ({ different, lost, stray }: Compared): number =>
  stray.length + lost.length + Number.sumAll(Array.map(different, ({ differences }) => differences.length));

/**
 * Looks at the accounts of a server and keeps what was found, so that the list of servers can say it, and what its
 * packages hold, so that the store can.
 */
export const check = Effect.fn("Comparison.check")(function* (id: ServerId) {
  // Not every panel tells both.
  const packages = yield* Provisioning.packages(id).pipe(
    Effect.asSome,
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  const accounts = yield* accountsOf(id).pipe(
    Effect.asSome,
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      if (Option.isSome(packages)) yield* PanelPackages.keep(id, packages.value);
      if (Option.isNone(accounts)) return;
      const compared = yield* compare(yield* recordsOf(id), accounts.value);
      const found = { at: compared.at, accounts: compared.accounts, differences: countOf(compared) };
      yield* writer
        .insert(tables.accountChecks)
        .values({ serverId: id, ...found })
        .onConflictDoUpdate({ target: tables.accountChecks.serverId, set: found });
    }),
  );
});

const serversWith = Effect.fnUntraced(function* (
  isMeant: (panel: Effect.Success<typeof Modules.panelList>[number]) => boolean,
) {
  const { read } = yield* Database;
  const panels = Array.filter(yield* Modules.panelList, (panel) => panel.enabled && isMeant(panel));
  const found = yield* read.query.servers.findMany({
    where: { module: { in: Array.map(panels, Struct.get("name")) } },
    columns: { id: true },
    orderBy: { id: "asc" },
  });
  return Array.map(found, Struct.get("id"));
});

/** The servers whose panels tell which accounts or packages they have. */
export const comparable = serversWith(({ lists, tellsPackages }) => lists || tellsPackages).pipe(
  Effect.withSpan("Comparison.comparable"),
);

/** The servers whose panels tell which accounts they have. */
export const listed = serversWith(({ lists }) => lists).pipe(Effect.withSpan("Comparison.listed"));
