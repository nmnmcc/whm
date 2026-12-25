/** The support desk of a test: staff, departments, and who was told what. */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Predicate, type Redacted, Ref, Schema, Stream, String, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import { contactName } from "#domain/Accounts";
import type { ErrandRequest } from "#domain/Errands";
import { Refused } from "#domain/Errors";
import {
  type AdminId,
  type CustomerId,
  type DepartmentId,
  OwnTicketStatusId,
  type ServiceId,
  type TicketId,
} from "#domain/Ids";
import type { Recipient } from "#domain/Job";
import type { Permission } from "#domain/Permission";
import { noTargets } from "#domain/ReplyTimes";
import type { DepartmentInput, GuestTicketInput, StaffReplyInput, TicketNumber } from "#domain/Support";
import { Email } from "#domain/Text";
import type { TicketMeaning } from "#domain/Vocabulary";
import { Actor, type ActorKind, inPerson } from "#server/Actor";
import type { Upload } from "#server/Attachments";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Errands from "#server/Errands";
import * as Filing from "#server/Filing";
import * as GuestKeys from "#server/GuestKeys";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";
import { Storage } from "#server/stores/Storage";
import * as Support from "#server/Support";
import * as TicketStatuses from "#server/TicketStatuses";
import * as Users from "#server/Users";

import * as World from "./world.ts";

export const ip = "192.0.2.1";

export const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
export const asAdmin = (id: AdminId) => as(inPerson(id, ip));

const looking: ErrandRequest = { as: null, mayChange: false, minutes: 30, reason: "" };

/**
 * An administrator goes on an errand in the account of a customer from where they are signed in, to look as its owner
 * does unless something else is said. Answers what their browser has for the account.
 */
export const goInto = (
  customerId: CustomerId,
  id: AdminId,
  here: Redacted.Redacted,
  how: Partial<ErrandRequest> = {},
) => World.onAccount(customerId, Errands.begin({ ...looking, ...how }, id, here));

/** The same for one who signs in for that. */
export const actFor = Effect.fnUntraced(function* (
  customerId: CustomerId,
  id: AdminId,
  how: Partial<ErrandRequest> = {},
) {
  const here = yield* operation(Sessions.begin({ _tag: "Admin", id }, ["password"]));
  return yield* goInto(customerId, id, here, how).pipe(asAdmin(id));
});

/** Does something in the account that an administrator is in, for its customer. */
export const doingIn = <A, E, R>({ errand, id }: CustomerSession, effect: Effect.Effect<A, E, R>) =>
  errand === null
    ? Effect.die("Nobody is in the account for its customer")
    : World.onAccount(id, effect).pipe(
        as({
          ...inPerson(errand.staff.id, ip),
          errand: { id: errand.id, contactId: null, mayChange: errand.mayChange },
        }),
      );

export const addDepartment = (name: string, values: Partial<DepartmentInput> = {}) =>
  operation(
    Support.addDepartment({
      name: { en: name },
      email: null,
      aliases: [],
      description: {},
      customersOnly: false,
      opensByMail: true,
      hidden: false,
      confirms: true,
      closedBy: "requester",
      asksOpinion: false,
      targets: noTargets,
      closesAfter: null,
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
            .values({
              name,
              email,
              roleId: role.id,
              passwordHash: "",
              passwordSince: DateTime.makeUnsafe(0),
              language: "en",
              notices: {},
              ...values,
            })
            .returning(),
        ),
      );
      yield* Effect.forEach(departments, (departmentId) =>
        writer.insert(tables.adminDepartments).values({ adminId: id, departmentId }),
      );
      return id;
    }),
  );

/** Somebody of the staff who may do only this. */
export const addColleague = (
  name: string,
  permissions: ReadonlyArray<Permission>,
  departments: ReadonlyArray<DepartmentId> = [],
  values: Partial<typeof tables.admins.$inferInsert> = {},
) =>
  Effect.gen(function* () {
    const id = yield* addAdmin(name, departments, values);
    const { roleId } = yield* Database.use(({ read }) => known(read.query.admins.findFirst({ where: { id } })));
    yield* operation(
      Writer.use((writer) =>
        writer
          .update(tables.roles)
          .set({ permissions: [...permissions] })
          .where(eq(tables.roles.id, roleId)),
      ),
    );
    return id;
  });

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
              rights: null,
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
  const { id, ...contact } = yield* addContact(customerId, { rights: World.rightsTo("support"), ...values });
  const { email, language } = contact;
  const verifiedAt = yield* DateTime.now;
  const { id: userId } = yield* operation(Users.add({ email, language, name: contactName(contact), verifiedAt }));
  yield* operation(
    Writer.use((writer) =>
      writer.update(tables.contacts).set({ userId, joinedAt: verifiedAt }).where(eq(tables.contacts.id, id)),
    ),
  );
  return { id, email, userId };
});

const addressed = (recipient: Recipient) =>
  recipient._tag === "Addresses" ? Array.join(recipient.to, " ") : recipient._tag;

/** An administrator who may do no more than this. */
export const addClerk = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission>) {
  const roleId = yield* operation(Staff.addRole({ name: `${name}s`, permissions, leavesOut: [] }));
  return yield* addAdmin(name, [], { roleId });
});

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
export const stored = Storage.use(({ disk }) =>
  Effect.map(
    Stream.runCollect(Stream.orDie(disk.list)),
    Array.map(({ name }) => name),
  ),
);

/** What a customer asks. */
export const question = {
  subject: "No mail",
  message: "Nothing arrives.",
  priority: "medium",
  serviceId: null,
  answers: {},
} as const;

export const open = (id: CustomerId, departmentId: DepartmentId, serviceId: ServiceId | null = null) =>
  World.onAccount(id, Support.open({ ...question, departmentId, serviceId }, []));

export const openAsGuest = (departmentId: DepartmentId, values: Partial<GuestTicketInput> = {}) =>
  Support.openAsGuest(
    {
      departmentId,
      subject: "Hosting",
      message: "How much is it?",
      answers: {},
      name: "Grace Hopper",
      email: Email.make("grace@example.org"),
      language: "de",
      ...values,
    },
    [],
  );

export const reply = (id: CustomerId, ticket: TicketNumber, message = "Still nothing.") =>
  World.onAccount(id, Support.asCustomer(Support.reply(ticket, { message }, [])));

/** Says who else gets the answers. */
export const share = (id: CustomerId, ticket: TicketNumber, ...copies: ReadonlyArray<Email>) =>
  World.onAccount(id, Support.asCustomer(Filing.share(ticket, { copies })));

export const answer = (admin: AdminId, ticket: TicketId, values: Partial<StaffReplyInput> = {}) =>
  operation(Support.answer(ticket, { message: "It works now.", ...values }, [])).pipe(asAdmin(admin));

export const addStatus = (name: string, meaning: TicketMeaning) =>
  Effect.map(operation(TicketStatuses.add({ name: { en: name }, hue: null, meaning })), (id) =>
    OwnTicketStatusId.make(id),
  );

export const view = (id: CustomerId, ticket: TicketNumber) =>
  inquiry(ofAccount(id)(Support.asCustomer(Support.view(ticket))));

export const staffView = (admin: AdminId, ticket: TicketId) => inquiry(Support.staffView(ticket)).pipe(asAdmin(admin));

export const look = (ticket: TicketNumber, key: Redacted.Redacted) =>
  answerOf(inquiry(Support.asGuest(key)(Support.view(ticket))));

/** The key that the mails about a ticket of a guest carry now. */
export const mailedKey = (number: TicketNumber) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { accessKey } = yield* known(read.query.tickets.findFirst({ where: { number } }));
    return yield* GuestKeys.open(yield* Effect.fromNullishOr(accessKey));
  });

export const status = (id: TicketId) =>
  Effect.map(
    Database.use(({ read }) => known(read.query.tickets.findFirst({ where: { id } }))),
    Struct.get("status"),
  );
