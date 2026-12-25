/**
 * How something is done to a domain at its registrar, in the same three steps
 * as at a panel (see `Provisioning.ts`): a short transaction looks whether it
 * may be done, the registrar is asked outside of any, and a second one records
 * what came of it.
 */
import { Array, Effect, Predicate, Schema } from "effect";

import type { Activity, DomainAction } from "#domain/Activity";
import type { Refused } from "#domain/Errors";
import type { CustomerId, DomainId } from "#domain/Ids";
import type { DomainJob } from "#domain/Job";
import { Ability } from "#domain/Modules";

import { Actor, asCustomer } from "./Actor.ts";
import * as Domains from "./Domains.ts";
import { registrar } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { refuse } from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import { type ModuleError, refused } from "./modules/ModuleError.ts";
import type { Nature, Registrar } from "./modules/Registrar.ts";
import { auditAccount, inquiry, ofAccount, Office, operation, withAccount } from "./Operation.ts";
import { abilitiesOf, registrarOf } from "./plugins/Registry.ts";

/** A domain and whose it is. One that belongs to someone else is not found. */
export interface Subject {
  readonly customerId: CustomerId;
  readonly id: DomainId;
}

/** The registrar of a domain. Without one staff do what is to be done. */
const registrarAt = ({ registrar: name }: Domains.Domain) =>
  Predicate.isNull(name)
    ? refuse("module_unavailable")
    : Effect.map(Effect.all([registrarOf(name), Modules.registrar(name)]), ([{ nature }, opened]) => ({
        name,
        nature,
        opened,
      }));

/** What only some registrars can do. Nobody is offered it elsewhere, so its absence here is the mistake of a driver. */
export const offered = <A>(extra: A | undefined) =>
  Predicate.isUndefined(extra) ? refused("The registrar does not offer this.") : Effect.succeed(extra);

/** Refuses what makes no sense for a domain as it is now. */
export const inState = (action: DomainAction) => (domain: Domains.Domain) =>
  Domains.isInState(action, domain) ? Effect.void : refuse("domain_not_in_state");

/** Refuses what whoever acts cannot have done with a domain, and says why. */
export const allow = (action: DomainAction) =>
  Effect.fn("Registrars.allow")(function* (domain: Domains.Domain) {
    const { settings } = yield* Office;
    const actor = yield* Actor;
    if (asCustomer(actor) && !Array.contains(Domains.forCustomers(settings), action)) {
      return yield* refuse("only_staff");
    }
    yield* inState(action)(domain);
    if (!Schema.is(Ability)(action)) return undefined;
    const abilities = yield* abilitiesOf(domain.registrar);
    return abilities === null || !Array.contains(abilities, action) ? yield* refuse("module_unavailable") : undefined;
  });

interface Action<P, A, E1, R1, E2, R2> {
  readonly name: DomainAction;
  /** Collects what the registrar is told. */
  readonly begin: (domain: Domains.Domain) => Effect.Effect<P, E1, R1>;
  readonly ask: (registrar: Registrar, prepared: P) => Effect.Effect<A, ModuleError | Refused>;
  /** Records the answer. The domain may have changed since the action began. */
  readonly record: (domain: Domains.Domain, answer: A) => Effect.Effect<unknown, E2, R2>;
  /** What the log says if that is more than what was done. Nothing if nothing came of it. */
  readonly noted?: (domain: Domains.Domain, answer: A) => Activity | null;
}

const acted =
  (action: DomainAction) =>
  (domain: Domains.Domain): Activity | null =>
    action === "sync" ? null : { _tag: "DomainActed", ...Domains.reference(domain), action };

export const perform = <P, A, E1, R1, E2, R2>(
  { customerId, id }: Subject,
  { ask, begin, name, noted = acted(name), record }: Action<P, A, E1, R1, E2, R2>,
) =>
  Effect.gen(function* () {
    const { domain, prepared } = yield* inquiry(
      ofAccount(customerId)(
        Effect.gen(function* () {
          const found = yield* Domains.domainOf(id);
          yield* allow(name)(found);
          return { domain: found, prepared: yield* begin(found) };
        }),
      ),
    );
    const { name: module, opened } = yield* registrarAt(domain);
    const answer = yield* ask(opened, prepared).pipe(Modules.logged(module, name, domain.name, about(domain)));
    // Another customer may have taken it over in the meantime.
    yield* operation(
      Domains.withOwnerOf(id)(
        Effect.gen(function* () {
          yield* record(yield* Domains.domainFrom(id), answer);
          yield* Domains.settle(id);
          const activity = noted(domain, answer);
          if (activity !== null) yield* auditAccount(activity);
        }),
      ),
    );
    return answer;
  }).pipe(exclusively(`domain:${id}`), Effect.withSpan(`Registrars.${name}`));

const about = ({ customerId, id }: Domains.Domain): Modules.Concern => ({
  customerId,
  matters: [{ _tag: "Domain", id }],
});

/** Asks the registrar of a domain about it, if that is allowed. Nothing changes. The log has it as `action`. */
export const consult = Effect.fn("Registrars.consult")(function* <A, E, R>(
  { customerId, id }: Subject,
  action: string,
  check: (domain: Domains.Domain) => Effect.Effect<unknown, E, R>,
  ask: (registrar: Registrar, domain: Domains.Domain, nature: Nature) => Effect.Effect<A, ModuleError>,
) {
  const domain = yield* inquiry(ofAccount(customerId)(Effect.tap(Domains.domainOf(id), check)));
  const { name: module, nature, opened } = yield* registrarAt(domain);
  return yield* ask(opened, domain, nature).pipe(Modules.logged(module, action, domain.name, about(domain)));
});

/** A domain of the account, as whoever does something with it finds it. */
export const domainAt = ({ customerId, id }: Subject) => inquiry(ofAccount(customerId)(Domains.domainOf(id)));

/**
 * Changes the record of a domain that has no registrar here. The job comes to
 * nothing, so that staff get it to do by hand.
 */
export const byHand = <E, R>(
  { customerId, id }: Subject,
  work: Extract<DomainJob, "contacts" | "nameservers">,
  change: (domain: Domains.Domain) => Effect.Effect<unknown, E, R>,
) =>
  operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const domain = yield* Domains.domainFrom(id);
        yield* inState(work)(domain);
        yield* change(domain);
        yield* registrar(id, work);
        return yield* auditAccount({ _tag: "DomainActed", ...Domains.reference(domain), action: work });
      }),
    ),
  );
