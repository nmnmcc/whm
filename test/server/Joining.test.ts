/** How somebody new comes in for whom a colleague has made an account. */
import { assert, layer } from "@effect/vitest";
import { Effect, Option, Redacted, Schema } from "effect";

import { Refused } from "#domain/Errors";
import { Email } from "#domain/Text";
import { Actor, type ActorKind, inPerson } from "#server/Actor";
import { Database } from "#server/database/Database";
import * as Departures from "#server/Departures";
import * as Entrance from "#server/Entrance";
import { inquiry, known, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import * as Device from "../support/device.ts";
import * as World from "../support/world.ts";

const password = Redacted.make("correct horse battery staple");
const grace = Email.make("grace@example.com");

const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
const ip = "198.51.100.7";
const here = as({ _tag: "Guest", ip });

const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

/** The first administrator, who makes the others. */
const boss = World.installed({ name: "Ada", email: Email.make("ada@example.com"), password });

/** Has somebody make an account. Answers its ID, and the token of the link that the mail has. */
const invited = Effect.fnUntraced(function* ({ id: madeBy }: Effect.Success<typeof boss>, email = grace) {
  const asBoss = as(inPerson(madeBy, ip));
  const role = Staff.addRole({ name: `Support ${email}`, permissions: ["support"], leavesOut: [] });
  const id = yield* World.invite(email, yield* operation(role).pipe(asBoss)).pipe(asBoss);
  return { id, link: yield* World.lastLink };
});

const accountOf = (email: Email) =>
  Database.use(({ read }) => known(read.query.admins.findFirst({ where: { email }, with: { passkeys: true } })));

layer(World.layer, { buildPerTest: true })("Somebody new among the staff", (test) => {
  test.effect("reads who has made the account, and accepts it with a password", () =>
    Effect.gen(function* () {
      const { link } = yield* invited(yield* boss);
      World.isWith((yield* inquiry(Entrance.staffLink(link))) ?? {}, {
        _tag: "Invitation",
        // Whoever has invited her has said no other name.
        name: grace,
        email: grace,
        role: `Support ${grace}`,
        madeBy: "Ada",
        needsSecondStep: false,
      });
      // It is no link for customers.
      assert.isNull(yield* inquiry(Entrance.passwordLink(link)));

      const accept = Entrance.join({ token: link, name: "Grace Hopper", key: { password } });
      assert.strictEqual(
        yield* outcome(Entrance.join({ token: link, name: "Grace", key: { password: Redacted.make("password") } })),
        "password_short",
      );
      const { codes, token } = yield* accept;
      assert.isEmpty(codes);
      World.isWith(Option.getOrUndefined(yield* Sessions.staffOf(token, "")), { name: "Grace Hopper" });
      yield* World.entered("staff", { email: grace, password });
      assert.isNull(yield* inquiry(Entrance.staffLink(link)));
      assert.strictEqual(yield* outcome(accept), "link_expired");
    }).pipe(here),
  );

  test.effect("cannot join any more once whoever has invited them is shut out", () =>
    Effect.gen(function* () {
      const ada = yield* boss;
      const { id: graceId, link } = yield* invited(ada);
      yield* Entrance.join({ token: link, name: "Grace Hopper", key: { password } });
      const another = yield* invited({ ...ada, id: graceId }, Email.make("grace@example.org"));
      const byAda = yield* invited(ada, Email.make("ida@example.com"));
      const heirs = { tickets: null, todos: null, projects: null, waiting: null };
      yield* operation(Departures.leave(graceId, { at: null, heirs, removesKeys: false })).pipe(
        as(inPerson(ada.id, ip)),
      );

      const joining = (token: Redacted.Redacted) =>
        outcome(Entrance.join({ token, name: "Grace Hopper", key: { password } }));
      assert.strictEqual(yield* joining(another.link), "link_expired");
      assert.strictEqual(yield* joining(byAda.link), "done");
    }).pipe(here),
  );

  test.effect("gets recovery codes for a passkey, which nobody else can have made", () =>
    Effect.gen(function* () {
      const laptop = Device.make("laptop");
      const ada = yield* boss;
      const { link } = yield* invited(ada);
      const other = yield* invited(ada, Email.make("ida@example.com"));
      const joining = (passkey: ReturnType<typeof laptop.create>) =>
        Entrance.join({ token: link, name: "Grace Hopper", key: { passkey } });
      const theirs = laptop.create(yield* inquiry(Entrance.proposeColleaguePasskey(other.link)));
      assert.strictEqual(yield* outcome(joining(theirs)), "passkey_refused");

      const { codes, token } = yield* joining(laptop.create(yield* inquiry(Entrance.proposeColleaguePasskey(link))));
      assert.lengthOf(codes, 10);
      assert.isTrue(Option.isSome(yield* Sessions.staffOf(token, "")));
      const { passkeys, passwordHash } = yield* accountOf(grace);
      assert.isNull(passwordHash);
      assert.lengthOf(passkeys, 1);
      yield* Entrance.signInWithPasskey("staff", laptop.show(yield* Entrance.requestPasskey("staff")));
    }).pipe(here),
  );

  test.effect("hears that a second step is needed, and chooses only a new password later", () =>
    Effect.gen(function* () {
      const { id, link } = yield* invited(yield* boss);
      yield* World.setRules({ staffSecondStep: true });
      World.isWith((yield* inquiry(Entrance.staffLink(link))) ?? {}, { needsSecondStep: true });
      yield* Entrance.join({ token: link, name: "Grace Hopper", key: { password } });

      yield* operation(Staff.sendReset(id));
      const reset = yield* World.lastLink;
      World.isWith((yield* inquiry(Entrance.staffLink(reset))) ?? {}, {
        _tag: "NewPassword",
        email: grace,
        devices: 1,
      });
      assert.strictEqual(yield* outcome(inquiry(Entrance.proposeColleaguePasskey(reset))), "link_expired");
      assert.strictEqual(
        yield* outcome(Entrance.join({ token: reset, name: "Eve", key: { password } })),
        "link_expired",
      );
      World.isWith(yield* accountOf(grace), { name: "Grace Hopper" });
    }).pipe(here),
  );
});
