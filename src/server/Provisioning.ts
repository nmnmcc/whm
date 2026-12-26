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
import {
  Array,
  Effect,
  Function,
  HashSet,
  Number,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";

import { HandAction, type ServiceAction } from "#domain/Activity";
import { NotFound } from "#domain/Errors";
import { waitsUntil } from "#domain/Hold";
import type { CustomerId, ServerId, ServiceId } from "#domain/Ids";
import type { ReverseName } from "#domain/Machines";
import type { MachineAction, PanelName, Shortcut } from "#domain/Modules";
import type { Filling, ServerAccess, ServerConnection, ServerTrial, ServerTrouble } from "#domain/Servers";
import {
  type ByHandInput,
  type PanelAbilities,
  PanelWork,
  type PasswordChange,
  type SetupInput,
  type StaffSuspension,
} from "#domain/Services";
import { Suspension } from "#domain/Suspension";
import type { HostName } from "#domain/Text";
import {
  isLiveService,
  isOpenService,
  isRunningService,
  LiveServiceStatus,
  OpenServiceStatus,
  type ServiceStatus,
} from "#domain/Vocabulary";

import { Actor, asCustomer, columns } from "./Actor.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Endings from "./Endings.ts";
import * as Failures from "./Failures.ts";
import * as HandWork from "./HandWork.ts";
import { mailCustomer, provision } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import { isReached, proof } from "./Logins.ts";
import * as Metering from "./Metering.ts";
import { type Concern, logged, panelInUse } from "./Modules.ts";
import { untrusted } from "./modules/Http.ts";
import { isRefusal, type ModuleError } from "./modules/ModuleError.ts";
import type * as Panel from "./modules/Panel.ts";
import { Probe } from "./modules/Probe.ts";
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
import * as PanelChoices from "./PanelChoices.ts";
import * as PanelLinks from "./PanelLinks.ts";
import * as PasswordLinks from "./PasswordLinks.ts";
import * as PlannedChanges from "./PlannedChanges.ts";
import * as Registry from "./plugins/Registry.ts";
import * as Reach from "./Reach.ts";
import { isOfOwnNetwork } from "./security/Reach.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";
import * as Servers from "./Servers.ts";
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
    ...Struct.pick(server, ["hostname", "ip", "port", "verified", "fingerprint", "username", "nameservers"]),
    secret: yield* vault.open("server", secret),
  } satisfies Panel.Server;
});

/** An add-on that is about to be switched on or off at the account of its service. */
interface Switched {
  readonly id: ServiceId;
  readonly isOn: boolean;
}

/** What the running add-ons of a service set at its account. Of several for one setting, their numbers are added up. */
const featuresOf = Effect.fnUntraced(function* (service: Services.Service, switched: Switched | undefined) {
  const { read } = yield* Database;
  const addons = yield* read.query.services.findMany({
    columns: { id: true, quantity: true, status: true },
    where: { parentId: service.id },
    with: { product: { columns: { feature: true } } },
    orderBy: { id: "asc" },
  });
  const running = Array.flatMap(addons, ({ id, product, quantity, status }) =>
    (id === switched?.id ? switched.isOn : isRunningService(status)) && Predicate.isNotNullish(product?.feature)
      ? [{ ...product.feature, quantity }]
      : [],
  );
  return Record.map(
    Array.groupBy(running, ({ key }) => key),
    (same) => Array.lastNonEmpty(same).value || `${Number.sumAll(Array.map(same, Struct.get("quantity")))}`,
  );
});

/** Every setting that something could change that can be had with a product, as it is if the customer has nothing of it. */
const unchosenOf = Effect.fnUntraced(function* ({ productId }: Services.Service) {
  const { read } = yield* Database;
  if (Predicate.isNull(productId)) return {};
  const { addons, optionGroups } = yield* known(
    read.query.products.findFirst({
      columns: {},
      where: { id: productId },
      with: {
        addons: { columns: { feature: true } },
        optionGroups: { columns: {}, with: { options: { columns: { moduleKey: true }, where: { kind: "toggle" } } } },
      },
    }),
  );
  const keys = [
    ...Array.map(Array.flatMap(optionGroups, Struct.get("options")), Struct.get("moduleKey")),
    ...Array.map(addons, ({ feature }) => feature?.key ?? ""),
  ];
  return Record.fromEntries(Array.map(Array.filter(keys, String.isNonEmpty), (key) => [key, ""] as const));
});

/** Which account a service has at its panel. */
export const heldOf = ({ domain, id, moduleData, username }: Services.Service): Panel.Held => ({
  id,
  domain,
  username,
  data: moduleData,
});

/**
 * A panel as far as whoever acts may use it. Where a customer is one user, whoever gets into that user or chooses its
 * password gets to all that is theirs, so whoever gets to one website only does neither there.
 */
const openPanel = Effect.fnUntraced(function* (module: string, server: Server, settings: Schema.Json) {
  const { driver, nature } = yield* Registry.panelOf(module);
  const all: Panel.Panel = yield* driver.open(yield* serverOf(server), settings);
  const isKept = nature.oneUser && Predicate.isNotNull(yield* Reach.OnlyWebsite);
  const panel: Panel.Panel = isKept ? Struct.omit(all, ["login", "newPassword", "setPassword"]) : all;
  return panel;
});

/**
 * A service with its panel. A service without a module or a server is at no
 * panel: there is nothing to do for it, or staff do it.
 */
const panelOf = Effect.fnUntraced(function* <S extends Pick<Services.Service, "productId" | "serverId">>(service: S) {
  const { read } = yield* Database;
  const { module, moduleSettings } = (yield* Services.productOf(service)) ?? { module: null, moduleSettings: {} };
  const server = Predicate.isNull(service.serverId)
    ? undefined
    : yield* read.query.servers.findFirst({ where: { id: service.serverId } });
  const place =
    server === undefined || Predicate.isNull(module)
      ? undefined
      : {
          module,
          serverId: server.id,
          panel: yield* openPanel(module, server, moduleSettings),
        };
  return { service, place, byHand: Predicate.isNull(module) };
});

/** The account of a service as its panel has to make it. */
const accountOf = Effect.fnUntraced(function* (service: Services.Service, switched?: Switched) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const vault = yield* Vault;
  const owner = yield* read.query.users.findFirst({ ...proof, where: { id: customer.ownerId } });
  const product = (yield* Services.productOf(service)) ?? null;
  const others = Predicate.isNull(service.serverId)
    ? []
    : yield* read.query.services.findMany({
        where: { customerId: customer.id, serverId: service.serverId, id: { ne: service.id } },
        columns: { moduleData: true },
        orderBy: { id: "desc" },
      });
  return {
    ...heldOf(service),
    owner: {
      ...Struct.pick(customer, ["name", "company", "email"]),
      language: service.language ?? customer.language,
      isProven: isReached(customer.email, owner ?? null),
      country: customer.address?.country ?? null,
    },
    password: Predicate.isNull(service.password) ? Redacted.make("") : yield* vault.open("service", service.password),
    sshKey: service.sshKey,
    quantity: service.quantity,
    options: {
      ...(yield* unchosenOf(service)),
      ...(yield* PanelChoices.options(service, product)),
      ...(yield* featuresOf(service, switched)),
    },
    others: Array.map(others, Struct.get("moduleData")),
    fields: yield* CustomFields.secretsOf(service),
  } satisfies Panel.Account;
});

/** A service with its panel and with all that this has to know to do something. */
const placeOf = Effect.fnUntraced(function* (service: Services.Service, switched?: Switched) {
  return { ...(yield* panelOf(service)), account: yield* accountOf(service, switched) };
});

/** The service whose account an add-on changes, if that is how the add-on is set up. */
const holderOf = Effect.fnUntraced(function* (service: Services.Service) {
  if (Predicate.isNull(service.parentId)) return undefined;
  const product = yield* Services.productOf(service);
  return Predicate.isNotNullish(product?.feature) ? yield* Services.serviceFrom(service.parentId) : undefined;
});

interface Action<A, E1, R1, E2, R2> {
  readonly name: ServiceAction;
  /** Whether the customer has what the service is for afterwards. Without it, that does not change. */
  readonly leaves?: "off" | "on";
  /** What the service is asked for as, if that is not what it is yet. It has to be recorded with the answer. */
  readonly becomes?: (service: Services.Service) => Services.Service;
  /** Refuses what the state of the service does not allow, and prepares the rest. */
  readonly begin: (service: Services.Service) => Effect.Effect<unknown, E1, R1>;
  readonly ask: (
    panel: Panel.Panel,
    account: Panel.Account,
    service: Services.Service,
  ) => Effect.Effect<A, ModuleError>;
  /** What counts as the answer if the service is at no panel. */
  readonly otherwise: A;
  /** Records the answer. The service may have changed since the action began. */
  readonly record: (service: Services.Service, answer: A) => Effect.Effect<unknown, E2, R2>;
}

/** What the panel is asked for a service: about its own account, or to change the one that it adds something to. */
const errandOf = Effect.fnUntraced(function* <A>(
  id: ServiceId,
  {
    name,
    leaves,
    becomes = Function.identity,
    ask,
    otherwise,
  }: Pick<Action<A, never, never, never, never>, "ask" | "becomes" | "leaves" | "name" | "otherwise">,
) {
  const service = becomes(yield* Services.serviceFrom(id));
  const holder = yield* holderOf(service);
  if (holder === undefined) {
    const { account, byHand, place } = yield* placeOf(service);
    // Nobody has anything to do for a service that was never set up, unless this sets it up.
    const isAnything = name === "create" || isLiveService(service.status);
    return {
      account,
      place,
      action: name,
      ask: (panel: Panel.Panel) => ask(panel, account, service),
      byHand: byHand && isAnything ? service : undefined,
    };
  }
  const isOn = leaves === undefined ? isRunningService(service.status) : leaves === "on";
  const { account, byHand, place } = yield* placeOf(holder, { id, isOn });
  // An account that is not there yet is created with what its running add-ons set.
  const isThere = isLiveService(holder.status);
  return {
    account,
    place: isThere ? place : undefined,
    action: "change" as const,
    ask: (panel: Panel.Panel) => Effect.as(panel.change(account), otherwise),
    byHand: byHand && isThere ? holder : undefined,
  };
});

const isHandAction = Schema.is(HandAction);

/** A call for a service, as the log says what it is about. */
export const about = (customerId: CustomerId, id: ServiceId, serverId: ServerId): Concern => ({
  customerId,
  matters: [
    { _tag: "Service", id },
    { _tag: "Server", id: serverId },
  ],
});

const carryOut = <A, E1, R1, E2, R2>({ customerId, id }: Subject, action: Action<A, E1, R1, E2, R2>) =>
  Effect.gen(function* () {
    const { begin, name, otherwise, record } = action;
    const errand = yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          yield* begin(yield* Services.serviceOf(id));
          return yield* errandOf(id, action);
        }),
      ),
    );
    const { account, place } = errand;
    const answer =
      place === undefined
        ? otherwise
        : yield* errand
            .ask(place.panel)
            .pipe(
              logged(
                place.module,
                errand.action,
                `${account.username} (${account.domain ?? id})`,
                about(customerId, id, place.serverId),
              ),
            );
    // Another customer may have taken it over in the meantime.
    yield* operation(
      Services.withOwnerOf(id)(
        Effect.gen(function* () {
          const service = yield* Services.serviceFrom(id);
          yield* record(service, answer);
          if (errand.byHand !== undefined && isHandAction(errand.action)) {
            yield* HandWork.ask(errand.byHand, errand.action);
          }
          yield* auditAccount({ _tag: "ServiceActed", ...(yield* Services.reference(service)), action: name });
        }),
      ),
    );
    return answer;
  });

/** Does something to a service while nothing else is done to the account that it is about. */
const perform = <A, E1, R1, E2, R2>(subject: Subject, action: Action<A, E1, R1, E2, R2>) =>
  Effect.gen(function* () {
    const holder = yield* inquiry(
      ofAccount(subject.customerId)(Effect.flatMap(Services.serviceOf(subject.id), holderOf)),
    );
    const acting = carryOut(subject, action);
    return yield* holder === undefined ? acting : exclusively(`service:${holder.id}`)(acting);
  }).pipe(exclusively(`service:${subject.id}`), Effect.withSpan(`Provisioning.${action.name}`));

/**
 * A name for an account: what can be recognized of the domain, and a few
 * random characters, so that it meets no other account of the panel.
 */
export const usernameFor = Effect.fnUntraced(function* (
  { reservedPrefixes, usernameLength }: Panel.Nature,
  domain: string | null,
) {
  const plain = pipe(
    domain ?? "",
    String.replace(/^www\.(?=.*\.)/, ""),
    String.replace(/\..*/, ""),
    String.replaceAll(/^[^a-z]+|[^a-z0-9]/g, ""),
  );
  const { settings } = yield* Office;
  const isReserved = (name: string) =>
    String.isEmpty(name) || Array.some(reservedPrefixes, (prefix) => String.startsWith(prefix)(name));
  if (settings.accountNames === "random") {
    // It begins with a letter, as names of a domain do.
    const length = Math.min(8, usernameLength);
    const name = (yield* Tokens.text(1, Tokens.letters)) + (yield* Tokens.text(length - 1, Tokens.lettersAndDigits));
    return isReserved(name) ? String.slice(0, length)(`u${name}`) : name;
  }
  const suffix = yield* Tokens.text(4, Tokens.lettersAndDigits);
  return String.slice(0, usernameLength - suffix.length)(isReserved(plain) ? `u${plain}` : plain) + suffix;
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
  readonly name: string;
  readonly maxAccounts: number | null;
  readonly accounts: number;
}

/** The servers of a panel that take new services, or those of one group. */
const open = (module: PanelName, group: string) =>
  and(
    eq(tables.servers.module, module),
    eq(tables.servers.disabled, false),
    group === "" ? undefined : eq(tables.servers.groupName, group),
  );

/** The servers one of which gets the services of a product. A product that staff set up has none. */
export const serversFor = Effect.fn("Provisioning.serversFor")(function* ({
  module,
  serverGroup,
}: Pick<typeof tables.products.$inferSelect, "module" | "serverGroup">) {
  if (Predicate.isNull(module)) return [];
  const { read } = yield* Database;
  const { ip, nameservers } = tables.servers;
  return yield* read.select({ ip, nameservers }).from(tables.servers).where(open(module, serverGroup));
});

/** The preferred server if it has room, or else the one of the product's group that is next by the rule of the group. */
export const nextServer = Effect.fn("Provisioning.nextServer")(function* (
  module: PanelName,
  group: string,
  preferred: ServerId | null,
) {
  const { read } = yield* Database;
  const { serverGroups, servers, services } = tables;
  const found = yield* read
    .select({ id: servers.id, name: servers.name, maxAccounts: servers.maxAccounts })
    .from(servers)
    .where(open(module, group))
    .orderBy(asc(servers.createdAt), asc(servers.id));
  const occupied = yield* read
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
  const kept = Array.findFirst(roomy, ({ id }) => id === preferred);
  const [rule] = yield* read.select().from(serverGroups).where(eq(serverGroups.name, group));
  return Option.orElse(kept, () =>
    Array.head(fillers[rule?.filling ?? "emptiest"](roomy, candidates, rule?.latestServerId ?? undefined)),
  );
});

/** Takes the server that is next. Whoever wants one of the same servers meanwhile waits, so that none gets too many. */
const takeServer = Effect.fnUntraced(function* (module: PanelName, group: string, preferred: ServerId | null) {
  const writer = yield* Writer;
  const { serverGroups, servers } = tables;
  yield* writer.select({ id: servers.id }).from(servers).where(open(module, group)).orderBy(servers.id).for("update");
  yield* writer
    .select({ name: serverGroups.name })
    .from(serverGroups)
    .where(eq(serverGroups.name, group))
    .for("update");
  const next = yield* nextServer(module, group, preferred);
  if (Option.isNone(next)) return yield* refuse("server_full");
  const { id } = next.value;
  if (id !== preferred) {
    yield* writer.update(serverGroups).set({ latestServerId: id }).where(eq(serverGroups.name, group));
  }
  return id;
});

/** Decides where the account will be and how it is signed in to. A repeated attempt finds the same. */
const assign = Effect.fnUntraced(function* (service: Services.Service) {
  const vault = yield* Vault;
  const product = yield* Services.productOf(service);
  if (product === undefined || Predicate.isNull(product.module)) return;
  const { nature } = yield* panelInUse(product.module);
  // An add-on is best at the server of the service that it is for.
  const preferred = Predicate.isNull(service.parentId)
    ? null
    : (yield* Services.serviceFrom(service.parentId)).serverId;
  yield* Services.update(service.id, {
    serverId: service.serverId ?? (yield* takeServer(product.module, product.serverGroup, preferred)),
    username: service.username === "" ? yield* usernameFor(nature, service.domain) : service.username,
    password: service.password ?? (yield* vault.seal("service", yield* madePassword)),
  });
});

const allow = (isAllowed: boolean) => (isAllowed ? Effect.void : refuse("service_not_in_state"));

const allowFor = (action: ServiceAction) => (service: Services.Service) => allow(Services.isPossible(action, service));

/** Records that a service has its account now, and tells the customer how to use it if that is wanted. */
const begins = Effect.fnUntraced(function* (
  service: Services.Service,
  created: Panel.Created | undefined,
  isWelcomed: boolean,
) {
  const { settings, today } = yield* Office;
  if (created !== undefined) {
    const { data, ip = "", username } = created;
    yield* Services.update(service.id, {
      username,
      // What staff have entered stays. Customers read it, and learn nothing of the network of the operator.
      ip: service.ip === "" && !isOfOwnNetwork(ip) ? ip : service.ip,
      moduleData: { ...service.moduleData, ...data },
    });
  }
  const product = yield* Services.productOf(service);
  yield* Services.update(service.id, {
    status: Services.runningStatus(service),
    // The days that it lasts are counted from when the customer can use it.
    ...(service.endsOn === null ? yield* Services.lasting(today, product?.termDays ?? null) : {}),
  });
  yield* Metering.fromZero(service.id);
  if (Array.isReadonlyArrayNonEmpty(settings.panelLinks)) yield* provision(service.id, "links");
  if (!isWelcomed) return;
  yield* mailCustomer(service.customerId, { _tag: "ServiceWelcome", serviceId: service.id });
  yield* PasswordLinks.sendFirst(service);
});

interface Creation {
  readonly isWelcomed: boolean;
  /** What staff have corrected since it was tried the last time. */
  readonly corrected?: Services.Values;
}

/** Creates the account of a service that waits for it. */
export const create = (subject: Subject, { corrected, isWelcomed }: Creation) =>
  perform(subject, {
    name: "create",
    leaves: "on",
    begin: (service) =>
      Effect.gen(function* () {
        yield* allowFor("create")(service);
        if (corrected !== undefined) yield* Services.revise(service, corrected);
        yield* assign(yield* Services.serviceFrom(service.id));
      }),
    ask: (panel, account) => panel.create(account),
    otherwise: undefined,
    // The order may have been withdrawn while the panel was at work.
    record: (service, created) =>
      service.status === "pending" ? begins(service, created, isWelcomed) : provision(service.id, "terminateWithdrawn"),
  });

const isToBeWelcomed = ({ id }: Subject) => Effect.map(inquiry(Failures.isSilent(id)), (isSilent) => !isSilent);

/** Tries once more to set up a service, with what staff have corrected. */
export const createAgain = Effect.fn("Provisioning.createAgain")(function* (
  subject: Subject,
  { isMailed, password, ...corrected }: SetupInput,
) {
  const isWelcomed = isMailed ?? (yield* isToBeWelcomed(subject));
  const vault = yield* Vault;
  const sealed = password === undefined ? {} : { password: yield* vault.seal("service", password) };
  yield* create(subject, { isWelcomed, corrected: { ...corrected, ...sealed } });
});

/** What the record of a service says once staff have told what they did by hand. */
const byHand = Effect.fnUntraced(function* (service: Services.Service, input: ByHandInput) {
  const { domain, nextDue, note, username } = input;
  if (nextDue !== undefined && service.nextDue === null) return yield* refuse("service_not_in_state");
  return {
    username: username === "" ? service.username : username,
    domain,
    notes: Array.join(
      Array.filter([service.notes, note], (part) => part !== ""),
      "\n",
    ),
    ...(nextDue === undefined ? {} : Services.dueOn(nextDue)),
  } satisfies Services.Values;
});

/**
 * Takes a service that waits as set up, because staff have made its account at the panel themselves. What the panel
 * knows to be the account of this service is kept with it, as its machines are found by that alone.
 */
export const createdByHand = Effect.fn("Provisioning.createdByHand")(
  function* (subject: Subject, input: ByHandInput) {
    const { customerId, id } = subject;
    const { account, place } = yield* inquiry(
      ofAccount(customerId)(
        Effect.gen(function* () {
          const service = yield* Services.serviceOf(id);
          yield* allowFor("create")(service);
          return yield* placeOf({ ...service, ...(yield* byHand(service, input)) });
        }),
      ),
    );
    const found =
      place === undefined
        ? Option.none()
        : yield* place.panel
            .earlier(account)
            .pipe(logged(place.module, "find", account.username, about(customerId, id, place.serverId)));
    yield* operation(
      withAccount(customerId)(
        Effect.gen(function* () {
          const service = yield* Services.serviceOf(id);
          yield* allowFor("create")(service);
          yield* Services.revise(service, yield* byHand(service, input));
          yield* begins(yield* Services.serviceFrom(id), Option.getOrUndefined(found), input.isMailed);
          yield* auditAccount({ _tag: "ServiceActed", ...(yield* Services.reference(service)), action: "create" });
        }),
      ),
    );
  },
  (effect, { id }) => exclusively(`service:${id}`)(effect),
);

/**
 * Whether the customer was billed for something that the service has, has not
 * paid, and is not to be spared. Of its time that is what has begun. Who has
 * begun to pay is not late, nor is who was given time until a day.
 */
const isOwedFor = Effect.fnUntraced(function* (service: Services.Service) {
  const { today } = yield* Office;
  const { customer } = yield* Account;
  const { id, overdueExempt, spareUntil } = service;
  const isSpared = overdueExempt || (Predicate.isNotNull(spareUntil) && today <= spareUntil);
  if (isSpared || (yield* termsOf(customer)).overdueExempt) return false;
  return Array.some(yield* Services.unpaidLines(id), (line) => {
    const since = Services.lateSince(service, line);
    const hasBegun = Predicate.isNull(line.periodStart) || line.periodStart < today;
    return Predicate.isNotNull(since) && since < today && hasBegun && Predicate.isNull(waitsUntil(line.hold));
  });
});

/** Whether a service is to be suspended: for itself, or for an add-on that it does not run without. */
const isOverdue = Effect.fnUntraced(function* (service: Services.Service) {
  const { read } = yield* Database;
  const needed = yield* read.query.services.findMany({
    where: { parentId: service.id, status: { in: [...LiveServiceStatus.literals] }, product: { suspendsParent: true } },
  });
  return Array.some(yield* Effect.forEach([service, ...needed], isOwedFor), Boolean);
});

/** What becomes of the add-ons of a service when something is done to it. */
const withAddons = Effect.fnUntraced(function* (
  { id }: Services.Service,
  work: "suspendWithParent" | "unsuspendWithParent",
) {
  yield* Effect.forEach(yield* Services.addonsOf(id), (addon) => provision(addon.id, work), { discard: true });
});

/** Whether the service that an add-on is for is in a state. */
const isParent = Effect.fnUntraced(function* (
  { parentId }: Services.Service,
  fits: (status: ServiceStatus) => boolean,
) {
  return Predicate.isNotNull(parentId) && fits((yield* Services.serviceFrom(parentId)).status);
});

/** What staff decide beside the reason. What is suspended for anything else has none of it. */
type Terms = Pick<StaffSuspension, "isBilled" | "isMailed" | "remark" | "resumesOn">;
const usual: Terms = { isBilled: true, isMailed: true, remark: "", resumesOn: null };

const requireTerms = Effect.fnUntraced(function* (service: Services.Service, { isBilled, resumesOn }: Terms) {
  const { today } = yield* Office;
  if (resumesOn !== null && resumesOn <= today) return yield* refuse("resumption_too_early");
  return isBilled ? undefined : yield* Services.requirePaidOnce(service);
});

const maySuspend = Effect.fnUntraced(function* (service: Services.Service, { _tag: why }: Suspension) {
  if (why === "Overdue") return isRunningService(service.status) && (yield* isOverdue(service));
  if (why === "Staff") return Services.isPossible("suspend", service);
  if (why === "Limit") return isRunningService(service.status) && (yield* Metering.isStopped(service.id));
  // What changes the account of its service stops with that. What is owed for is suspended for that.
  return (
    isRunningService(service.status) &&
    (yield* isParent(service, (status) => status === "suspended")) &&
    (yield* holderOf(service)) === undefined &&
    !(yield* isOwedFor(service))
  );
});

export const suspend = (subject: Subject, suspension: Suspension, terms = usual) =>
  Effect.gen(function* () {
    const { isBilled, isMailed, remark, resumesOn } = terms;
    const { messages } = yield* inquiry(officeWording);
    yield* perform(subject, {
      name: "suspend",
      leaves: "off",
      begin: (service) =>
        requireTerms(service, terms).pipe(Effect.andThen(maySuspend(service, suspension)), Effect.flatMap(allow)),
      ask: (panel, account) => panel.suspend(account, Suspension.match(suspension, messages.suspension)),
      otherwise: undefined,
      record: (service) =>
        Effect.gen(function* () {
          const { today } = yield* Office;
          // What has no time to pay for has none that could stand still.
          const isPaused = !isBilled && Predicate.isNotNull(service.nextDue);
          if (isPaused && Predicate.isNull(service.billingPausedOn)) yield* Services.pause(service);
          yield* Services.update(service.id, {
            status: "suspended",
            suspension,
            suspensionRemark: remark,
            resumesOn,
            billingPausedOn: isPaused ? (service.billingPausedOn ?? today) : null,
          });
          // The payment may have arrived while the panel was at work.
          if (suspension._tag === "Overdue" && !(yield* isOverdue(service))) {
            return yield* provision(service.id, "unsuspendPaid");
          }
          // The month may be over, or the limit another.
          if (suspension._tag === "Limit" && !(yield* Metering.isStopped(service.id))) {
            return yield* provision(service.id, "unsuspendLimit");
          }
          if (suspension._tag === "WithParent") {
            // So may its service run again.
            return (yield* isParent(service, isRunningService))
              ? yield* provision(service.id, "unsuspendWithParent")
              : undefined;
          }
          yield* withAddons(service, "suspendWithParent");
          return isMailed
            ? yield* mailCustomer(service.customerId, { _tag: "ServiceSuspended", serviceId: service.id })
            : undefined;
        }),
    });
  });

/**
 * Which suspensions are lifted: whatever it is for, or only one for a debt, for a limit, that staff wanted until a day,
 * or that came with another.
 */
type Lifted = "any" | "limit" | "onDay" | "paid" | "withParent";

const mayUnsuspend = Effect.fnUntraced(function* (service: Services.Service, which: Lifted) {
  if (which === "any") return Services.isPossible("unsuspend", service);
  if (which === "limit") return service.suspension?._tag === "Limit" && !(yield* Metering.isStopped(service.id));
  if (which === "onDay") return service.resumesOn !== null && service.resumesOn <= (yield* Office).today;
  if (which === "paid") return Services.isSuspendedOverdue(service) && !(yield* isOverdue(service));
  return service.suspension?._tag === "WithParent" && (yield* isParent(service, isRunningService));
});

/** Lifts a suspension if what it was for is over. Staff lift any. */
export const unsuspend = (subject: Subject, which: Lifted) =>
  perform(subject, {
    name: "unsuspend",
    leaves: "on",
    begin: (service) => Effect.flatMap(mayUnsuspend(service, which), allow),
    ask: (panel, account) => panel.unsuspend(account),
    otherwise: undefined,
    record: (service) =>
      Effect.gen(function* () {
        yield* Services.update(service.id, { status: Services.runningStatus(service) });
        if (which === "withParent") return;
        yield* withAddons(service, "unsuspendWithParent");
        yield* mailCustomer(service.customerId, { _tag: "ServiceUnsuspended", serviceId: service.id });
      }),
  });

/** A service in one of some states with its panel. */
const placed = (fits: (status: ServiceStatus) => boolean) =>
  Effect.fnUntraced(function* ({ customerId, id }: Subject) {
    const { place, service } = yield* inquiry(ofAccount(customerId)(Effect.flatMap(Services.serviceOf(id), panelOf)));
    if (!fits(service.status)) return yield* refuse("service_not_active");
    return place === undefined ? yield* refuse("module_unavailable") : { service, ...place };
  });

/** A running service with its panel, for what only makes sense at one. */
export const running = placed(isRunningService);
const live = placed(isLiveService);

/** Why the account of a service is deleted. */
type End = "asked" | "onDay" | "overdue" | "requested" | "withParent" | "withdrawn";

/** Whether the day has come for which the end of the service was asked for. */
const isEndRequested = Effect.fnUntraced(function* ({ id }: Services.Service) {
  const { today } = yield* Office;
  const request = yield* Endings.openOf(id);
  return request !== undefined && request.endsOn <= today;
});

/** Whether the day has come on which a service ends by itself. */
const isOver = ({ endsOn }: Services.Service) =>
  Office.use(({ today }) => Effect.succeed(Predicate.isNotNull(endsOn) && endsOn <= today));

/** Whether a service was withdrawn, by itself or with its order. */
const isWithdrawn = Effect.fnUntraced(function* ({ orderId, status }: Services.Service) {
  const { read } = yield* Database;
  if (status === "cancelled" || status === "fraud") return true;
  if (Predicate.isNull(orderId) || !isLiveService(status)) return false;
  const order = yield* known(read.query.orders.findFirst({ where: { id: orderId }, columns: { status: true } }));
  return order.status === "cancelled" || order.status === "fraud";
});

const mayEnd = Effect.fnUntraced(function* (service: Services.Service, why: End) {
  if (why === "overdue") return Services.isSuspendedOverdue(service) && (yield* isOwedFor(service));
  if (why === "withParent") return yield* isParent(service, (status) => !isOpenService(status));
  if (why === "onDay") return isLiveService(service.status) && (yield* isOver(service));
  if (why === "requested") return isLiveService(service.status) && (yield* isEndRequested(service));
  if (why === "withdrawn") return yield* isWithdrawn(service);
  return Services.isPossible("terminate", service);
});

/**
 * Deletes what attempts to set up a service that never ran have left at its
 * panel. Staff may have chosen the name of somebody else's account, so only
 * what the panel knows to be of this service is deleted.
 */
export const clear = (panel: Panel.Panel, account: Panel.Account) =>
  Effect.flatMap(
    panel.earlier(account),
    Option.match({
      onNone: () => Effect.void,
      onSome: ({ data, username }) => panel.terminate({ ...account, username, data: { ...account.data, ...data } }),
    }),
  );

/**
 * Asks what a service uses and keeps that. As every service is asked, the log
 * of calls would hide all others under it.
 */
export const measure = Effect.fn("Provisioning.measure")(function* (subject: Subject) {
  const { panel, service } = yield* live(subject);
  if (panel.usage === undefined) return yield* refuse("module_unavailable");
  const usage = yield* panel.usage(heldOf(service));
  return yield* operation(Services.withOwnerOf(subject.id)(Metering.record(subject.id, usage)));
});

/**
 * Asks a last time what a service has used that costs something. Its account
 * may be gone already, but a panel that is not there now is asked again later.
 */
const measureLast = (subject: Subject) =>
  Effect.gen(function* () {
    if (yield* inquiry(Metering.isCounted(subject.id))) yield* measure(subject);
  }).pipe(
    Effect.catchTag(["NotFound", "Refused"], () => Effect.void),
    Effect.catchIf(
      ({ reason }) => reason !== "Unreachable",
      () => Effect.void,
    ),
  );

const end = (subject: Subject, why: End) =>
  perform(subject, {
    name: "terminate",
    leaves: "off",
    begin: (service) => Effect.flatMap(mayEnd(service, why), allow),
    ask: (panel, account, { status }) => (isLiveService(status) ? panel.terminate(account) : clear(panel, account)),
    otherwise: undefined,
    record: (service) =>
      Effect.gen(function* () {
        if (!isOpenService(service.status)) return;
        const request = yield* Endings.openOf(service.id);
        if (request?.isRefunded) yield* Endings.refund(service, request);
        yield* Services.ended(service);
        const isMailed = request?.isMailed ?? true;
        // An add-on that ends with its service has nothing to say of its own.
        if (isMailed && isLiveService(service.status) && why !== "withParent") {
          yield* mailCustomer(service.customerId, { _tag: "ServiceEnded", serviceId: service.id });
        }
      }),
  });

/** Deletes the account of a service with everything in it. */
export const terminate = (subject: Subject, why: End) => Effect.andThen(measureLast(subject), end(subject, why));

/** Gives the account the limits of the plan and the options that the service has now. */
export const change = (subject: Subject) =>
  perform(subject, {
    name: "change",
    begin: allowFor("change"),
    ask: (panel, account) => panel.change(account),
    otherwise: undefined,
    record: () => Effect.void,
  });

/** Has the panel stop an account or let it run, as its service is here. Nothing changes at the service. */
export const alignStatus = ({ customerId, id }: Subject) =>
  Effect.gen(function* () {
    const { messages } = yield* inquiry(officeWording);
    const { status, suspension } = yield* inquiry(ofAccount(customerId)(Services.serviceOf(id)));
    yield* perform(
      { customerId, id },
      {
        name: status === "suspended" ? "suspend" : "unsuspend",
        begin: (service) => allow(isLiveService(status) && service.status === status),
        ask: (panel, account) =>
          status === "suspended"
            ? panel.suspend(account, suspension === null ? "" : Suspension.match(suspension, messages.suspension))
            : panel.unsuspend(account),
        otherwise: undefined,
        record: () => Effect.void,
      },
    );
  });

/** A password as the operator wants them for accounts at panels. */
const madePassword = Office.use(({ settings }) =>
  Tokens.panelPassword(settings.panelPasswordLength, settings.panelPasswordSigns),
);

/**
 * Gives the account of a service the password that whoever asks has chosen, or else a new one, which the panel chooses
 * where it does that itself. It is kept as the password of the service. Answers with it.
 */
export const setPassword = Effect.fn("Provisioning.setPassword")(function* (
  subject: Subject,
  { isMailed, password: chosen }: PasswordChange,
) {
  const { panel } = yield* running(subject);
  const { newPassword: make, setPassword: give } = panel;
  const next =
    chosen === null && make !== undefined
      ? make
      : give === undefined
        ? yield* refuse("module_unavailable")
        : yield* Effect.map(
            chosen === null ? inquiry(madePassword) : Effect.succeed(chosen),
            (password) => (account: Panel.Account) => Effect.as(give({ ...account, password }), password),
          );
  const given = yield* perform(subject, {
    name: "password",
    begin: allowFor("password"),
    ask: (_, account) => Effect.asSome(next(account)),
    otherwise: Option.none<Redacted.Redacted>(),
    record: (service, answer) =>
      Effect.gen(function* () {
        if (Option.isNone(answer)) return;
        const sealed = yield* Vault.use((vault) => vault.seal("service", answer.value));
        yield* Services.update(service.id, { password: sealed });
        if (isMailed) yield* PasswordLinks.send(service);
      }),
  });
  return Option.isSome(given) ? given.value : yield* refuse("module_unavailable");
});

/** Puts the links to pages here that the operator chose into the panel of a service, or takes them away. */
export const links = Effect.fn("Provisioning.links")(function* ({ customerId, id }: Subject) {
  const { account, made, place, service } = yield* inquiry(
    ofAccount(customerId)(
      Effect.gen(function* () {
        const { settings } = yield* Office;
        const situation = yield* placeOf(yield* Services.serviceOf(id));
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
    .pipe(logged(place.module, "links", account.username, about(service.customerId, id, place.serverId)));
  yield* operation(PanelLinks.keep(id, made));
});

/** What can be another one once a machine is made anew. */
export type Anew = Pick<Services.Service, "choices" | "sshKey">;

/** Whether whoever acts may do this to a machine. Staff may do all that its panel can, customers what the operator allows. */
const mayDo = Effect.fnUntraced(function* (action: MachineAction) {
  const actor = yield* Actor;
  const { settings } = yield* inquiry(Office.use(Effect.succeed));
  return !asCustomer(actor) || Array.contains(settings.customerActions, action);
});

const none: PanelAbilities = {
  login: false,
  passes: false,
  mail: false,
  backups: false,
  shortcuts: [],
  usage: false,
  machine: false,
  naming: false,
  password: null,
  actions: [],
};

/** Whether the panel of a service knows its customer as one user, who gets into all that is theirs there. */
export const hasOneUser = Effect.fn("Provisioning.hasOneUser")(function* (service: Services.Service) {
  const product = yield* Services.productOf(service);
  if (Predicate.isNull(service.serverId) || Predicate.isNullish(product?.module)) return false;
  return (yield* Registry.panelOf(product.module)).nature.oneUser;
});

/**
 * Whether whoever acts is told the password that is kept of a service. Where a customer is one user it opens all that is
 * theirs, so whoever gets to one website only is not.
 */
export const tellsPassword = Effect.fn("Provisioning.tellsPassword")(function* (service: Services.Service) {
  if (Predicate.isNull(service.password) || !isRunningService(service.status)) return false;
  return Predicate.isNull(yield* Reach.OnlyWebsite) || !(yield* hasOneUser(service));
});

/** The password of a service, for its customer. */
export const password = Effect.fn("Provisioning.password")(function* (id: ServiceId) {
  const service = yield* Services.serviceOf(id);
  return (yield* tellsPassword(service)) ? yield* Services.password(id) : yield* new NotFound();
});

/** What can be done with the panel of a service, by whoever asks. Of one that does not run, nothing. */
export const abilitiesOf = Effect.fn("Provisioning.abilitiesOf")(function* (service: Services.Service) {
  if (!isRunningService(service.status)) return none;
  return yield* panelOf(service).pipe(
    Effect.flatMap(({ place }) =>
      Effect.gen(function* () {
        if (place === undefined) return none;
        const { module, panel } = place;
        const { nature } = yield* Registry.panelOf(module);
        return {
          login: panel.login !== undefined,
          passes:
            panel.login !== undefined &&
            !nature.oneUser &&
            Predicate.isNotNull(service.domain) &&
            // Whoever is let into the panel would get into the whole account by a link there.
            !(panel.links !== undefined && (yield* PanelLinks.letIn(service.customerId))),
          mail: panel.mail !== undefined && Predicate.isNotNull(service.domain),
          backups: panel.backups !== undefined,
          shortcuts: panel.login === undefined ? [] : nature.shortcuts,
          usage: panel.usage !== undefined,
          machine: panel.machine !== undefined,
          naming: panel.nameAddress !== undefined,
          password: panel.newPassword !== undefined ? "panel" : panel.setPassword === undefined ? null : "reader",
          actions: yield* Effect.filter(Struct.keys(panel.act ?? {}), mayDo),
        } satisfies PanelAbilities;
      }),
    ),
    Effect.catchTag("ModuleError", () => Effect.succeed(none)),
  );
});

export const abilities = ({ customerId, id }: Subject) =>
  inquiry(ofAccount(customerId)(Effect.flatMap(Services.serviceOf(id), abilitiesOf)));

/** Which of some services have a panel that someone can be signed in to. Those of one plan at one server are alike. */
export const openTo = Effect.fn("Provisioning.openTo")(function* (
  services: ReadonlyArray<Pick<Services.Service, "id" | "productId" | "serverId" | "status">>,
) {
  const alike = Array.groupBy(
    Array.filter(services, ({ status }) => isRunningService(status)),
    ({ productId, serverId }): string => `${productId} ${serverId}`,
  );
  const opened = yield* Effect.forEach(Record.values(alike), (group) =>
    panelOf(group[0]).pipe(
      Effect.map(({ place }) => (place?.panel.login === undefined ? [] : group)),
      Effect.catchTag("ModuleError", () => Effect.succeed([])),
    ),
  );
  return HashSet.fromIterable(Array.map(Array.flatten(opened), Struct.get("id")));
});

/** Does to a machine what its module offers, such as restarting it. */
export const act = Effect.fn("Provisioning.act")(function* (
  subject: Subject,
  action: MachineAction,
  /** With what it is made anew, if not with what it has. */
  anew: (service: Services.Service) => Anew = Function.identity,
) {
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
    becomes: (service) => ({ ...service, ...anew(service) }),
    ask: (_, account) => run(account),
    otherwise: undefined,
    record: (service) =>
      Effect.gen(function* () {
        const { choices, sshKey } = anew(service);
        yield* Services.update(service.id, { choices, sshKey });
        yield* PlannedChanges.follow(service.id, service.choices, choices);
      }),
  });
});

/** A link that signs someone in to the panel of a service. Whoever asks for it notes for whom. */
export const admit = Effect.fn("Provisioning.admit")(function* (subject: Subject, to: Shortcut | null) {
  const { module, panel, serverId, service } = yield* running(subject);
  const { nature } = yield* Registry.panelOf(module);
  if (panel.login === undefined || (to !== null && !Array.contains(nature.shortcuts, to))) {
    return yield* refuse("module_unavailable");
  }
  const url = yield* panel
    .login(heldOf(service), to)
    .pipe(logged(module, "login", service.username, about(subject.customerId, subject.id, serverId)));
  return { url, service };
});

/** Signs whoever has a service in to its panel. */
export const login = Effect.fn("Provisioning.login")(function* (subject: Subject, to: Shortcut | null) {
  const { service, url } = yield* admit(subject, to);
  yield* operation(
    withAccount(subject.customerId)(
      Effect.flatMap(Services.reference(service), (reference) =>
        auditAccount({ _tag: "ServiceActed", ...reference, action: "login" }),
      ),
    ),
  );
  return url;
});

/** Has an address of a machine lead back to a name. */
export const nameAddress = Effect.fn("Provisioning.nameAddress")(function* (
  subject: Subject,
  { address, name }: ReverseName,
) {
  const { module, panel, serverId, service } = yield* running(subject);
  if (panel.nameAddress === undefined) return yield* refuse("module_unavailable");
  yield* panel
    .nameAddress(heldOf(service), address, name)
    .pipe(logged(module, "nameAddress", service.username, about(subject.customerId, subject.id, serverId)));
  return yield* operation(
    withAccount(subject.customerId)(
      Effect.flatMap(Services.reference(service), (reference) =>
        auditAccount({ _tag: "AddressNamed", ...reference, address, name }),
      ),
    ),
  );
});

/** What a service uses at this moment, for somebody who looks at it. A suspended one takes up its space too. */
export const usage = Effect.fn("Provisioning.usage")(function* (subject: Subject) {
  const { module, panel, serverId, service } = yield* live(subject);
  if (panel.usage === undefined) return yield* refuse("module_unavailable");
  return yield* panel
    .usage(heldOf(service))
    .pipe(logged(module, "usage", service.username, about(subject.customerId, subject.id, serverId)));
});

/** A server with its driver. */
export const reach = Effect.fnUntraced(function* (id: ServerId) {
  const { read } = yield* Database;
  const server = yield* inquiry(asked(read.query.servers.findFirst({ where: { id } })));
  const { driver } = yield* Registry.panelOf(server.module);
  return { driver, module: server.module, server: yield* serverOf(server) };
});

/** Signs whoever asks in to the panel of a server, as the user of wsctl there. */
export const enter = Effect.fn("Provisioning.enter")(function* (id: ServerId) {
  const { driver, server } = yield* reach(id);
  if (driver.signIn === undefined) return yield* refuse("module_unavailable");
  const { module, name } = yield* inquiry(
    Database.use(({ read }) => known(read.query.servers.findFirst({ where: { id } }))),
  );
  const url = yield* driver
    .signIn(server, columns(yield* Actor).ip)
    .pipe(logged(module, "login", name, { customerId: null, matters: [{ _tag: "Server", id }] }));
  yield* operation(audit({ _tag: "ServerEntered", name, serverId: id }));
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

/**
 * How far wsctl comes with a server that is not added yet. Nobody signs in to a server whose certificate is neither
 * valid nor trusted, as it would learn the secret.
 */
export const tryOut = Effect.fn("Provisioning.tryOut")(function* ({ module, ...access }: ServerAccess) {
  const { driver, nature } = yield* panelInUse(module);
  yield* Servers.admits(nature, access.username);
  const { fingerprint = null, hostname, port, verified } = access;
  const tried = port ?? nature.port;
  const found = yield* Probe.use((probe) => probe.knock(hostname, tried));
  const { certificate } = found;
  const came: ServerTrial = { ...found, port: tried, nameservers: [] };
  if (certificate === null) return came;
  const isTrusted = verified ? certificate.problem === null : certificate.fingerprint === fingerprint;
  if (!isTrusted) {
    return {
      ...came,
      trouble: { step: "certificate", detail: certificate.problem ?? untrusted },
    } satisfies ServerTrial;
  }
  const server = { ...access, fingerprint, ip: "", nameservers: [] };
  return yield* driver.test(server).pipe(
    Effect.andThen(
      // Staff can write them down themselves, so that a panel that does not tell them is none that does not work.
      driver.nameservers === undefined
        ? Effect.succeed([])
        : Effect.orElseSucceed(driver.nameservers(server), Array.empty<HostName>),
    ),
    Effect.match({
      onSuccess: (nameservers): ServerTrial => ({ ...came, nameservers }),
      onFailure: ({ detail }): ServerTrial => ({ ...came, trouble: { step: "enter", detail } }),
    }),
  );
});

/** What staff are told of a server that did not do what wsctl asked. */
export const troubleOf = (failure: ModuleError): ServerTrouble => ({
  reason: isRefusal(failure) ? "Refused" : "Unreachable",
  detail: failure.detail,
  certificate: failure.certificate ?? null,
});

/** Whether the panel of a server lists its accounts. */
export const listsAccounts = (id: ServerId) => Effect.map(reach(id), ({ driver }) => driver.accounts !== undefined);

/** All accounts that a server has, whoever made them. */
export const accounts = Effect.fn("Provisioning.accounts")(function* (id: ServerId) {
  const { driver, server } = yield* reach(id);
  return driver.accounts === undefined ? yield* refuse("module_unavailable") : yield* driver.accounts(server);
});

/** The packages that a server has for its accounts. */
export const packages = Effect.fn("Provisioning.packages")(function* (id: ServerId) {
  const { driver, server } = yield* reach(id);
  return driver.packages === undefined ? yield* refuse("module_unavailable") : yield* driver.packages(server);
});

/** The package of each account that a server has. A panel may tell its packages without telling who has them. */
export const packagesInUse = (id: ServerId) =>
  accounts(id).pipe(
    Effect.map((all) => Option.some(Array.map(all, ({ plan }) => plan))),
    Effect.catchTag(["ModuleError", "Refused"], () => Effect.succeedNone),
  );

/** Has done at the panel what staff ask for. */
export const work = (subject: Subject, wanted: PanelWork) =>
  Effect.asVoid(
    PanelWork.match(wanted, {
      Create: () => create(subject, { isWelcomed: true }),
      Suspend: ({ note, ...terms }) => suspend(subject, { _tag: "Staff", note }, terms),
      Unsuspend: () => unsuspend(subject, "any"),
      Terminate: () => terminate(subject, "asked"),
      Change: () => change(subject),
    }),
  );
