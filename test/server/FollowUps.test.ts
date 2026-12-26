/** Mails that go out by themselves: who gets one next, what became of the others, and who answered. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect } from "effect";

import { anyCustomer, anyService } from "#domain/Conditions";
import type { FollowUpInput, FollowUpPlan, Moment } from "#domain/FollowUps";
import type { FollowUpId } from "#domain/Ids";
import { RecordId } from "#domain/Matter";
import * as FollowUps from "#server/FollowUps";
import * as Incoming from "#server/Incoming";
import { inquiry, known, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const input = (moment: Moment, values: Partial<FollowUpInput> = {}): FollowUpInput => ({
  name: "Welcome",
  enabled: true,
  conditions: { moment, customers: anyCustomer },
  draft: { en: { subject: "News", body: "{{greeting}}\n\nSomething is new." } },
  isMarketing: false,
  ...values,
});

const registered = (days: number, values: Partial<FollowUpInput> = {}) => input({ _tag: "Registered", days }, values);

/** Whom a mail is planned for, and on which day. */
const said = ({ mails }: FollowUpPlan) => Array.map(mails, ({ customer, on }) => `${on} ${customer.name}`);
const planOf = (id: FollowUpId) => Effect.map(inquiry(FollowUps.plan(id)), said);

/** What became of the mails, with the day of each. */
const historyOf = (id: FollowUpId, filter: Parameters<typeof FollowUps.history>[1] = {}) =>
  Effect.map(inquiry(FollowUps.history(id, filter)), ({ entries }) =>
    Array.map(entries, ({ customer, on, passedOver, state }) => [on, customer.name, state, passedOver]),
  );

/** With what an operation ends that cannot be done. */
const tagOf = <A, R>(effect: Effect.Effect<A, { readonly _tag: string }, R>) =>
  Effect.map(Effect.flip(effect), ({ _tag }) => _tag);

const at = (day: string) => ({ createdAt: DateTime.makeUnsafe(`${day}T12:00:00Z`) });

layer(Post.layer, { buildPerTest: true })("The plan of a follow-up", (test) => {
  test.effect("has everybody whose day comes, by what is known today", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Grace", at("2025-01-14"));
      yield* World.addCustomer("Alan", at("2025-01-10"));
      yield* World.addCustomer("Old", at("2024-12-01"));
      const id = yield* operation(FollowUps.add(registered(7)));
      assert.deepStrictEqual(yield* planOf(id), ["2025-01-17 Alan", "2025-01-21 Grace"]);

      // The next renewal is known, and those after it are not.
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ada = yield* World.addCustomer("Ada", at("2024-01-01"));
      yield* World.running(ada.id, plan);
      const soon = yield* operation(FollowUps.add(input({ _tag: "Renewal", days: 5, of: anyService })));
      const { mails, number } = yield* inquiry(FollowUps.plan(soon));
      assert.strictEqual(number, 1);
      World.isWith(mails[0], { on: "2025-02-10" });
      assert.isNotNull(mails[0]?.service);

      yield* World.liveThrough("2025-01-17");
      assert.deepStrictEqual(yield* planOf(id), ["2025-01-21 Grace"]);
      assert.deepStrictEqual(yield* historyOf(id), [["2025-01-17", "Alan", "sent", null]]);
    }),
  );

  test.effect("is that of a form before it is saved, without what has gone out already", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Grace", at("2025-01-14"));
      const outlook = (days: number, id: FollowUpId | null) => {
        const { conditions, isMarketing } = registered(days);
        return Effect.map(inquiry(FollowUps.outlook({ conditions, isMarketing, id })), said);
      };
      assert.deepStrictEqual(yield* outlook(2, null), ["2025-01-16 Grace"]);
      assert.isEmpty(yield* outlook(90, null), "nobody looks further than sixty days");
      const id = yield* operation(FollowUps.add(registered(2)));
      yield* World.liveThrough("2025-01-16");
      assert.deepStrictEqual(yield* outlook(4, null), ["2025-01-18 Grace"]);
      assert.isEmpty(yield* outlook(4, id));
    }),
  );

  test.effect("leaves out whom staff skip, until they take that back or the day has passed", () =>
    Effect.gen(function* () {
      const grace = yield* World.addCustomer("Grace", at("2025-01-14"));
      yield* World.addCustomer("Alan", at("2025-01-15"));
      const id = yield* operation(FollowUps.add(registered(3)));
      const skip = (event: string) => operation(FollowUps.skip(id, event));

      yield* skip(grace.id);
      assert.deepStrictEqual(yield* planOf(id), ["2025-01-18 Alan"]);
      const { entries } = yield* inquiry(FollowUps.history(id, {}));
      const { id: mail } = yield* known(Effect.succeed(entries[0]));
      assert.deepStrictEqual(yield* historyOf(id), [["2025-01-17", "Grace", "skipped", "staff"]]);
      assert.strictEqual(yield* tagOf(skip(grace.id)), "NotFound");
      assert.strictEqual(yield* tagOf(skip("somebody")), "NotFound");

      yield* operation(FollowUps.restore(id, mail));
      assert.lengthOf(yield* planOf(id), 2);
      yield* skip(grace.id);
      yield* World.liveThrough("2025-01-18");
      const skipped = yield* inquiry(FollowUps.history(id, { state: "skipped" }));
      const late = yield* known(Effect.succeed(skipped.entries[0]));
      assert.strictEqual(yield* tagOf(operation(FollowUps.restore(id, late.id))), "NotFound");
      assert.deepStrictEqual(
        Array.map(yield* Post.letters, ({ to }) => to.name),
        ["Alan"],
      );
      World.isWith(yield* inquiry(FollowUps.find(id)), {
        progress: { ordered: 0, sent: 1, returned: 0, failed: 0, skipped: 1 },
        answered: 0,
      });
    }),
  );

  test.effect("is empty as long as the mail is off, and begins anew once it is on again", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Grace", at("2025-01-14"));
      const id = yield* operation(FollowUps.add(registered(3)));
      const turn = (enabled: boolean) => operation(FollowUps.turn(id, enabled));
      yield* turn(false);
      assert.isEmpty(yield* planOf(id));
      yield* World.liveThrough("2025-01-17");
      yield* World.liveThrough("2025-01-18");
      yield* World.addCustomer("Alan", at("2025-01-18"));
      yield* turn(true);
      assert.deepStrictEqual(yield* planOf(id), ["2025-01-21 Alan"], "Grace is not made up for");
      World.isWith(yield* inquiry(FollowUps.find(id)), { since: "2025-01-18", enabled: true });
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("An answer to a follow-up", (test) => {
  test.effect("stands beside the mail, for whoever may see the ticket", () =>
    Effect.gen(function* () {
      yield* Desk.addDepartment("Support", { email: Post.desk });
      yield* World.addCustomer("Grace", at("2025-01-14"));
      yield* World.addCustomer("Alan", at("2025-01-14"));
      const id = yield* operation(FollowUps.add(registered(1)));
      yield* World.liveThrough("2025-01-15");
      const letter = yield* known(Effect.succeed((yield* Post.letters)[0]));
      yield* Post.receive({ from: letter.recipient, subject: "Re: News", headers: Post.answering(letter) });

      const answered = yield* inquiry(FollowUps.history(id, { only: "answered" }));
      assert.lengthOf(answered.entries, 1);
      const entry = yield* known(Effect.succeed(answered.entries[0]));
      const arrived = yield* inquiry(Incoming.list({}));
      const arrival = yield* known(Effect.succeed(arrived.entries[0]));
      World.isWith(entry.answer ?? undefined, { ...arrival.ticket });
      const { entry: read } = yield* inquiry(Incoming.view(RecordId.make(arrival.id)));
      assert.deepStrictEqual(read.answers?.id, entry.mailId);
      World.isWith(yield* inquiry(FollowUps.find(id)), { answered: 1 });

      // Somebody has to be allowed everything.
      yield* Desk.addAdmin("Root");
      const seller = Desk.asAdmin(yield* Desk.addColleague("Sally", ["customers"]));
      assert.isEmpty((yield* seller(inquiry(FollowUps.history(id, { only: "answered" })))).entries);
      World.isWith(yield* seller(inquiry(FollowUps.find(id))), { answered: 0 });
    }),
  );

  test.effect("is none if a header names a mail that never was", () =>
    Effect.gen(function* () {
      yield* Desk.addDepartment("Support", { email: Post.desk });
      const grace = yield* World.addCustomer("Grace");
      const headers = [`In-Reply-To: ${Post.named(`${Post.someMail}.YWRh`)}`];
      yield* Post.receive({ from: grace.email, headers });
      const [entry] = (yield* inquiry(Incoming.list({}))).entries;
      World.isWith(entry, { outcome: "opened" });
    }),
  );
});
