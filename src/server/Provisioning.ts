/**
 * What is done to the account of a service at its panel.
 *
 * Each action has three steps. A transaction decides whether it is to be done
 * and writes down whatever a repeated attempt must find again, such as the
 * name of the account. Then the panel is asked. When it has confirmed, a
 * second transaction records what that means. So the records never claim what
 * the panel did not do, and an action that broke off can be done again.
 */
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { Array, Effect, Option, Order, pipe, Predicate, Record, Redacted, Schema, String, Struct } from "effect";

import { HandAction, type ServiceAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import { isPaying } from "#domain/Hold";
import type { CustomerId, ServerId, ServiceId } from "#domain/Ids";
import { type MachineAction, type PanelName, type Shortcut, shortcutsOf } from "#domain/Modules";
import type { Filling, ServerConnection, ServerTrouble } from "#domain/Servers";
import type { NewMailbox, PanelAbilities } from "#domain/Services";
import { Suspension } from "#domain/Suspension";
import { isLiveService, OpenServiceStatus } from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as HandWork from "./HandWork.ts";
import { mailCustomer, provision } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import { logged } from "./Modules.ts";
import { isRefusal, type ModuleError } from "./modules/ModuleError.ts";
import * as Panel from "./modules/Panel.ts";
import {
  Account,
  asked,
  audit,
  auditAccount,
  inquiry,
  known,
  ofAccount,
  Office,
  officeWording,
  operation,
  withAccount,
} from "./Operation.ts";
import * as PanelLinks from "./PanelLinks.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";
import * as Services from "./Services.ts";
import { termsOf } from "./Terms.ts";

/** A service and whose it is. One that belongs to someone else is not found. */
export interface Subject {
  readonly customerId: CustomerId;
  readonly id: ServiceId;
}

type Server = typeof tables.servers.$inferSelect;

/** What a driver learns of a server. */
const serverOf = Effect.fnUntraced(function* ({ secret, ...server }: Server) {
  const vault = yield* Vault;
  return {
    ...Struct.pick(server, ["hostname", "ip", "port", "verified", "username", "nameservers"]),
    secret: yield* vault.open("server", secret),
  } satisfies Panel.Server;
});

/** What was chosen, by the names under which the operator gives it to the module. */
const optionsOf = Effect.fnUntraced(function* (choices: Choices) {
  const { read } = yield* Database;
  const chosen = yield* read.query.optionValues.findMany({
    where: { id: { in: Array.map(choices, Struct.get("value")) } },
    with: { option: true },
  });
  return Record.fromEntries(
    Array.flatMap(choices, ({ value, quantity }) =>
      pipe(
        chosen,
        Array.filter(({ id, option }) => id === value && String.isNonEmpty(option.moduleKey)),
        Array.map(
          ({ moduleValue, option }) =>
            [option.moduleKey, option.kind === "quantity" ? `${quantity}` : moduleValue] as const,
        ),
      ),
    ),
  );
});

/**
 * A service as its panel has to know it. A service without a module or a
 * server is at no panel: there is nothing to do for it, or staff do it.
 */
const situationOf = Effect.fnUntraced(function* (service: Services.Service) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const vault = yield* Vault;
  const drivers = yield* Panel.Panels;
  const product = yield* known(read.query.products.findFirst({ where: { id: service.productId } }));
  const server = Predicate.isNull(service.serverId)
    ? undefined
    : yield* read.query.servers.findFirst({ where: { id: service.serverId } });
  const { module, moduleSettings } = product;
  if (server !== undefined && Predicate.isNotNull(module) && server.module !== module) {
    return yield* refuse("module_unavailable");
  }
  const account: Panel.Account = {
    id: service.id,
    owner: {
      ...Struct.pick(customer, ["name", "company", "email", "language"]),
      country: customer.address?.country ?? null,
    },
    domain: service.domain,
    username: service.username,
    password: Predicate.isNull(service.password) ? Redacted.make("") : yield* vault.open("service", service.password),
    options: yield* optionsOf(service.choices),
    data: service.moduleData,
  };
  const place =
    server === undefined || Predicate.isNull(module)
      ? undefined
      : { module, panel: yield* drivers[module].open(yield* serverOf(server), moduleSettings) };
  return { service, account, place, byHand: Predicate.isNull(module) };
});

interface Action<A, E1, R1, E2, R2> {
  readonly name: ServiceAction;
  /** Refuses what the state of the service does not allow, and prepares the rest. */
  readonly begin: (service: Services.Service) => Effect.Effect<unknown, E1, R1>;
  readonly ask: (panel: Panel.Panel, account: Panel.Account) => Effect.Effect<A, ModuleError>;
  /** What counts as the answer if the service is at no panel. */
  readonly otherwise: A;
  /** Records the answer. The service may have changed since the action began. */
  readonly record: (service: Services.Service, answer: A) => Effect.Effect<unknown, E2, R2>;
}

const isHandAction = Schema.is(HandAction);

const perform = <A, E1, R1, E2, R2>(
  { customerId, id }: Subject,
  { name, begin, ask, otherwise, record }: Action<A, E1, R1, E2, R2>,
) =>
  Effect.gen(function* () {
    const { account, byHand, place } = yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          yield* begin(yield* Services.serviceOf(id));
          return yield* situationOf(yield* Services.serviceFrom(id));
        }),
      ),
    );
    const answer =
      place === undefined
        ? otherwise
        : yield* ask(place.panel, account).pipe(
            logged(place.module, name, `${account.username} (${account.domain ?? id})`),
          );
    yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          const service = yield* Services.serviceFrom(id);
          yield* record(service, answer);
          if (byHand && isHandAction(name)) yield* HandWork.ask(service, name);
          yield* auditAccount({ _tag: "ServiceActed", ...(yield* Services.reference(service)), action: name });
        }),
      ),
    );
  }).pipe(exclusively(`service:${id}`), Effect.withSpan(`Provisioning.${name}`));

/**
 * A name for an account: what can be recognized of the domain, and a few
 * random characters, so that it meets no other account of the panel.
 */
const usernameFor = Effect.fnUntraced(function* (module: PanelName, domain: string | null) {
  const { [module]: driver } = yield* Panel.Panels;
  const plain = pipe(
    domain ?? "",
    String.replace(/^www\.(?=.*\.)/, ""),
    String.replace(/\..*/, ""),
    String.replaceAll(/^[^a-z]+|[^a-z0-9]/g, ""),
  );
  const { settings } = yield* Office;
  const isReserved = (name: string) =>
    String.isEmpty(name) || Array.some(driver.reservedPrefixes, (prefix) => String.startsWith(prefix)(name));
  if (settings.accountNames === "random") {
    // It begins with a letter, as names of a domain do.
    const length = Math.min(8, driver.usernameLength);
    const name = (yield* Tokens.text(1, Tokens.letters)) + (yield* Tokens.text(length - 1, Tokens.lettersAndDigits));
    return isReserved(name) ? String.slice(0, length)(`u${name}`) : name;
  }
  const suffix = yield* Tokens.text(4, Tokens.lettersAndDigits);
  return String.slice(0, driver.usernameLength - suffix.length)(isReserved(plain) ? `u${plain}` : plain) + suffix;
});

/** Puts the servers with room in the order in which they take new services. */
const fillers: Readonly<
  Record<
    Filling,
    (
      roomy: ReadonlyArray<Candidate>,
      all: ReadonlyArray<Candidate>,
      latest: ServerId | undefined,
    ) => ReadonlyArray<Candidate>
  >
> = {
  emptiest: (roomy, all) => {
    const fewest = Order.mapInput(Order.Number, ({ accounts }: Candidate) => accounts);
    const isLimited = Array.every(all, ({ maxAccounts }) => Predicate.isNotNull(maxAccounts));
    const emptiest = Order.mapInput(Order.Number, ({ accounts, maxAccounts }: Candidate) =>
      Predicate.isNull(maxAccounts) ? 0 : accounts / Math.max(1, maxAccounts),
    );
    return Array.sort(roomy, isLimited ? Order.combine(emptiest, fewest) : fewest);
  },
  inTurn: (roomy, all, latest) => {
    const after = Array.findFirstIndex(all, ({ id }) => id === latest).pipe(Option.getOrElse(() => -1));
    const isLater = (candidate: Candidate) => all.indexOf(candidate) > after;
    return [...Array.filter(roomy, isLater), ...Array.filter(roomy, (candidate) => !isLater(candidate))];
  },
};

interface Candidate {
  readonly id: ServerId;
  readonly maxAccounts: number | null;
  readonly accounts: number;
}

/** The server of the product's group that is next by the rule of the group, if one has room. */
const chooseServer = Effect.fnUntraced(function* (module: PanelName, group: string) {
  const writer = yield* Writer;
  const { serverGroups, servers, services } = tables;
  const found = yield* writer
    .select({ id: servers.id, maxAccounts: servers.maxAccounts })
    .from(servers)
    .where(
      and(
        eq(servers.module, module),
        eq(servers.disabled, false),
        group === "" ? undefined : eq(servers.groupName, group),
      ),
    )
    .orderBy(asc(servers.createdAt), asc(servers.id))
    .for("update");
  const occupied = yield* writer
    .select({ id: services.serverId, accounts: count() })
    .from(services)
    .where(
      and(
        inArray(services.serverId, Array.map(found, Struct.get("id"))),
        inArray(services.status, OpenServiceStatus.literals),
      ),
    )
    .groupBy(services.serverId);
  const accountsAt = (id: ServerId) =>
    pipe(
      Array.findFirst(occupied, (row) => row.id === id),
      Option.match({ onNone: () => 0, onSome: Struct.get("accounts") }),
    );
  const candidates = Array.map(found, (server): Candidate => ({ ...server, accounts: accountsAt(server.id) }));
  const roomy = Array.filter(
    candidates,
    ({ accounts, maxAccounts }) => Predicate.isNull(maxAccounts) || accounts < maxAccounts,
  );
  const [rule] = yield* writer.select().from(serverGroups).where(eq(serverGroups.name, group)).for("update");
  const [best] = fillers[rule?.filling ?? "emptiest"](roomy, candidates, rule?.latestServerId ?? undefined);
  if (best === undefined) return yield* refuse("server_full");
  if (rule !== undefined) {
    yield* writer.update(serverGroups).set({ latestServerId: best.id }).where(eq(serverGroups.name, group));
  }
  return best.id;
});

/** Decides where the account will be and how it is signed in to. A repeated attempt finds the same. */
const assign = Effect.fnUntraced(function* (service: Services.Service) {
  const { read } = yield* Database;
  const vault = yield* Vault;
  const { settings } = yield* Office;
  const product = yield* known(read.query.products.findFirst({ where: { id: service.productId } }));
  if (Predicate.isNull(product.module)) return;
  yield* Services.update(service.id, {
    serverId: service.serverId ?? (yield* chooseServer(product.module, product.serverGroup)),
    username: service.username === "" ? yield* usernameFor(product.module, service.domain) : service.username,
    password:
      service.password ??
      (yield* vault.seal(
        "service",
        yield* Tokens.panelPassword(settings.panelPasswordLength, settings.panelPasswordSigns),
      )),
  });
});

const allow = (isAllowed: boolean) => (isAllowed ? Effect.void : refuse("service_not_in_state"));

const allowFor = (action: ServiceAction) => (service: Services.Service) => allow(Services.isPossible(action, service));

/** Creates the account of a service that waits for it. */
export const create = (subject: Subject) =>
  perform(subject, {
    name: "create",
    begin: (service) => Effect.andThen(allowFor("create")(service), assign(service)),
    ask: (panel, account) => panel.create(account),
    otherwise: undefined,
    record: (service, created) =>
      Effect.gen(function* () {
        if (created !== undefined) {
          const { username, data } = created;
          yield* Services.update(service.id, { username, moduleData: { ...service.moduleData, ...data } });
        }
        // The order may have been withdrawn while the panel was at work.
        if (service.status !== "pending") return yield* provision(service.id, "terminateWithdrawn");
        yield* Services.update(service.id, { status: "active" });
        const { settings } = yield* Office;
        if (Array.isReadonlyArrayNonEmpty(settings.panelLinks)) yield* provision(service.id, "links");
        return yield* mailCustomer(service.customerId, { _tag: "ServiceWelcome", serviceId: service.id });
      }),
  });

/**
 * Whether the customer was billed for a time of the service that has begun,
 * has not paid, and is not to be spared. Who has begun to pay is not late.
 */
const isOverdue = Effect.fnUntraced(function* ({ id, nextDue, overdueExempt }: Services.Service) {
  const { today } = yield* Office;
  const { customer } = yield* Account;
  const isLate = Predicate.isNotNull(nextDue) && CalendarDate.isBefore(nextDue, today);
  if (!isLate || overdueExempt || (yield* termsOf(customer)).overdueExempt) return false;
  return Array.some(
    yield* Services.unpaidLines(id),
    ({ hold, kind, periodStart }) =>
      kind === "service" && Predicate.isNotNull(periodStart) && periodStart < today && !isPaying(hold),
  );
});

export const suspend = (subject: Subject, suspension: Suspension) =>
  Effect.gen(function* () {
    const { messages } = yield* inquiry(officeWording);
    yield* perform(subject, {
      name: "suspend",
      begin: (service) =>
        suspension._tag === "Overdue"
          ? Effect.flatMap(isOverdue(service), (owes) => allow(owes && service.status === "active"))
          : allowFor("suspend")(service),
      ask: (panel, account) => panel.suspend(account, Suspension.match(suspension, messages.suspension)),
      otherwise: undefined,
      record: (service) =>
        Effect.gen(function* () {
          yield* Services.update(service.id, { status: "suspended", suspension });
          // The payment may have arrived while the panel was at work.
          if (suspension._tag === "Overdue" && !(yield* isOverdue(service))) {
            return yield* provision(service.id, "unsuspendPaid");
          }
          return yield* mailCustomer(service.customerId, { _tag: "ServiceSuspended", serviceId: service.id });
        }),
    });
  });

/** Lifts a suspension: whatever it was for, or only one for a debt that is paid. */
export const unsuspend = (subject: Subject, which: "any" | "paid") =>
  perform(subject, {
    name: "unsuspend",
    begin: (service) =>
      which === "any"
        ? allowFor("unsuspend")(service)
        : Effect.flatMap(isOverdue(service), (owes) => allow(!owes && Services.isSuspendedOverdue(service))),
    ask: (panel, account) => panel.unsuspend(account),
    otherwise: undefined,
    record: (service) =>
      Effect.gen(function* () {
        yield* Services.update(service.id, { status: "active", suspension: null });
        yield* mailCustomer(service.customerId, { _tag: "ServiceUnsuspended", serviceId: service.id });
      }),
  });

/** Why the account of a service is deleted. */
type End = "asked" | "overdue" | "requested" | "withdrawn";

/** Whether the customer has asked for the end of the service and that time has come. */
const isEndRequested = Effect.fnUntraced(function* ({ id, nextDue }: Services.Service) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const request = yield* read.query.cancelRequests.findFirst({ where: { serviceId: id, done: false } });
  return (
    request !== undefined &&
    (request.kind === "immediate" || Predicate.isNull(nextDue) || !CalendarDate.isAfter(nextDue, today))
  );
});

const mayEnd = Effect.fnUntraced(function* (service: Services.Service, why: End) {
  if (why === "overdue") return Services.isSuspendedOverdue(service) && (yield* isOverdue(service));
  if (why === "requested") return isLiveService(service.status) && (yield* isEndRequested(service));
  if (why === "withdrawn") return service.status === "cancelled" || service.status === "fraud";
  return Services.isPossible("terminate", service);
});

/** Deletes the account of a service with everything in it. */
export const terminate = (subject: Subject, why: End) =>
  perform(subject, {
    name: "terminate",
    begin: (service) => Effect.flatMap(mayEnd(service, why), allow),
    ask: (panel, account) => panel.terminate(account),
    otherwise: undefined,
    record: (service) =>
      isLiveService(service.status) || service.status === "pending" ? Services.ended(service) : Effect.void,
  });

/** Gives the account the limits of the plan and the options that the service has now. */
export const change = (subject: Subject) =>
  perform(subject, {
    name: "change",
    begin: allowFor("change"),
    ask: (panel, account) => panel.change(account),
    otherwise: undefined,
    record: () => Effect.void,
  });

/** The panel of a running service, for what only makes sense at one. */
const running = Effect.fnUntraced(function* ({ customerId, id }: Subject) {
  const { account, place, service } = yield* inquiry(
    ofAccount(customerId)(Effect.flatMap(Services.serviceOf(id), situationOf)),
  );
  if (service.status !== "active") return yield* refuse("service_not_active");
  return place === undefined ? yield* refuse("module_unavailable") : { account, service, ...place };
});

export const setPassword = Effect.fn("Provisioning.setPassword")(function* (
  subject: Subject,
  password: Redacted.Redacted,
) {
  yield* running(subject);
  const sealed = yield* Vault.use((vault) => vault.seal("service", password));
  yield* perform(subject, {
    name: "password",
    begin: allowFor("password"),
    ask: (panel, account) => panel.setPassword({ ...account, password }),
    otherwise: undefined,
    record: ({ id }) => Services.update(id, { password: sealed }),
  });
});

/** Puts the links to pages here that the operator chose into the panel of a service, or takes them away. */
export const links = Effect.fn("Provisioning.links")(function* ({ customerId, id }: Subject) {
  const { account, made, place, service } = yield* inquiry(
    ofAccount(customerId)(
      Effect.gen(function* () {
        const { settings } = yield* Office;
        const situation = yield* situationOf(yield* Services.serviceOf(id));
        return { ...situation, made: yield* PanelLinks.make(settings, situation.account.owner.language, id) };
      }),
    ),
  );
  // A panel that has no links, and an account that is gone, need none.
  if (place?.panel.links === undefined || !isLiveService(service.status)) return;
  yield* place.panel
    .links(
      account,
      Array.map(made, ({ link }) => link),
    )
    .pipe(logged(place.module, "links", account.username));
  yield* operation(PanelLinks.keep(id, made));
});

/** Makes a mailbox for the domain of a service at its panel. */
export const addMailbox = Effect.fn("Provisioning.addMailbox")(function* (subject: Subject, mailbox: NewMailbox) {
  const { account, module, panel, service } = yield* running(subject);
  if (panel.addMailbox === undefined || account.domain === null) return yield* refuse("module_unavailable");
  const address = `${mailbox.name}@${account.domain}`;
  yield* panel.addMailbox(account, mailbox).pipe(logged(module, "mailbox", address));
  return yield* operation(
    withAccount(subject.customerId)(
      Effect.flatMap(Services.reference(service), (reference) =>
        auditAccount({ _tag: "MailboxMade", ...reference, address }),
      ),
    ),
  );
});

/** Whether whoever acts may do this to a machine. Staff may do all that its panel can, customers what the operator allows. */
const mayDo = Effect.fnUntraced(function* (action: MachineAction) {
  const actor = yield* Actor;
  const { settings } = yield* inquiry(Office.use(Effect.succeed));
  return actor._tag !== "User" || Array.contains(settings.customerActions, action);
});

/** What can be done with the panel of a service, by whoever asks. */
export const abilities = Effect.fn("Provisioning.abilities")(function* (subject: Subject) {
  return yield* running(subject).pipe(
    Effect.flatMap(({ module, panel }) =>
      Effect.map(Effect.filter(Struct.keys(panel.act ?? {}), mayDo), (actions): PanelAbilities => ({
        login: panel.login !== undefined,
        mailboxes: panel.addMailbox !== undefined,
        shortcuts: panel.login === undefined ? [] : shortcutsOf(module),
        usage: panel.usage !== undefined,
        password: true,
        actions,
      })),
    ),
    Effect.catchTag(["ModuleError", "Refused"], () =>
      Effect.succeed({ login: false, mailboxes: false, shortcuts: [], usage: false, password: false, actions: [] }),
    ),
  );
});

/** Does to a machine what its module offers, such as restarting it. */
export const act = Effect.fn("Provisioning.act")(function* (subject: Subject, action: MachineAction) {
  const { panel } = yield* running(subject);
  const run = panel.act?.[action];
  if (run === undefined) return yield* refuse("module_unavailable");
  return yield* perform(subject, {
    name: action,
    begin: (service) =>
      Effect.andThen(
        allowFor(action)(service),
        Effect.flatMap(mayDo(action), (isAllowed) => (isAllowed ? Effect.void : refuse("action_not_offered"))),
      ),
    ask: (_, account) => run(account),
    otherwise: undefined,
    record: () => Effect.void,
  });
});

/** A link that signs someone in to the panel of a service. */
export const login = Effect.fn("Provisioning.login")(function* (subject: Subject, to: Shortcut | null) {
  const { account, module, panel, service } = yield* running(subject);
  if (panel.login === undefined || (to !== null && !Array.contains(shortcutsOf(module), to))) {
    return yield* refuse("module_unavailable");
  }
  const url = yield* panel.login(account, to).pipe(logged(module, "login", account.username));
  yield* operation(
    withAccount(subject.customerId)(
      Effect.flatMap(Services.reference(service), (reference) =>
        auditAccount({ _tag: "ServiceActed", ...reference, action: "login" }),
      ),
    ),
  );
  return url;
});

export const usage = Effect.fn("Provisioning.usage")(function* (subject: Subject) {
  const { account, panel } = yield* running(subject);
  return panel.usage === undefined ? yield* refuse("module_unavailable") : yield* panel.usage(account);
});

/** A server with its driver. */
const reach = Effect.fnUntraced(function* (id: ServerId) {
  const { read } = yield* Database;
  const drivers = yield* Panel.Panels;
  const server = yield* inquiry(asked(read.query.servers.findFirst({ where: { id } })));
  return { driver: drivers[server.module], server: yield* serverOf(server) };
});

/** Signs whoever asks in to the panel of a server, as the user of wsctl there. */
export const enter = Effect.fn("Provisioning.enter")(function* (id: ServerId) {
  const { driver, server } = yield* reach(id);
  if (driver.signIn === undefined) return yield* refuse("module_unavailable");
  const { module, name } = yield* inquiry(
    Database.use(({ read }) => known(read.query.servers.findFirst({ where: { id } }))),
  );
  const url = yield* driver.signIn(server).pipe(logged(module, "login", name));
  yield* operation(audit({ _tag: "ServerEntered", name }));
  return url;
});

/** Whether a server can be reached and lets wsctl in. */
export const connection = Effect.fn("Provisioning.connection")(function* (id: ServerId) {
  const { driver, server } = yield* reach(id);
  return yield* driver.test(server).pipe(
    Effect.match({
      onSuccess: (): ServerConnection => ({ trouble: null }),
      onFailure: (failure): ServerConnection => ({ trouble: troubleOf(failure) }),
    }),
  );
});

/** What staff are told of a server that did not do what wsctl asked. */
export const troubleOf = (failure: ModuleError): ServerTrouble => ({
  reason: isRefusal(failure) ? "Refused" : "Unreachable",
  detail: failure.detail,
});

/** All accounts that a server has, whoever made them. */
export const accounts = Effect.fn("Provisioning.accounts")(function* (id: ServerId) {
  const { driver, server } = yield* reach(id);
  return driver.accounts === undefined ? yield* refuse("module_unavailable") : yield* driver.accounts(server);
});
