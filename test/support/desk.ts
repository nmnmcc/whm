/** The support desk of a test: staff, departments, and who was told what. */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Predicate, Ref, Schema, Stream, String } from "effect";

import { Refused } from "#domain/Errors";
import type { AdminId, CustomerId, DepartmentId } from "#domain/Ids";
import type { Recipient } from "#domain/Job";
import type { DepartmentInput } from "#domain/Support";
import { Email } from "#domain/Text";
import { Actor, type ActorKind } from "#server/Actor";
import { Storage, type Upload } from "#server/Attachments";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { first, known, operation } from "#server/Operation";
import * as Support from "#server/Support";
import * as Users from "#server/Users";

import * as World from "./world.ts";

export const ip = "192.0.2.1";

export const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
export const asAdmin = (id: AdminId) => as({ _tag: "Admin", id, ip, program: null });

export const addDepartment = (name: string, values: Partial<DepartmentInput> = {}) =>
  operation(
    Support.addDepartment({
      name: { en: name },
      email: null,
      description: {},
      customersOnly: false,
      hidden: false,
      position: 0,
      ...values,
    }),
  );

/** Adds someone who answers tickets, of some departments or of all. */
export const addAdmin = (
  name: string,
  departments: ReadonlyArray<DepartmentId> = [],
  values: Partial<typeof tables.admins.$inferInsert> = {},
) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const role = yield* known(
        first(
          writer
            .insert(tables.roles)
            .values({ name, permissions: ["all"] })
            .returning(),
        ),
      );
      const email = Email.make(`${String.toLowerCase(name)}@staff.example`);
      const { id } = yield* known(
        first(
          writer
            .insert(tables.admins)
            .values({ name, email, roleId: role.id, passwordHash: "", language: "en", notices: [], ...values })
            .returning(),
        ),
      );
      yield* Effect.forEach(departments, (departmentId) =>
        writer.insert(tables.adminDepartments).values({ adminId: id, departmentId }),
      );
      return id;
    }),
  );

export const addContact = (customerId: CustomerId, values: Partial<typeof tables.contacts.$inferInsert>) =>
  operation(
    Writer.use((writer) =>
      known(
        first(
          writer
            .insert(tables.contacts)
            .values({
              customerId,
              email: Email.make("contact@example.com"),
              name: "Charles Babbage",
              language: "en",
              canSignIn: false,
              permissions: ["support"],
              copies: [],
              ...values,
            })
            .returning(),
        ),
      ),
    ),
  );

/** Adds a contact who has followed the invitation, and can sign in. */
export const addMember = Effect.fnUntraced(function* (
  customerId: CustomerId,
  values: Partial<typeof tables.contacts.$inferInsert>,
) {
  const { email, id, language, name } = yield* addContact(customerId, { canSignIn: true, ...values });
  const { id: userId } = yield* operation(Users.add({ email, language, name }));
  yield* operation(
    Writer.use((writer) => writer.update(tables.contacts).set({ userId }).where(eq(tables.contacts.id, id))),
  );
  return { id, email, userId };
});

const addressed = (recipient: Recipient) =>
  recipient._tag === "Addresses" ? Array.join(recipient.to, " ") : recipient._tag;

/** The messages that wait to be sent and who is to get them. */
export const told = Effect.gen(function* () {
  const { waiting } = yield* World.Outside;
  return Array.flatMap(yield* Ref.get(waiting), ({ job }) =>
    job._tag === "Mail" ? [`${job.message._tag} to ${addressed(job.recipient)}`] : [],
  );
});

/** The messages that an effect orders. */
export const telling = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const before = yield* told;
    yield* effect;
    return Array.drop(yield* told, before.length);
  });

/** Why something was refused, or how else it ended. */
export const answerOf = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string =>
      Schema.is(Refused)(error) ? error.rule : Predicate.isTagged(error, "NotFound") ? "NotFound" : "another error",
    onSuccess: () => "done",
  });

const encoder = new TextEncoder();

export const upload = (name: string, text = "content"): Upload => ({
  name,
  content: Stream.make(encoder.encode(text)),
});

/** The names of all files in the directory. */
export const stored = Storage.use(({ untouchedSince }) => untouchedSince(DateTime.makeUnsafe("9999-01-01T00:00:00Z")));
