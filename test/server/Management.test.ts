import { assert, describe, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Ref, Schema, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { Agreed } from "#domain/Discount";
import { onlyRegistrant, type Registrant } from "#domain/Registrant";
import { CountryCode, Email, HostName } from "#domain/Text";
import { HostInput, Ipv4, RegistryTag, ZoneInput, ZoneRecord } from "#domain/Zone";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as DomainExtras from "#server/DomainExtras";
import * as Domains from "#server/Domains";
import { explained, summarized } from "#server/http/Elsewhere";
import * as Management from "#server/Management";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Registration from "#server/Registration";
import * as Renewals from "#server/Renewals";

import * as World from "../support/world.ts";

const name = HostName.make("example.com");

const asCustomer =
  ({ customerId }: Domains.Domain) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(World.ownerOf(customerId), (owner) =>
      Effect.provideService(effect, Actor, { ...owner, contactId: null, ip: "" }),
    );

const host = (label: string, address: string) =>
  HostInput.make({ label: HostInput.fields.label.make(label), addresses: [Ipv4.make(address)] });

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a record.
const record = Schema.decodeSync(ZoneRecord);

const person = (email: string): Registrant => ({ ...World.registrant, email: Email.make(email) });

/** The addresses of the contacts that the registry has. */
const emails = Effect.map(World.knownAt(name), ({ contacts: { admin, billing, registrant, tech } }) =>
  Array.map([registrant, admin, tech, billing], ({ email }) => email),
);

const heard = (call: string) => World.Outside.use(({ calls }) => Effect.map(Ref.get(calls), Array.contains(call)));

const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => ("rule" in error ? error.rule : error._tag));

describe("Domains at their registrar", () => {
  layer(World.layer, { buildPerTest: true })((test) => {
    test.effect("have one contact in every role, until somebody else looks after one", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding();
        assert.deepStrictEqual(yield* emails, Array.replicate("ada@example.com", 4));
        const tech = person("tech@example.net");
        yield* Management.setContacts(domain, { ...onlyRegistrant(person("new@example.com")), tech });
        assert.deepStrictEqual(yield* emails, [
          "new@example.com",
          "new@example.com",
          "tech@example.net",
          "new@example.com",
        ]);
        assert.strictEqual((yield* World.domainNow(domain.id)).registrant.email, "new@example.com");

        const { contacts, hasOthers } = yield* Management.contacts(domain).pipe(asCustomer(domain));
        assert.isTrue(hasOthers);
        assert.isNull(contacts.admin);
        assert.strictEqual(contacts.tech?.email, "tech@example.net");
      }),
    );

    test.effect("are looked after by the operator where that is set, and customers neither see nor change it", () =>
      Effect.gen(function* () {
        yield* World.setRules({ domainContact: person("domains@provider.example") });
        const { domain } = yield* World.holding();
        const operator = Array.replicate("domains@provider.example", 3);
        assert.deepStrictEqual(yield* emails, ["ada@example.com", ...operator]);

        const { contacts, hasOthers } = yield* Management.contacts(domain).pipe(asCustomer(domain));
        assert.isFalse(hasOthers);
        assert.deepStrictEqual([contacts.admin, contacts.tech, contacts.billing], [null, null, null]);

        const admin = person("me@example.com");
        const wanted = { ...onlyRegistrant(person("new@example.com")), admin };
        yield* Management.setContacts(domain, wanted).pipe(asCustomer(domain));
        assert.deepStrictEqual(yield* emails, ["new@example.com", ...operator]);
        yield* Management.setContacts(domain, wanted);
        assert.deepStrictEqual(yield* emails, ["new@example.com", "me@example.com", ...Array.drop(operator, 1)]);
      }),
    );

    test.effect("get the contact of the operator also when a transfer has brought them", () =>
      Effect.gen(function* () {
        yield* World.setRules({ domainContact: person("domains@provider.example") });
        const { domain } = yield* World.holding({ kind: "transfer" });
        const { contacts } = World.registered();
        yield* World.atRegistrar(name, { status: "active", contacts });
        yield* Registration.sync(domain);
        yield* World.work;
        assert.deepStrictEqual(yield* emails, ["ada@example.com", ...Array.replicate("domains@provider.example", 3)]);
      }),
    );

    test.effect("tell customers what the registrar knows, and no other customer", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding();
        const known = yield* Registration.information(domain).pipe(asCustomer(domain));
        World.isWith(known, { status: "active", isLocked: true });
        const other = yield* World.addCustomer("Grace Hopper");
        const foreign = { customerId: other.id, id: domain.id };
        assert.strictEqual(yield* ruleOf(Registration.information(foreign)), "NotFound");
        assert.strictEqual(yield* ruleOf(Management.contacts(foreign)), "NotFound");
        assert.strictEqual(yield* ruleOf(Management.remove(foreign)), "NotFound");
      }),
    );

    test.effect("have name servers of their own", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding();
        yield* Management.setHost(domain, host("ns1", "203.0.113.1"));
        yield* Management.setHost(domain, host("ns2", "203.0.113.2"));
        yield* Management.setHost(domain, host("ns1", "203.0.113.3"));
        yield* Management.removeHost(domain, HostInput.fields.label.make("ns2"));
        assert.deepStrictEqual(yield* Management.hosts(domain), {
          hosts: [{ ...host("ns1", "203.0.113.3"), domains: 0 }],
        });
        assert.deepStrictEqual((yield* World.knownAt(name)).hosts, [
          { name: HostName.make("ns1.example.com"), addresses: [Ipv4.make("203.0.113.3")] },
        ]);
      }),
    );

    test.effect("have records and forward mail while that is paid for", () =>
      Effect.gen(function* () {
        yield* World.charge({ records: Amount.make(100), forwards: Amount.make(100) });
        const { domain } = yield* World.holding({ extras: ["records"] });
        const { records } = ZoneInput.make({
          records: [
            { _tag: "A", host: "@", ttl: 14_400, address: Ipv4.make("203.0.113.7") },
            { _tag: "MX", host: "@", ttl: 14_400, target: HostName.make("mail.example.net"), priority: 10 },
          ],
        });
        yield* Management.setRecords(domain, { records }).pipe(asCustomer(domain));
        World.isWith(yield* World.knownAt(name), { records });
        const zone = yield* Management.records(domain).pipe(asCustomer(domain));
        World.isWith(zone, { isServed: true, records, kinds: ["A", "AAAA", "CNAME", "MX", "TXT"] });

        const forwards = [{ mailbox: "info", target: Email.make("ada@example.com") }];
        assert.strictEqual(yield* ruleOf(Management.setForwards(domain, { forwards })), "domain_extra_missing");
        assert.strictEqual(yield* ruleOf(Management.forwards(domain)), "domain_extra_missing");
        yield* World.onAccount(
          domain.customerId,
          DomainExtras.settle(domain.id, [{ extra: "forwards", agreed: Agreed.make(0) }]),
        );
        yield* Management.setForwards(domain, { forwards }).pipe(asCustomer(domain));
        World.isWith(yield* Management.forwards(domain), { isServed: true, forwards, awaited: [] });

        // The records stay at the registrar, so that a website stays where it is.
        assert.strictEqual(yield* ruleOf(Management.records(domain)), "domain_extra_missing");
        World.isWith(yield* World.knownAt(name), { records });
        const other = yield* World.addCustomer("Grace Hopper");
        const foreign = { customerId: other.id, id: domain.id };
        assert.strictEqual(yield* ruleOf(Management.forwards(foreign)), "NotFound");
        assert.strictEqual(yield* ruleOf(Management.setRecords(foreign, { records })), "NotFound");
      }),
    );

    test.effect("change single records, as long as nobody else has changed them", () =>
      Effect.gen(function* () {
        yield* World.charge({ records: Amount.make(100), forwards: Amount.make(100) });
        const { domain } = yield* World.holding({ extras: ["records", "forwards"] });
        const web = record({ _tag: "A", host: "@", ttl: 3600, address: "203.0.113.7" });
        const mail = record({ _tag: "MX", host: "@", ttl: 3600, target: "mail.example.net", priority: 10 });
        const moved = record({ _tag: "A", host: "@", ttl: 3600, address: "203.0.113.8" });
        const alias = record({ _tag: "CNAME", host: "@", ttl: 3600, target: "example.net" });
        yield* Management.setRecords(domain, ZoneInput.make({ records: [web, mail] }));
        const change = (removed: ReadonlyArray<ZoneRecord>, added: ReadonlyArray<ZoneRecord>) =>
          Management.changeRecords(domain, { removed, added }).pipe(asCustomer(domain));

        yield* change([web], [moved]);
        World.isWith(yield* World.knownAt(name), { records: [mail, moved] });
        assert.strictEqual(yield* ruleOf(change([web], [])), "zone_changed");
        assert.strictEqual(yield* ruleOf(change([], [alias])), "zone_hindered");
        assert.strictEqual(yield* ruleOf(change([], [moved])), "zone_hindered");
        World.isWith(yield* World.knownAt(name), { records: [mail, moved] });

        const said = yield* Database.use(({ read }) =>
          read.query.activities.findMany({ columns: { activity: true }, orderBy: { id: "asc" } }),
        );
        assert.deepStrictEqual(
          Array.filter(Array.map(said, Struct.get("activity")), ({ _tag }) => _tag === "ZoneChanged"),
          [
            { _tag: "ZoneChanged", ...Domains.reference(domain), removed: [], added: [web, mail] },
            { _tag: "ZoneChanged", ...Domains.reference(domain), removed: [web], added: [moved] },
          ],
        );

        const toAda = { mailbox: "info", target: Email.make("ada@example.org") };
        const toGrace = { mailbox: "info", target: Email.make("grace@example.org") };
        yield* Management.changeForwards(domain, { removed: [], added: [toAda] });
        yield* Management.changeForwards(domain, { removed: [toAda], added: [toGrace] });
        World.isWith(yield* Management.forwards(domain), { forwards: [toGrace] });
        assert.strictEqual(
          yield* ruleOf(Management.changeForwards(domain, { removed: [toAda], added: [] })),
          "zone_changed",
        );
      }),
    );

    test.effect("keep a name server that other domains of the account use", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding();
        yield* Management.setHost(domain, host("ns1", "203.0.113.1"));
        yield* Management.setHost(domain, host("ns2", "203.0.113.2"));
        yield* Management.setNameservers(domain, [HostName.make("ns1.example.com"), HostName.make("ns.example.net")]);
        const { hosts } = yield* Management.hosts(domain);
        assert.sameDeepMembers(
          [...(hosts ?? [])],
          [
            { ...host("ns1", "203.0.113.1"), domains: 1 },
            { ...host("ns2", "203.0.113.2"), domains: 0 },
          ],
        );
        assert.strictEqual(yield* ruleOf(Management.removeHost(domain, HostInput.fields.label.make("ns1"))), "in_use");
      }),
    );

    test.effect("go back to the name servers of the registrar, which says which those are", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding();
        const elsewhere = [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")] as const;
        yield* Management.setNameservers(domain, elsewhere);
        assert.deepStrictEqual((yield* World.domainNow(domain.id)).nameservers, elsewhere);
        yield* Management.setNameservers(domain, null);
        const { nameservers } = yield* World.domainNow(domain.id);
        assert.deepStrictEqual(nameservers, (yield* World.knownAt(name)).nameservers);
        assert.notDeepEqual(nameservers, elsewhere);
      }),
    );

    test.effect("leave at once with the tag of another provider, if customers may do that", () =>
      Effect.gen(function* () {
        yield* operation(World.addExtension(".co.uk", {}));
        const { domain } = yield* World.holding({ name: "example.co.uk" }, { registrar: "resellerclub" });
        const tag = RegistryTag.make("OTHER-TAG");
        yield* World.setRules({ customersRelease: false });
        assert.strictEqual(yield* ruleOf(Management.release(domain, tag).pipe(asCustomer(domain))), "only_staff");
        assert.isFalse(yield* heard("release OTHER-TAG example.co.uk"));
        yield* World.setRules({ customersRelease: true });
        yield* Management.release(domain, tag).pipe(asCustomer(domain));
        assert.isTrue(yield* heard("release OTHER-TAG example.co.uk"));
        World.isWith(yield* World.domainNow(domain.id), { status: "transferred_away" });
      }),
    );

    test.effect("are deleted by staff, and by customers only if that is allowed to them", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding({}, { registrar: "resellerclub" });
        assert.strictEqual(yield* ruleOf(Management.remove(domain).pipe(asCustomer(domain))), "only_staff");
        yield* Management.remove(domain);
        World.isWith(yield* World.domainNow(domain.id), { status: "cancelled" });
        assert.strictEqual(yield* ruleOf(Management.remove(domain)), "domain_not_in_state");
      }),
    );

    test.effect("are not asked for what their registrar cannot do", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding();
        assert.strictEqual(yield* ruleOf(Management.remove(domain)), "module_unavailable");
        const { actions } = yield* inquiry(Domains.staffView(domain.id));
        assert.include(actions, "hosts");
        assert.notInclude(actions, "removal");
        assert.notInclude(actions, "release");
      }),
    );
  });

  layer(World.layer, { buildPerTest: true })("that are not at one", (test) => {
    test.effect("give staff the work to do when their contacts or name servers change", () =>
      Effect.gen(function* () {
        const { domain } = yield* World.holding({}, { registrar: null });
        yield* operation(Writer.use((writer) => writer.update(tables.domains).set({ status: "active" })));
        const before = (yield* World.failures).length;
        yield* Management.setContacts(domain, onlyRegistrant(person("new@example.com"))).pipe(asCustomer(domain));
        yield* Management.setNameservers(domain, [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")]);
        yield* World.work;
        const now = yield* World.domainNow(domain.id);
        assert.strictEqual(now.registrant.email, "new@example.com");
        assert.lengthOf(now.nameservers, 2);
        const failures = Array.drop(yield* World.failures, before);
        assert.deepStrictEqual<unknown>(
          Array.map(failures, ({ job, trouble }) => ({ job, trouble })),
          Array.map(["contacts", "nameservers"], (work) => ({
            job: { _tag: "Registrar", domainId: domain.id, work },
            trouble: { _tag: "Rule", rule: "module_unavailable", detail: null },
          })),
        );
        const { actions } = yield* inquiry(Domains.staffView(domain.id));
        assert.sameMembers([...actions], ["contacts", "nameservers"]);
      }),
    );
  });

  layer(World.layer, { buildPerTest: true })("many at once", (test) => {
    /** Two domains of one customer, of which the second is about to be deleted by its registry. */
    const two = Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const { invoice } = yield* World.order(customer.id, {
        domains: [World.cartDomain("one.com"), World.cartDomain("two.com")],
      });
      yield* World.pay(invoice, "domains");
      yield* World.work;
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.domains)
            .set({ status: "redemption" })
            .where(eq(tables.domains.name, HostName.make("two.com"))),
        ),
      );
      const { read } = yield* Database;
      const ids = Array.map(yield* read.query.domains.findMany({ orderBy: { name: "asc" } }), ({ id }) => id);
      const owner = yield* World.ownerOf(customer.id);
      const asOwner = Effect.provideService(Actor, { ...owner, contactId: null, ip: "" });
      return { customer, ids, asOwner };
    });

    test.effect("are changed one by one, each as far as it can be", () =>
      Effect.gen(function* () {
        const { asOwner, customer, ids } = yield* two;
        const { entries } = yield* inquiry(ofAccount(customer.id)(Domains.list({})));
        assert.deepStrictEqual(
          Array.map(entries, ({ name: domain, together }) => `${domain}: ${Array.join(together, " ")}`),
          ["two.com: ", "one.com: nameservers lock unlock contacts"],
        );

        const domains = yield* inquiry(Domains.subjectsOf(ids, customer.id));
        const outcomes = yield* Management.changeMany(domains, { _tag: "Lock", isLocked: false }, summarized).pipe(
          asOwner,
        );
        assert.deepStrictEqual(
          Array.map(outcomes, ({ name: domain, refused }): readonly [string, typeof refused] => [domain, refused]),
          [
            ["one.com", null],
            ["two.com", { rule: "domain_not_in_state" }],
          ],
        );
        assert.isTrue(yield* heard("unlock one.com"));
        assert.isFalse(yield* heard("unlock two.com"));

        yield* Management.changeMany(domains, { _tag: "AutoRenew", isAutomatic: false }, summarized).pipe(asOwner);
        const renewing = yield* Effect.forEach(ids, (id) =>
          Effect.map(World.domainNow(id), ({ autoRenew }) => autoRenew),
        );
        assert.deepStrictEqual(renewing, [false, false]);
      }),
    );

    test.effect("get the same contacts, or none of them any if those are wrong", () =>
      Effect.gen(function* () {
        const { asOwner, customer, ids } = yield* two;
        yield* operation(Writer.use((writer) => writer.update(tables.domains).set({ status: "active" })));
        const domains = yield* inquiry(Domains.subjectsOf(ids, customer.id));
        const give = (registrant: Registrant) =>
          Management.changeMany(domains, { _tag: "Contacts", contacts: onlyRegistrant(registrant) }, summarized).pipe(
            asOwner,
          );
        const known = Effect.forEach(["one.com", "two.com"], (domain) =>
          Effect.map(World.knownAt(HostName.make(domain)), ({ contacts }) => contacts.registrant.email),
        );
        const before = yield* known;

        const { address } = World.registrant;
        const nowhere = {
          ...person("new@example.com"),
          address: { ...address, country: CountryCode.make("US"), area: "Nowhere" },
        };
        assert.strictEqual(yield* ruleOf(give(nowhere)), "address_area_unknown");
        assert.deepStrictEqual(yield* known, before);

        const outcomes = yield* give(person("new@example.com"));
        assert.deepStrictEqual(Array.map(outcomes, Struct.get("refused")), [null, null]);
        assert.deepStrictEqual(yield* known, ["new@example.com", "new@example.com"]);
      }),
    );

    test.effect("tell staff what the registrar said of each that it refused, and customers only that it did", () =>
      Effect.gen(function* () {
        const { asOwner, ids } = yield* two;
        const domains = Array.take(yield* inquiry(Domains.subjectsOf(ids)), 1);
        const { trouble } = yield* World.Outside;
        yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "The registry keeps its lock." }));
        const refusedTo = (said: typeof explained) =>
          Management.changeMany(domains, { _tag: "Lock", isLocked: false }, said).pipe(
            asOwner,
            Effect.map(Array.map(({ refused }) => refused)),
          );
        assert.deepStrictEqual(yield* refusedTo(explained), [
          { rule: "module_refused", detail: "The registry keeps its lock." },
        ]);
        assert.deepStrictEqual(yield* refusedTo(summarized), [{ rule: "module_refused" }]);
      }),
    );

    test.effect("are only those of the customer", () =>
      Effect.gen(function* () {
        const { ids } = yield* two;
        const other = yield* World.addCustomer("Grace Hopper");
        assert.strictEqual(yield* ruleOf(inquiry(Domains.subjectsOf(ids, other.id))), "NotFound");
        assert.lengthOf(yield* inquiry(Domains.subjectsOf(ids)), 2);
      }),
    );

    test.effect("are asked about together, of which those that can be renewed are told", () =>
      Effect.gen(function* () {
        const { customer, ids } = yield* two;
        yield* operation(
          Writer.use((writer) =>
            writer
              .update(tables.domains)
              .set({ status: "cancelled" })
              .where(eq(tables.domains.name, HostName.make("two.com"))),
          ),
        );
        const { entries } = yield* World.onAccount(customer.id, Renewals.renewable({ domains: ids }));
        assert.deepStrictEqual(
          Array.map(entries, ({ name: domain, offers }) => `${domain} ${offers[0]?.years}`),
          ["one.com 1"],
        );
      }),
    );
  });
});
