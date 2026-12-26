/**
 * Trials of products. The panel sets up an account as the settings of the product say, those that wait to be published
 * among them, and is asked what a customer would ask next. An hour later the account is deleted.
 *
 * The trial is written down before the panel is asked for anything, with the time at which its account goes. So whatever
 * happens in between, nothing stays at a server that nobody knows of.
 */
import { and, desc, eq, inArray, isNotNull, notInArray } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Record, Redacted, Result, Schema, Struct } from "effect";

import { type OptionGroupId, type ProductId, type ServerId, ServiceId, type TrialId } from "#domain/Ids";
import type { PanelName } from "#domain/Modules";
import { companyCountry } from "#domain/Settings";
import { Email } from "#domain/Text";
import type { StepTaken, TrialInput, TrialStep, TrialView } from "#domain/Trials";

import { actingAdmin } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { productTrials } from "./database/schema/index.ts";
import { endTrial } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import { type Concern, checkedPlan, logged, panelInUse } from "./Modules.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import type * as Panel from "./modules/Panel.ts";
import { asked, audit, first, inquiry, known, Office, officeWording, operation } from "./Operation.ts";
import * as ProductDrafts from "./ProductDrafts.ts";
import * as Products from "./Products.ts";
import * as Provisioning from "./Provisioning.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";

type Trial = typeof productTrials.$inferSelect;

/** How long staff can look at the account of a trial. */
const stay = Duration.hours(1);

/** How many trials of a product are kept. */
const most = 20;

/** What the options of some groups say to the panel if whoever orders leaves them as they are. */
const untouched = Effect.fnUntraced(function* (groups: ReadonlyArray<OptionGroupId>) {
  const { read } = yield* Database;
  const options = yield* read.query.options.findMany({
    where: { groupId: { in: [...groups] }, hidden: false, moduleKey: { ne: "" } },
    with: { values: { where: { hidden: false }, orderBy: { position: "asc", id: "asc" } } },
    orderBy: { position: "asc", id: "asc" },
  });
  return Record.fromEntries(
    Array.flatMap(options, ({ kind, minimum, moduleKey, values }) => {
      if (kind === "toggle") return [[moduleKey, ""] as const];
      if (kind === "quantity") return minimum > 0 ? [[moduleKey, `${minimum}`] as const] : [];
      return Array.map(Array.take(values, 1), ({ moduleValue }) => [moduleKey, moduleValue] as const);
    }),
  );
});

/** The server that staff chose, or the one that would get the next service. */
const serverFor = Effect.fnUntraced(function* (module: PanelName, group: string, chosen: ServerId | null) {
  const { read } = yield* Database;
  if (chosen === null) {
    const next = yield* Provisioning.nextServer(module, group, null);
    return Option.isNone(next) ? yield* refuse("server_full") : next.value;
  }
  return yield* asked(
    read.query.servers.findFirst({ where: { id: chosen, module }, columns: { id: true, name: true } }),
  );
});

/** Trials that have left nothing are records, of which the latest are enough. */
const forgetOld = Effect.fnUntraced(function* (productId: ProductId) {
  const writer = yield* Writer;
  const latest = writer
    .select({ id: productTrials.id })
    .from(productTrials)
    .where(eq(productTrials.productId, productId))
    .orderBy(desc(productTrials.startedAt))
    .limit(most - 1);
  yield* writer
    .delete(productTrials)
    .where(
      and(
        eq(productTrials.productId, productId),
        isNotNull(productTrials.goneAt),
        notInArray(productTrials.id, latest),
      ),
    );
});

/** Decides everything about the account, and when it goes. */
const begin = Effect.fnUntraced(function* (productId: ProductId, { domain, serverId }: TrialInput) {
  const writer = yield* Writer;
  const vault = yield* Vault;
  const { now, settings } = yield* Office;
  const product = yield* Products.view(productId);
  const { delivery, name, optionGroups } = { ...product, ...(yield* ProductDrafts.view(productId)).parts };
  if (delivery._tag !== "Account") return yield* refuse("module_unavailable");
  const { plan, serverGroup } = delivery;
  const { nature } = yield* panelInUse(plan.name);
  const server = yield* serverFor(plan.name, serverGroup, serverId);
  yield* forgetOld(productId);
  const trial = yield* known(
    first(
      writer
        .insert(productTrials)
        .values({
          productId,
          serverId: server.id,
          adminId: yield* actingAdmin,
          moduleSettings: yield* checkedPlan(plan.name, plan.settings),
          options: yield* untouched(optionGroups),
          domain,
          username: yield* Provisioning.usernameFor(nature, domain),
          password: yield* vault.seal(
            "service",
            yield* Tokens.panelPassword(settings.panelPasswordLength, settings.panelPasswordSigns),
          ),
          startedAt: now,
          endsAt: DateTime.addDuration(now, stay),
        })
        .returning(),
    ),
  );
  const { translate } = yield* officeWording;
  yield* audit({ _tag: "ProductTried", productId, name: translate(name), server: server.name });
  return trial;
});

/** What the panel is told of the account of a trial. It belongs to whoever tries the product. */
const accountOf = Effect.fnUntraced(function* (trial: Trial) {
  const { read } = yield* Database;
  const vault = yield* Vault;
  const { settings } = yield* Office;
  const { adminId, domain, id, moduleData, options, password, username } = trial;
  const admin = Predicate.isNull(adminId)
    ? undefined
    : yield* read.query.admins.findFirst({
        where: { id: adminId },
        columns: { name: true, email: true, language: true },
      });
  return {
    // The panel knows it by this ID, as it knows the account of a service by that of the service.
    id: ServiceId.make(id),
    domain,
    username,
    data: moduleData,
    owner: {
      name: admin?.name ?? settings.companyName,
      company: settings.companyName,
      email: admin?.email ?? settings.companyEmail ?? Email.make(`postmaster@${domain}`),
      isProven: true,
      language: admin?.language ?? settings.language,
      country: companyCountry(settings),
    },
    password: Predicate.isNull(password) ? Redacted.make("") : yield* vault.open("service", password),
    sshKey: null,
    quantity: 1,
    options,
    others: [],
    fields: {},
  } satisfies Panel.Account;
});

/** Where the calls about a trial are found in the log. */
const concernOf = ({ serverId }: Trial): Concern => ({ customerId: null, matters: [{ _tag: "Server", id: serverId }] });

/** A trial with its account, and its panel as it has to be opened. */
const preparedOf = Effect.fnUntraced(function* (trial: Trial) {
  const { driver, module, server } = yield* Provisioning.reach(trial.serverId);
  const account = yield* inquiry(accountOf(trial));
  const ask = (action: string) => logged(module, action, `${account.username} (${trial.domain})`, concernOf(trial));
  /** Has the panel do one step, and notes how that went. */
  const step = <A, E, R>(name: TrialStep, call: Effect.Effect<A, E | ModuleError, R>) =>
    Effect.gen(function* () {
      const at = yield* DateTime.now;
      const [took, answer] = yield* Effect.timed(Effect.result(call.pipe(ask(name))));
      const trouble = Result.isFailure(answer) && Schema.is(ModuleError)(answer.failure) ? answer.failure.detail : null;
      yield* note(trial.id, { step: name, at, took: Math.round(Duration.toMillis(took)), trouble });
      return yield* Effect.fromResult(answer);
    });
  return { account, ask, panel: driver.open(server, trial.moduleSettings), step };
});

/** Adds a step to those of a trial. One that is done again takes the place of itself. */
const note = Effect.fnUntraced(function* (id: TrialId, taken: StepTaken) {
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { steps } = yield* known(
        first(
          writer
            .select({ steps: productTrials.steps })
            .from(productTrials)
            .where(eq(productTrials.id, id))
            .for("update"),
        ),
      );
      yield* writer
        .update(productTrials)
        .set({ steps: [...Array.filter(steps, ({ step }) => step !== taken.step), taken] })
        .where(eq(productTrials.id, id));
    }),
  );
});

const change = (id: TrialId, values: Partial<Trial>) =>
  operation(Writer.use((writer) => writer.update(productTrials).set(values).where(eq(productTrials.id, id))));

const find = (id: TrialId) =>
  inquiry(Database.use(({ read }) => asked(read.query.productTrials.findFirst({ where: { id } }))));

/** Sets the account up, and asks for it what a customer would ask first. */
const attempt = Effect.fnUntraced(function* (trial: Trial) {
  const { account, panel: opening, step } = yield* preparedOf(trial);
  const { held, panel } = yield* step(
    "create",
    Effect.gen(function* () {
      const opened = yield* opening;
      const { data, username } = yield* opened.create(account);
      const made = { username, data: { ...trial.moduleData, ...data } };
      yield* change(trial.id, { username, moduleData: made.data });
      return { held: { ...account, ...made }, panel: opened };
    }),
  );
  if (panel.usage !== undefined) yield* step("usage", panel.usage(held));
  if (panel.login !== undefined) yield* step("login", panel.login(held, null));
});

const isMade = ({ steps }: Trial) => Array.some(steps, ({ step, trouble }) => step === "create" && trouble === null);

/** Deletes the account of a trial, or what an attempt that failed or broke off has left of it. */
const clear = Effect.fnUntraced(function* (id: TrialId) {
  const trial = yield* find(id);
  if (Predicate.isNotNull(trial.goneAt)) return;
  const { account, ask, panel: opening, step } = yield* preparedOf(trial);
  yield* isMade(trial)
    ? step(
        "terminate",
        Effect.flatMap(opening, (panel) => panel.terminate(account)),
      )
    : Effect.flatMap(opening, (panel) => Provisioning.clear(panel, account)).pipe(ask("find"));
  yield* change(id, {
    goneAt: yield* DateTime.now,
    endsAt: null,
    password: null,
    // One that wsctl was stopped in the middle of has not shown what it was for.
    result: trial.result ?? "failed",
  });
});

const alone = (id: TrialId) => exclusively(`trial:${id}`);

/** Deletes what a trial has left, unless that is done already. */
export const end = (id: TrialId) => clear(id).pipe(alone(id), Effect.withSpan("Trials.end"));

/** Has the accounts of some trials deleted, now or as soon as the server is there again. */
const order = Effect.fnUntraced(function* (ids: ReadonlyArray<TrialId>) {
  const writer = yield* Writer;
  yield* writer
    .update(productTrials)
    .set({ endsAt: null })
    .where(inArray(productTrials.id, [...ids]));
  yield* Effect.forEach(ids, endTrial, { discard: true });
});

/** Deletes the account of a trial now, or as soon as its server does that. */
const settle = (id: TrialId) => Effect.catchTag(clear(id), "ModuleError", () => operation(order([id])));

/** The trials of a product that may have an account. */
const standing = Effect.fnUntraced(function* (productId: ProductId) {
  const { read } = yield* Database;
  const trials = yield* read.query.productTrials.findMany({
    columns: { id: true },
    where: { productId, goneAt: { isNull: true } },
  });
  return Array.map(trials, Struct.get("id"));
});

/**
 * Tries a product, and answers with the ID of the trial once it is known how that went. The account of an earlier trial
 * makes room before, as a server has a domain only once.
 */
export const run = Effect.fn("Trials.run")(function* (productId: ProductId, input: TrialInput) {
  yield* Effect.forEach(yield* inquiry(standing(productId)), (id) => alone(id)(settle(id)), { discard: true });
  const trial = yield* operation(begin(productId, input));
  const { id } = trial;
  yield* Effect.gen(function* () {
    const answer = yield* Effect.result(attempt(trial));
    yield* change(id, { result: Result.isSuccess(answer) ? "passed" : "failed" });
    // What has not become an account is nothing to look at.
    if (!isMade(yield* find(id))) yield* settle(id);
  }).pipe(alone(id));
  return id;
});

/** Orders that the accounts go whose time is over. */
export const orderEnds = Effect.gen(function* () {
  const due = yield* inquiry(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { now } = yield* Office;
      return yield* read.query.productTrials.findMany({ columns: { id: true }, where: { endsAt: { lte: now } } });
    }),
  );
  const ids = Array.map(due, Struct.get("id"));
  if (Array.isReadonlyArrayNonEmpty(ids)) yield* operation(order(ids));
}).pipe(Effect.withSpan("Trials.orderEnds"));

const shown = {
  columns: {
    id: true,
    domain: true,
    username: true,
    startedAt: true,
    steps: true,
    result: true,
    endsAt: true,
    goneAt: true,
  },
  with: { admin: { columns: { name: true } }, server: { columns: { id: true, name: true } } },
} as const;

const shownOf = ({
  admin,
  ...trial
}: Omit<TrialView, "admin"> & { readonly admin: { readonly name: string } | null }) => ({
  ...trial,
  admin: admin?.name ?? null,
});

/** The trials of a product, the latest first. */
export const list = Effect.fn("Trials.list")(function* (productId: ProductId) {
  const { read } = yield* Database;
  yield* asked(read.query.products.findFirst({ where: { id: productId }, columns: { id: true } }));
  const trials = yield* read.query.productTrials.findMany({
    ...shown,
    where: { productId },
    orderBy: { startedAt: "desc", id: "desc" },
  });
  return Array.map(trials, shownOf);
});

export const view = Effect.fn("Trials.view")(function* (productId: ProductId, id: TrialId) {
  const { read } = yield* Database;
  return shownOf(yield* asked(read.query.productTrials.findFirst({ ...shown, where: { id, productId } })));
});

/** The name of the product of a trial, by which staff know it. */
export const nameOf = Effect.fn("Trials.nameOf")(function* (id: TrialId) {
  const { read } = yield* Database;
  const { translate } = yield* officeWording;
  const { product } = yield* asked(
    read.query.productTrials.findFirst({ where: { id }, columns: {}, with: { product: { columns: { name: true } } } }),
  );
  return translate(product.name);
});

/** Ends a trial of a product before its time. */
export const endOf = Effect.fn("Trials.endOf")(function* (productId: ProductId, id: TrialId) {
  yield* inquiry(view(productId, id));
  yield* end(id);
});

/** The names of the accounts that trials have at a server, which nobody misses a service for. */
export const accountsAt = Effect.fn("Trials.accountsAt")(function* (serverId: ServerId) {
  const { read } = yield* Database;
  const trials = yield* read.query.productTrials.findMany({
    where: { serverId, goneAt: { isNull: true } },
    columns: { username: true },
  });
  return Array.map(trials, Struct.get("username"));
});
