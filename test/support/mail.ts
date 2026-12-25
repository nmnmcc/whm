/** What a test about mails needs: the real postman, and the letters that the mail server of the world has got. */
import { assert } from "@effect/vitest";
import { Array, DateTime, Effect, HashMap, Layer, Option, Ref } from "effect";

import { MailId } from "#domain/Ids";
import type { Recipient } from "#domain/Job";
import type { Message } from "#domain/Message";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import type { Letter } from "#server/mail/Mailer";
import { ModuleError } from "#server/modules/ModuleError";
import { first, known, operation } from "#server/Operation";
import { Postman } from "#server/Postman";

import * as World from "./world.ts";

export const layer = Postman.layer.pipe(Layer.provideMerge(World.layer));

export const someMail = MailId.make("6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f");

/** Another mail for each number from 0 to 9. */
export const mailOf = (number: number) => MailId.make(`6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e0${number}`);

/** Delivers a message, as if for the first time unless the mail is named. */
export const deliver = (recipient: Recipient, message: Message, id = someMail) =>
  Postman.use((postman) => postman.deliver({ id, recipient, message }));

/** Sends the mails that were ordered since the last time. */
export const send = Effect.gen(function* () {
  const { waiting } = yield* World.Outside;
  const jobs = yield* Ref.getAndSet(waiting, []);
  const postman = yield* Postman;
  for (const { job } of jobs) if (job._tag === "Mail") yield* postman.deliver(job);
});

export const letters = World.Outside.use(({ letters: all }) => Ref.get(all));

export const letterTo = (address: string) =>
  Effect.map(letters, (all): Letter => {
    const found = Array.filter(all, ({ recipient }) => recipient === address);
    assert.lengthOf(found, 1, `letters to ${address}`);
    return Option.getOrThrow(Array.head(found));
  });

/** The only letter that there is. */
export const onlyLetter = Effect.map(letters, (all): Letter => {
  assert.lengthOf(all, 1);
  return Option.getOrThrow(Array.head(all));
});

/** Forgets the mails that were sent until now. */
export const clear = Effect.andThen(
  World.Outside.use((outside) => Ref.set(outside.letters, [])),
  operation(Writer.use((writer) => writer.delete(tables.emailLogs))),
);

export const addressesWritten = Effect.map(
  letters,
  Array.map(({ recipient }) => recipient),
);

/** Has the mail server answer in this way to letters for an address, or take them again. */
export const answer = (address: string, reason?: "Refused" | "Unreachable") =>
  World.Outside.use(({ returned }) =>
    Ref.update(
      returned,
      reason === undefined
        ? HashMap.remove(address)
        : HashMap.set(address, new ModuleError({ reason, detail: "Not now." })),
    ),
  );

export const addAdmin = (
  values: Partial<typeof tables.admins.$inferInsert> & Pick<typeof tables.admins.$inferInsert, "email">,
) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const role = yield* known(
        first(
          writer
            .insert(tables.roles)
            .values({ name: values.email, permissions: ["all"] })
            .returning(),
        ),
      );
      return yield* known(
        first(
          writer
            .insert(tables.admins)
            .values({
              name: "Grace Hopper",
              language: "en",
              passwordHash: "none",
              passwordSince: DateTime.makeUnsafe(0),
              roleId: role.id,
              notices: {},
              ...values,
            })
            .returning(),
        ),
      );
    }),
  );
