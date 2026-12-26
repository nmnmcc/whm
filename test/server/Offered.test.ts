/** What becomes of what somebody has given others, once whoever else knew the password is to be kept out. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { UserId } from "#domain/Ids";
import type { Person } from "#domain/Person";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import * as Credentials from "#server/Credentials";
import { Database } from "#server/database/Database";
import * as DomainOffers from "#server/DomainOffers";
import * as Entrance from "#server/Entrance";
import * as Handovers from "#server/Handovers";
import * as Invitations from "#server/Invitations";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const ip = "198.51.100.7";
const other = Redacted.make("staple battery horse");
const asUser = (id: UserId) => Effect.provideService(Actor, { _tag: "User", id, contactId: null, ip });

type Holder = Extract<Person, { _tag: "User" }>;

const reset = Effect.fnUntraced(function* ({ id }: Holder, endsOthers: boolean) {
  const { email } = yield* Database.use(({ read }) =>
    Effect.flatMap(read.query.users.findFirst({ where: { id } }), Effect.fromNullishOr),
  );
  const token = yield* Entrance.requestCode({ email, purpose: "password" });
  const entered = yield* Entrance.enterCode(token, yield* World.lastCode);
  yield* Entrance.resetPassword({ token: null, key: { password: other }, endsOthers }, entered.token);
});

/** The ways in which somebody keeps others out who may be in their place. */
const ways = {
  "with another password": (person: Holder, here: Redacted.Redacted) => Credentials.changePassword(person, other, here),
  "with a new password by mail": (person: Holder) => reset(person, true),
  "with a new password by mail, though the others stay signed in": (person: Holder) => reset(person, false),
  "by signing out everywhere else": (person: Holder, here: Redacted.Redacted) =>
    operation(Sessions.endOthers(person, here)),
};

layer(World.layer, { buildPerTest: true })("What somebody has given others and nobody has accepted yet", (test) => {
  test.effect.each(Struct.keys(ways))("is taken back %s", (way) =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id, ownerId } = customer;
      const person = { _tag: "User", id: ownerId } as const;
      const here = yield* operation(Sessions.begin(person, ["password"])).pipe(asUser(ownerId));
      const kim = yield* Desk.addMember(id, { rights: World.rightsTo("domains.transfer") });
      const within = <A, E, R>(given: Effect.Effect<A, E, R>) => World.onAccount(id, given).pipe(asUser(ownerId));

      const rights = World.rightsTo("billing");
      yield* within(Contacts.invite({ email: Email.make("one@example.org"), language: "en", rights }));
      const link = yield* World.lastLink;
      const until = CalendarDate.make("2025-01-20");
      yield* within(Handovers.offer({ contactId: kim.id, role: "everything", until }));
      yield* within(DomainOffers.offer(ownerId, domain.id, { email: Email.make("two@example.org") }));
      const given = Effect.gen(function* () {
        const invitation = yield* inquiry(Invitations.view(link));
        const { offer } = yield* inquiry(ofAccount(id)(Handovers.view));
        const domainOffer = yield* inquiry(ofAccount(id)(DomainOffers.ofDomain(domain.id)));
        return [invitation?._tag, offer !== null, domainOffer !== null];
      });

      // What a member does with their own password is about what they have given.
      yield* operation(Sessions.endOthers({ _tag: "User", id: kim.userId }, null)).pipe(asUser(kim.userId));
      assert.deepStrictEqual(yield* given, ["Open", true, true]);

      yield* ways[way](person, here).pipe(asUser(ownerId));
      assert.deepStrictEqual(yield* given, ["Over", false, false]);
      const told = yield* Database.use(({ read }) => read.query.activities.findMany({ where: { customerId: id } }));
      const tags = Array.map(told, ({ activity }) => activity._tag);
      assert.includeMembers(tags, ["OfferWithdrawn", "DomainOfferWithdrawn"]);
    }),
  );
});
