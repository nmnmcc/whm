/** What a test about mails needs: the real postman, and the letters that the mail server of the world has got. */
import { assert } from "@effect/vitest";
import { Array, DateTime, Effect, HashMap, Layer, Option, Ref, Stream } from "effect";

import { MailId } from "#domain/Ids";
import type { Recipient } from "#domain/Job";
import type { Message } from "#domain/Message";
import { Email } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Inbound from "#server/Inbound";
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

/** The address of a department in these tests. */
export const desk = Email.make("support@host.example");

/** A mail that somebody writes to a department. */
export interface Written {
  readonly from: string;
  readonly to?: string;
  readonly subject?: string;
  readonly body?: string;
  /** Headers that a program takes from the mail that it answers. */
  readonly headers?: ReadonlyArray<string>;
}

const encoder = new TextEncoder();

/** Takes in a mail from outside. */
export const receive = ({
  body = "It works again.",
  from,
  headers = [],
  subject = "Re: Website",
  to = desk,
}: Written) =>
  Inbound.forMailServers(
    Inbound.receive(
      Stream.succeed(
        encoder.encode(Array.join([`From: ${from}`, `To: ${to}`, `Subject: ${subject}`, ...headers, "", body], "\r\n")),
      ),
    ),
  );

/** The ID of a mail as a header has it. */
export const named = (id: string) => `<${id}@host.example>`;

/** What a program puts into the headers of an answer. */
export const answering = ({ id, references }: Letter) => [
  `In-Reply-To: ${named(id)}`,
  `References: ${Array.join(Array.map([...references, id], named), "\r\n ")}`,
];
