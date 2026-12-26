import { assert, describe, it, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Exit,
  Function,
  Layer,
  Option,
  Predicate,
  Redacted,
  Schema,
  String,
} from "effect";
import { HttpServer } from "effect/http";
import { HttpApi } from "effect/http-api";

import { needOfCustomer, WithinWebsite } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { CalendarDate } from "#domain/CalendarDate";
import { allRights, isCopied, isOfWebsites, type Rights } from "#domain/ContactRights";
import { Refused } from "#domain/Errors";
import type { ContactId, CustomerId, ServiceId, UserId } from "#domain/Ids";
import type { Message } from "#domain/Message";
import { OrderToQuote } from "#domain/Orders";
import { Email, HostName } from "#domain/Text";
import { AccountMailKind, ContactPermission } from "#domain/Vocabulary";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import * as Joining from "#server/Joining";
import { addressesOf } from "#server/mail/Readers";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as Provisioning from "#server/Provisioning";
import * as Reach from "#server/Reach";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import { Vault } from "#server/security/Vault";
import * as Sessions from "#server/Sessions";
import * as Support from "#server/Support";

import { cookieOf, send } from "../support/calls.ts";
import * as Desk from "../support/desk.ts";
import { blank } from "../support/projects.ts";
import * as World from "../support/world.ts";

interface Called {
  readonly name: string;
  readonly method: string;
  readonly path: string;
  /** What it needs in an account, if it is for customers. */
  readonly need: ReturnType<typeof needOfCustomer>;
  readonly way: Option.Option<(typeof WithinWebsite)["Service"]>;
}

const all = Array.empty<Called>();
HttpApi.reflect(Api, {
  onGroup: Function.constVoid,
  onEndpoint: ({ endpoint: { identifier, method, path }, group, mergedAnnotations: annotations }) =>
    void all.push({
      name: `${group.identifier}.${identifier}`,
      method,
      path,
      need: needOfCustomer(method, annotations),
      way: Context.getOption(annotations, WithinWebsite),
    }),
});

/** What somebody who gets to one website only could call, if that said how it keeps to it. */
const aboutWebsites = Array.filter(all, ({ need }) => Option.exists(need, (one) => one === "any" || isOfWebsites(one)));

const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const services = Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer));

const enter = (id: UserId) => operation(Sessions.begin({ _tag: "User", id }, ["password"]));
const isIn = (token: Redacted.Redacted) => Effect.map(Sessions.customerOf(token, ""), Option.isSome);
const accountsOf = (id: UserId) => inquiry(Sessions.memberships(id));

const asMember =
  ({ id: contactId, userId: id }: { readonly id: ContactId; readonly userId: UserId }) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, Actor, { _tag: "User", id, contactId, ip: "" });

/** What a view of a service says that whoever reads it can reach at its panel. */
const Reaches = Schema.fromJsonString(
  Schema.Struct({
    abilities: Schema.Struct({ login: Schema.Boolean, password: Schema.NullOr(Schema.String) }),
    hasPassword: Schema.Boolean,
  }),
);

const one = HostName.make("one.com");
const two = HostName.make("two.com");

/** A service that is known by a domain, a ticket and a project about it, and the domain itself. */
const website = Effect.fnUntraced(function* (customerId: CustomerId, name: HostName) {
  yield* World.setRules({ projects: true, projectsShown: ["tasks", "messages", "time"] });
  const product = yield* World.addProduct({ prices: { monthly: 0 } });
  const { id: service } = yield* World.running(customerId, product);
  const { read } = yield* Database;
  yield* operation(
    Writer.use((writer) => writer.update(tables.services).set({ domain: name }).where(eq(tables.services.id, service))),
  );
  const { invoice } = yield* World.order(customerId, { domains: [World.cartDomain(name)] });
  yield* World.pay(invoice, name);
  yield* World.work;
  const { id: domain } = yield* known(read.query.domains.findFirst({ where: { name } }));
  const department = yield* Desk.addDepartment(`Desk of ${name}`);
  const subject = `Ticket about ${name}`;
  const { number: ticket } = yield* Desk.open(customerId, department, service);
  yield* operation(
    Writer.use((writer) => writer.update(tables.tickets).set({ subject }).where(eq(tables.tickets.number, ticket))),
  );
  const admin = yield* Desk.addAdmin(String.replace(".", "-")(name));
  const project = yield* operation(
    Projects.create(
      { ...blank, title: `Project about ${name}`, customerId, serviceId: service },
      {
        id: admin,
        permissions: ["all"],
      },
    ),
  ).pipe(Desk.asAdmin(admin));
  return { service, domain, ticket, project, website: name };
});

type Website = Effect.Success<ReturnType<typeof website>>;

const callOf = (name: string) =>
  Effect.fromOption(Array.findFirst(aboutWebsites, (called) => called.name === name)).pipe(Effect.orDie);

/** The address of a call about something of a website. */
const pathOf = ({ path, way }: Called, about: Website): string => {
  const record = Option.getOrThrow(way);
  const [of, ...others] = String.split(/:[a-zA-Z]+/g)(path);
  const leading = record === "itself" ? about.service : about[record];
  return Array.join([of, ...Array.flatMap(others, (part, place) => [place === 0 ? leading : about.service, part])], "");
};

describe("A call that somebody could make who gets to one website only", () => {
  it("says how it keeps to it, or is closed to them", () => {
    const closed = Array.filter(aboutWebsites, ({ way }) => Option.isNone(way));
    assert.deepStrictEqual(
      Array.map(closed, ({ name }) => name),
      [],
    );
  });
});

layer(services, { buildPerTest: true })("Somebody who gets to one website only", (test) => {
  test.effect("learns nothing of the others", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const theirs = yield* website(customerId, one);
      const other = yield* website(customerId, two);
      const permissions = Array.filter(ContactPermission.literals, isOfWebsites);
      const member = yield* Desk.addMember(customerId, { rights: { ...allRights, permissions, website: one } });
      const headers = { cookie: cookieOf("customer", yield* enter(member.userId)) };
      const answerOf = Effect.fnUntraced(function* (called: Called, about: Website) {
        const answer = yield* send(pathOf(called, about), { method: called.method, headers });
        return { status: answer.status, text: yield* Effect.promise(() => answer.text()) };
      });

      const named = Array.filter(aboutWebsites, ({ way }) => Option.exists(way, (kind) => kind !== "itself"));
      yield* Effect.forEach(named, (called) =>
        Effect.gen(function* () {
          const { status, text } = yield* answerOf(called, other);
          assert.strictEqual(status, 404, called.name);
          assert.notInclude(text, two, called.name);
        }),
      );
      // What is theirs is there all the same.
      const records = [
        "services.get",
        "services.site",
        "domains.get",
        "domains.named",
        "tickets.get",
        "ownProjects.get",
      ];
      yield* Effect.forEach(records, (name) =>
        Effect.gen(function* () {
          assert.strictEqual((yield* answerOf(yield* callOf(name), theirs)).status, 200, name);
        }),
      );

      const lists = Array.filter(
        aboutWebsites,
        ({ method, way }) => method === "GET" && Option.contains(way, "itself"),
      );
      const seen = yield* Effect.forEach(lists, (called) =>
        Effect.gen(function* () {
          const about = (of: Website) => ({ ...called, path: `${called.path}?language=en&about=${of.service}` });
          const { status, text } = yield* answerOf(about(theirs), theirs);
          assert.strictEqual(status, 200, called.name);
          const shown = `${text} ${(yield* answerOf(about(other), other)).text}`;
          Array.forEach([two, other.service, other.domain, other.ticket, other.project], (secret) => {
            assert.notInclude(shown, secret, called.name);
          });
          return text;
        }),
      );
      Array.forEach([one, theirs.service, theirs.domain, theirs.ticket, theirs.project], (own) => {
        assert.isTrue(Array.some(seen, String.includes(own)), own);
      });
    }),
  );

  test.effect("is told no price for what belongs to the others", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const theirs = yield* website(customerId, one);
      const other = yield* website(customerId, two);
      const permissions = Array.filter(ContactPermission.literals, isOfWebsites);
      const member = yield* Desk.addMember(customerId, { rights: { ...allRights, permissions, website: one } });
      const headers = { cookie: cookieOf("customer", yield* enter(member.userId)) };
      const renewing = Effect.fnUntraced(function* (domainId: string) {
        const cart = { products: [], domains: [], renewedServices: [], promotion: null };
        const body = { ...cart, renewals: [{ domainId, years: 1 }] };
        const answer = yield* send("/api/store/quotes?language=en", { method: "POST", headers, body });
        return yield* Effect.promise(() => answer.text());
      });
      assert.include(yield* renewing(theirs.domain), one);
      assert.notInclude(yield* renewing(other.domain), two);
    }),
  );

  test.effect("asks for no order for the account, as others may who do not order", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { read } = yield* Database;
      const statusFor = Effect.fnUntraced(function* (email: string, scope: HostName | null) {
        const permissions = ["services"] as const;
        const { userId } = yield* Desk.addMember(customerId, {
          email: Email.make(email),
          rights: { ...allRights, permissions, website: scope },
        });
        const body = yield* Schema.encodeEffect(Schema.toCodecJson(OrderToQuote))({
          cart: { products: [World.cartProduct(plan)], domains: [], promotion: null },
          registrant: null,
          notes: "",
          referrer: null,
          note: "",
          days: 14,
          language: "en",
          recipient: null,
        });
        const headers = { cookie: cookieOf("customer", yield* enter(userId)) };
        return (yield* send("/api/quotes", { method: "POST", headers, body })).status;
      });
      assert.strictEqual(yield* statusFor("limited@example.org", one), 403);
      assert.deepStrictEqual(yield* read.query.quotes.findMany(), []);
      assert.strictEqual(yield* statusFor("technical@example.org", null), 200);
    }),
  );

  test.effect("sees a ticket of their own only as long as it is about nothing else", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const theirs = yield* website(customerId, one);
      const other = yield* website(customerId, two);
      const permissions = Array.filter(ContactPermission.literals, isOfWebsites);
      const member = yield* Desk.addMember(customerId, { rights: { ...allRights, permissions, website: one } });
      const headers = { cookie: cookieOf("customer", yield* enter(member.userId)) };
      const { read } = yield* Database;
      const { departmentId } = yield* known(read.query.tickets.findFirst({ where: { number: theirs.ticket } }));
      const { number } = yield* World.onAccount(
        customerId,
        Support.open({ ...Desk.question, departmentId, serviceId: null }, []),
      ).pipe(asMember(member), Effect.provideService(Reach.OnlyWebsite, { website: one, contactId: member.id }));
      const status = Effect.map(send(`/api/tickets/${number}?language=en`, { headers }), (answer) => answer.status);
      assert.strictEqual(yield* status, 200);
      // Staff find that it is about the other website.
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.tickets).set({ serviceId: other.service }).where(eq(tables.tickets.number, number)),
        ),
      );
      assert.strictEqual(yield* status, 404);
    }),
  );

  test.effect("changes nothing of the others, nor asks about them", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const theirs = yield* website(customerId, one);
      const other = yield* website(customerId, two);
      const permissions = Array.filter(ContactPermission.literals, isOfWebsites);
      const member = yield* Desk.addMember(customerId, { rights: { ...allRights, permissions, website: one } });
      const headers = { cookie: cookieOf("customer", yield* enter(member.userId)) };
      const post = (method: string, path: string, body: Schema.Json) => send(path, { method, headers, body });

      const others = Effect.all([World.serviceNow(other.service), World.domainNow(other.domain)]);
      const before = yield* others;
      const lists = { services: [other.service], domains: [other.domain] };
      yield* Effect.forEach([true, false], (isAutomatic) =>
        Effect.gen(function* () {
          yield* post("PUT", "/api/account/renewals/automatic", { ...lists, isAutomatic });
          const change = { _tag: "AutoRenew", isAutomatic };
          yield* post("POST", "/api/domains/many", { ids: [other.domain], change });
        }),
      );
      assert.deepStrictEqual(yield* others, before);
      // The same is done for what is theirs.
      const change = { _tag: "AutoRenew", isAutomatic: false };
      yield* post("POST", "/api/domains/many", { ids: [theirs.domain], change });
      World.isWith(yield* World.domainNow(theirs.domain), { autoRenew: false });

      const { read } = yield* Database;
      const { departmentId } = yield* known(read.query.tickets.findFirst({ where: { number: theirs.ticket } }));
      const asking = (serviceId: ServiceId | null) =>
        outcome(
          World.onAccount(customerId, Support.open({ ...Desk.question, departmentId, serviceId }, [])).pipe(
            asMember(member),
            Effect.provideService(Reach.OnlyWebsite, { website: one, contactId: member.id }),
          ),
        );
      assert.strictEqual(yield* asking(other.service), "NotFound");
      assert.strictEqual(yield* asking(theirs.service), "done");
      assert.strictEqual(yield* asking(null), "done");
    }),
  );

  test.effect("is let into no panel that would show them all of the account", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const theirs = yield* website(customerId, one);
      // At this panel a customer is one user, who gets into everything that is theirs there.
      const values = { module: "enhance", moduleSettings: { plan: "starter" } };
      const productId = yield* World.addProduct({ prices: { monthly: 0 }, values });
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const secret = yield* Vault.use((vault) => vault.seal("server", Redacted.make("token")));
          const server = { name: "Websites", module: "enhance", username: "org", secret, nameservers: [] };
          const hostname = HostName.make("enhance.example.net");
          const { id: serverId } = yield* known(
            first(
              writer
                .insert(tables.servers)
                .values({ ...server, hostname })
                .returning({ id: tables.servers.id }),
            ),
          );
          yield* writer
            .update(tables.services)
            .set({ productId, serverId })
            .where(eq(tables.services.id, theirs.service));
        }),
      );
      const permissions = Array.filter(ContactPermission.literals, isOfWebsites);
      const member = yield* Desk.addMember(customerId, { rights: { ...allRights, permissions, website: one } });
      const { read } = yield* Database;
      const { ownerId } = yield* known(read.query.customers.findFirst({ where: { id: customerId } }));
      const reachOf = Effect.fnUntraced(function* (id: UserId) {
        const headers = { cookie: cookieOf("customer", yield* enter(id)) };
        const answer = yield* send(`/api/services/${theirs.service}`, { headers });
        const { abilities, hasPassword } = yield* Effect.flatMap(
          Effect.promise(() => answer.text()),
          Schema.decodeEffect(Reaches),
        );
        return { headers, abilities, hasPassword };
      });

      const owner = yield* reachOf(yield* Effect.fromNullishOr(ownerId));
      assert.deepStrictEqual(owner.abilities, { login: true, password: "reader" });
      assert.isTrue(owner.hasPassword);
      const limited = yield* reachOf(member.userId);
      assert.deepStrictEqual(limited.abilities, { login: false, password: null });
      assert.isFalse(limited.hasPassword);
      const telling = outcome(World.onAccount(customerId, Provisioning.password(theirs.service)));
      assert.strictEqual(yield* telling, "done");
      const limit = { website: one, contactId: member.id };
      assert.strictEqual(yield* Effect.provideService(telling, Reach.OnlyWebsite, limit), "NotFound");
      const calls = [
        ["POST", "sign-ins"],
        ["PUT", "password"],
        ["POST", "new-password"],
      ] as const;
      yield* Effect.forEach(calls, ([method, path]) =>
        Effect.gen(function* () {
          const body = method === "PUT" ? { password: "Long-Enough-For-A-Panel-7" } : {};
          const answer = yield* send(`/api/services/${theirs.service}/${path}`, {
            method,
            headers: limited.headers,
            body,
          });
          assert.include(yield* Effect.promise(() => answer.text()), "module_unavailable", path);
        }),
      );
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Copies of mails for somebody who gets to one website only", (test) => {
  test.effect("are about that, and about nothing else of the account", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const theirs = yield* website(customerId, one);
      const other = yield* website(customerId, two);
      const permissions = ["services", "services.access", "domains", "support"] as const;
      const rights: Rights = { ...allRights, permissions, website: one };
      const { email, id } = yield* Desk.addMember(customerId, { rights, copies: ["product", "domain", "support"] });
      const isTold = (message: Message) =>
        Effect.map(inquiry(addressesOf(customerId, message)), (addresses) => Array.contains(addresses, email));
      const toldOf = ({ domain, service, ticket }: Website) =>
        Effect.gen(function* () {
          const { read } = yield* Database;
          const { id: ticketId } = yield* known(read.query.tickets.findFirst({ where: { number: ticket } }));
          const reply = yield* known(read.query.ticketReplies.findFirst({ where: { ticketId } }));
          return yield* Effect.all([
            isTold({ _tag: "ServiceWelcome", serviceId: service }),
            isTold({ _tag: "DomainRenewed", domainId: domain }),
            isTold({ _tag: "TicketReplied", replyId: reply.id }),
          ]);
        });
      assert.deepStrictEqual(yield* toldOf(theirs), [true, true, true]);
      assert.deepStrictEqual(yield* toldOf(other), [false, false, false]);

      const { read } = yield* Database;
      const order = yield* known(read.query.orders.findFirst({ where: { customerId } }));
      assert.isFalse(yield* isTold({ _tag: "OrderConfirmation", orderId: order.id }));

      const contact = yield* known(read.query.contacts.findFirst({ where: { id } }));
      const { address, company, language, phone, taxId } = contact;
      const details = { address, company, email, language, name: "Charles Babbage", phone, taxId, isPayer: false };
      const choosing = (copies: ReadonlyArray<AccountMailKind>) =>
        outcome(World.onAccount(customerId, Contacts.edit(id, { ...details, copies })));
      assert.strictEqual(yield* choosing(["invoice"]), "copies_beyond_website");
      assert.strictEqual(yield* choosing(["domain"]), "done");
    }),
  );

  test.effect("cannot even be written down for somebody who does not get them", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const rights: Rights = { ...World.rightsTo("services"), website: HostName.make("shop.example") };
      const held = yield* Effect.filter(AccountMailKind.literals, (kind) =>
        Desk.addContact(customerId, { email: Email.make(`${kind}@example.com`), rights, copies: [kind] }).pipe(
          Effect.exit,
          Effect.map(Exit.isSuccess),
        ),
      );
      assert.deepStrictEqual(held, Array.filter(AccountMailKind.literals, isCopied(rights)));
    }),
  );

  test.effect("get fewer when somebody is limited who was not before", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { website: name } = yield* website(customerId, one);
      const { id } = yield* Desk.addMember(customerId, {
        rights: World.rightsTo("services", "billing"),
        copies: ["invoice", "product"],
      });
      const rights: Rights = { ...World.rightsTo("services"), website: name };
      yield* World.onAccount(customerId, Contacts.editRights(id, rights));
      const [contact] = yield* inquiry(ofAccount(customerId)(Contacts.list));
      World.isWith(contact, { rights, copies: ["product"] });
    }),
  );
});

const day = (text: string) => CalendarDate.make(text);

layer(World.layer, { buildPerTest: true })("The time for which somebody is let in", (test) => {
  test.effect("ends for their session, their list of accounts and the copies of mails, and can be made longer", () =>
    Effect.gen(function* () {
      const { id: customerId, ownerId } = yield* World.addCustomer();
      const rights: Rights = { ...allRights, until: day("2025-01-20") };
      const member = yield* Desk.addMember(customerId, { rights, copies: ["support"] });
      const department = yield* Desk.addDepartment("Desk", { email: Email.make("desk@example.net") });
      const { id: ticket } = yield* Desk.open(customerId, department);
      const copied = inquiry(addressesOf(customerId, { _tag: "TicketClosed", ticketId: ticket, asksOpinion: false }));
      const stateOf = Effect.map(
        inquiry(ofAccount(customerId)(Contacts.list)),
        Array.map(({ state }) => state),
      );
      const token = yield* enter(member.userId);

      yield* World.setDay("2025-01-20");
      const last = yield* enter(member.userId);
      assert.isTrue(yield* isIn(last));
      assert.lengthOf(yield* accountsOf(member.userId), 1);
      assert.include(yield* copied, member.email);
      assert.deepStrictEqual(yield* stateOf, ["member"]);

      yield* World.setDay("2025-01-21");
      const next = yield* enter(member.userId);
      yield* Effect.forEach([token, last, next], (each) =>
        Effect.map(isIn(each), (is) => {
          assert.isFalse(is);
        }),
      );
      assert.deepStrictEqual(yield* accountsOf(member.userId), []);
      assert.strictEqual(yield* outcome(operation(Sessions.choose(member.userId, next, customerId))), "NotFound");
      assert.notInclude(yield* copied, member.email);
      assert.deepStrictEqual(yield* stateOf, ["over"]);

      const longer = Contacts.editRights(member.id, { ...rights, until: day("2025-02-20") });
      yield* World.onAccount(customerId, longer).pipe(
        Effect.provideService(Actor, { _tag: "User", id: ownerId, contactId: null, ip: "" }),
      );
      assert.isTrue(yield* isIn(yield* enter(member.userId)));
    }),
  );

  test.effect("is given to others for no longer, nor to oneself", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const own: Rights = {
        permissions: ["contacts", "services"],
        website: null,
        until: day("2025-03-31"),
        needsSecondStep: true,
      };
      const manager = yield* Desk.addMember(customerId, { rights: own, email: Email.make("manager@example.org") });
      const other = yield* Desk.addMember(customerId, {
        rights: { ...own, permissions: ["services"] },
        email: Email.make("other@example.org"),
      });
      const managing = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
        outcome(World.onAccount(customerId, effect).pipe(asMember(manager)));
      const giving = (rights: Partial<Rights>) =>
        managing(Contacts.editRights(other.id, { ...own, permissions: ["services"], ...rights }));

      assert.strictEqual(yield* giving({ until: day("2025-03-31") }), "done");
      assert.strictEqual(yield* giving({ until: day("2025-04-01") }), "limits_not_yours");
      assert.strictEqual(yield* giving({ until: null }), "limits_not_yours");
      assert.strictEqual(yield* giving({ needsSecondStep: false }), "limits_not_yours");
      assert.strictEqual(yield* giving({ permissions: ["billing"] }), "permission_not_yours");
      assert.strictEqual(yield* giving({ website: one }), "website_unknown");
      const longer = { ...own, until: day("2030-01-01") };
      assert.strictEqual(yield* managing(Contacts.editRights(manager.id, longer)), "rights_of_oneself");

      const inviting = (rights: Rights) =>
        managing(Contacts.invite({ email: Email.make("third@example.org"), language: "en", rights }));
      assert.strictEqual(yield* inviting({ ...own, until: null }), "limits_not_yours");
      assert.strictEqual(yield* inviting(own), "done");
    }),
  );

  test.effect("is not made longer by whoever sends an invitation of somebody else to another address", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const own: Rights = {
        permissions: ["contacts", "services"],
        website: null,
        until: day("2025-03-31"),
        needsSecondStep: true,
      };
      const manager = yield* Desk.addMember(customerId, { rights: own, email: Email.make("manager@example.org") });
      // The owner invites somebody for good, who has not come yet.
      const forGood = { ...World.rightsTo("services"), until: null, needsSecondStep: false };
      const invited = yield* World.onAccount(
        customerId,
        Contacts.invite({ email: Email.make("third@example.org"), language: "en", rights: forGood }),
      );
      const managing = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
        outcome(World.onAccount(customerId, effect).pipe(asMember(manager)));
      const elsewhere = {
        name: "A friend",
        company: "",
        email: Email.make("friend@example.org"),
        phone: null,
        address: null,
        taxId: "",
        language: "en",
        copies: [],
        isPayer: false,
      } as const;
      assert.strictEqual(yield* managing(Contacts.edit(invited, elsewhere)), "limits_not_yours");
      assert.strictEqual(yield* managing(Contacts.inviteAgain(invited)), "limits_not_yours");
      assert.strictEqual(yield* managing(Contacts.remove(invited)), "limits_not_yours");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A second step that an account demands", (test) => {
  test.effect("is what somebody has to have before they get in, also one who is in already", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const member = yield* Desk.addMember(customerId, { rights: allRights });
      const before = yield* enter(member.userId);
      assert.isTrue(yield* isIn(before));

      yield* World.onAccount(customerId, Contacts.editRights(member.id, { ...allRights, needsSecondStep: true }));
      assert.isFalse(yield* isIn(before));
      const token = yield* enter(member.userId);
      assert.isFalse(yield* isIn(token));
      World.isWith((yield* accountsOf(member.userId))[0], { id: customerId, needsSecondStep: true });
      const choosing = operation(Sessions.choose(member.userId, token, customerId));
      assert.strictEqual(yield* outcome(choosing), "second_step_missing");

      const person = { _tag: "User", id: member.userId } as const;
      const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
      const code = Redacted.make(yield* Totp.code(secret));
      yield* operation(SecondSteps.enableTotp(person, { secret, code }));
      assert.strictEqual(yield* outcome(choosing), "done");
      assert.isTrue(yield* isIn(token));
    }),
  );

  test.effect("does not keep anybody from taking an invitation", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: ownCustomer, ownerId } = yield* World.addCustomer("Grace Hopper");
      const own = yield* enter(ownerId);
      const email = Email.make("charles@example.org");
      const rights: Rights = { ...allRights, needsSecondStep: true };
      yield* World.onAccount(customerId, Contacts.invite({ email, language: "en", rights }));
      yield* operation(Joining.accept(ownerId, own, yield* World.lastLink)).pipe(
        Effect.provideService(Actor, { _tag: "User", id: ownerId, contactId: null, ip: "" }),
      );
      const accounts = yield* accountsOf(ownerId);
      assert.sameDeepMembers(
        Array.map(accounts, ({ id, needsSecondStep }) => ({ id, needsSecondStep })),
        [
          { id: customerId, needsSecondStep: true },
          { id: ownCustomer, needsSecondStep: false },
        ],
      );
      // They are still where they were.
      const place = Option.map(yield* Sessions.customerOf(own, ""), ({ id }) => id);
      assert.deepStrictEqual(place, Option.some(ownCustomer));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("An invitation", (test) => {
  test.effect("lets in whoever only got mails until now as the same contact", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const email = Email.make("books@example.org");
      const { id } = yield* Desk.addContact(customerId, { email, copies: ["invoice"] });
      const invite = World.onAccount(
        customerId,
        Contacts.invite({ email, language: "en", rights: World.rightsTo("billing") }),
      );
      assert.strictEqual(yield* invite, id);
      const [contact, ...others] = yield* inquiry(ofAccount(customerId)(Contacts.list));
      assert.deepStrictEqual(others, []);
      World.isWith(contact, { state: "invited", copies: ["invoice"], joinedAt: null });
      // Whoever is let in already is not invited once more.
      assert.strictEqual(yield* outcome(invite), "contacts_email_taken");
      assert.isTrue(DateTime.isDateTime(contact?.createdAt));
      assert.isTrue(Predicate.isNotNull(contact?.rights));
    }),
  );
});
