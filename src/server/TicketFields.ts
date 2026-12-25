/**
 * The custom fields of tickets. A department asks its fields when a ticket is
 * opened there and afterwards; a ticket that moves keeps what was filled in
 * for the departments that it was in before, and shows it, but nobody is asked
 * those fields any more. Placeholders put in the values of the ticket and of
 * its customer, and rules and plans can set a field.
 */
import { and, asc, eq, inArray, ne, notInArray } from "drizzle-orm";
import { Array, Effect, Equal, Option, pipe, Predicate, Record, Redacted, Schema, Struct } from "effect";

import type { FieldSetting } from "#domain/Automation";
import { type Answers, type FieldInput, type FilledField, otherKey, questionOf } from "#domain/CustomFields";
import { Refused } from "#domain/Errors";
import type { CustomerId, DepartmentId, FieldId, TicketId } from "#domain/Ids";
import { unknownIn } from "#domain/Placeholders";
import { Questions } from "#domain/Questions";
import type { FieldPlaceholder, TicketNumber } from "#domain/Support";

import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import { last } from "./database/Position.ts";
import * as tables from "./database/schema/index.ts";
import { asked } from "./Operation.ts";

const { fields, fieldValues, ticketPlans, ticketRules } = tables;

interface Ticket {
  readonly id: TicketId;
  readonly departmentId: DepartmentId;
}

/** The values of a ticket for the fields of its department. */
const whoseOf = ({ departmentId, id }: Ticket): CustomFields.Whose => ({
  _tag: "Ticket",
  ticketId: id,
  departmentId,
});

/** Who fills in the fields of a ticket. A visitor is asked as a customer is. */
export type Asking = "staff" | "customer";

const isFilled = ({ value }: FilledField): boolean =>
  Predicate.isObject(value) ? value.isStored : value !== "" && value !== false;

/** What a ticket shows of its fields, to staff or to the side that asked. */
export const shown = Effect.fnUntraced(function* (ticket: Ticket, asking: Asking) {
  const { read } = yield* Database;
  const before = yield* read
    .selectDistinct({ departmentId: fields.departmentId })
    .from(fieldValues)
    .innerJoin(fields, eq(fields.id, fieldValues.fieldId))
    .where(and(eq(fieldValues.ticketId, ticket.id), ne(fields.departmentId, ticket.departmentId)))
    .orderBy(fields.departmentId);
  const kept = yield* Effect.forEach(
    Array.filter(
      Array.map(before, ({ departmentId }) => departmentId),
      Predicate.isNotNull,
    ),
    (departmentId) => CustomFields.filledFields(whoseOf({ id: ticket.id, departmentId }), asking),
  );
  return {
    fields: yield* CustomFields.filledFields(whoseOf(ticket), asking),
    keptFields: Array.filter(Array.flatten(kept), isFilled),
  };
});

/**
 * A password that was filled in for a ticket, for staff who need it. It is
 * found by the ID of its field, as what was kept from another department can
 * have the same key.
 */
export const password = Effect.fnUntraced(function* (
  {
    customerId,
    id,
    number,
  }: Pick<Ticket, "id"> & {
    readonly number: TicketNumber;
    readonly customerId: CustomerId | null;
  },
  fieldId: FieldId,
) {
  const { read } = yield* Database;
  const field = yield* asked(read.query.fields.findFirst({ where: { id: fieldId } }));
  const departmentId = yield* asked(Effect.succeed(field.departmentId ?? undefined));
  return yield* CustomFields.password(
    { _tag: "Ticket", ticketId: id, departmentId },
    field.key,
    (name) => ({ _tag: "TicketFieldPasswordShown", ticketId: id, ticket: number, field: name }),
    customerId,
  );
});

/** Takes what is filled in for the fields of a ticket. Answers the names of those that changed. */
export const answer = (ticket: Ticket, answers: Answers, asking: Asking) =>
  CustomFields.answer(whoseOf(ticket), answers, asking);

/**
 * The fields whose values placeholders put in: those of customers and of
 * departments. A password is never put into a text, and what is only for staff
 * is not put into one that customers read.
 */
const placeable = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read
    .select({ key: fields.key, name: fields.name, shape: fields.shape, enabled: fields.enabled })
    .from(fields)
    .where(and(inArray(fields.of, ["customers", "department"]), eq(fields.staffOnly, false)))
    .orderBy(asc(fields.of), asc(fields.position), asc(fields.key));
  return Array.filter(found, ({ shape }) => shape._tag !== "Password");
});

/** The placeholders of fields that a text can have. */
export const placeholders = placeable.pipe(
  Effect.map((found) =>
    pipe(
      found,
      Array.filter(Struct.get("enabled")),
      Array.dedupeWith((one, other) => one.key === other.key),
      Array.map(({ key, name }): FieldPlaceholder => ({ key, name })),
    ),
  ),
  Effect.withSpan("TicketFields.placeholders"),
);

/** Refuses a text that staff keep to be filled in later, if it has a placeholder that would not be put in. */
export const checkPlaceholders = Effect.fnUntraced(function* (text: string, part: string) {
  const keys = Array.map(yield* placeholders, ({ key }) => key);
  yield* Option.match(unknownIn(text, keys), {
    onNone: () => Effect.void,
    onSome: (name) => Effect.fail(new Refused({ rule: "placeholder_unknown", detail: `{{${name}}}`, part })),
  });
});

/**
 * What the placeholders of fields stand for in a ticket: its own value, or
 * else that of its customer, or else nothing. A text that was kept can still
 * name a field that is off by now, which says nothing either.
 */
export const textsFor = Effect.fnUntraced(function* (ticket: Ticket & { readonly customerId: CustomerId | null }) {
  const none = Record.fromIterableWith(yield* placeable, ({ key }) => [key, ""]);
  const { customerId } = ticket;
  const ofCustomer = Predicate.isNull(customerId)
    ? {}
    : yield* CustomFields.textsOf({ _tag: "Customer", customerId }, "customer");
  return { ...none, ...ofCustomer, ...(yield* CustomFields.textsOf(whoseOf(ticket), "customer")) };
});

const isOfKind = (shape: FilledField["shape"], value: FieldSetting["value"]): boolean =>
  shape._tag === "Tick" ? Predicate.isBoolean(value) : Predicate.isString(value);

/**
 * Checks what a rule or a plan sets a field to, by the rules of the field: it
 * has to be one of the department that the ticket is in then, and no password.
 * Answers the field.
 */
export const checkSetting = Effect.fnUntraced(function* (departmentId: DepartmentId, { fieldId, value }: FieldSetting) {
  const settable = yield* CustomFields.askedFields({ _tag: "Department", departmentId }, "staff");
  const field = Array.findFirst(settable, ({ id, shape }) => id === fieldId && shape._tag !== "Password");
  if (Option.isNone(field)) return yield* new Refused({ rule: "field_not_settable", part: "does.field" });
  if (!isOfKind(field.value.shape, value) || !Schema.is(Questions)([questionOf(field.value, value)])) {
    return yield* new Refused({ rule: "field_answer", detail: field.value.key, part: "does.field.value" });
  }
  return field.value;
});

/**
 * Changes a field, unless it is one of a department that rules or plans set to
 * what would not fit it then, or that is off then: a rule would fail at every
 * ticket, and nobody would know.
 */
export const editField = Effect.fnUntraced(function* (id: FieldId, input: FieldInput) {
  const owner = yield* CustomFields.edit(id, input);
  if (owner._tag !== "Department") return;
  const writer = yield* Writer;
  const ruled = writer.select({ value: ticketRules.fieldValue }).from(ticketRules).where(eq(ticketRules.fieldId, id));
  const planned = writer
    .select({ value: ticketPlans.fieldValue })
    .from(ticketPlans)
    .where(and(eq(ticketPlans.fieldId, id), eq(ticketPlans.state, "planned")));
  const values = Array.filter(
    Array.map([...(yield* ruled), ...(yield* planned)], ({ value }) => value),
    Predicate.isNotNull,
  );
  yield* Effect.forEach(
    values,
    (value) =>
      checkSetting(owner.departmentId, { fieldId: id, value }).pipe(
        Effect.catchTag("Refused", () => Effect.fail(new Refused({ rule: "field_setting_kept" }))),
      ),
    { discard: true },
  );
});

/** Sets a field of a ticket as a rule or a plan says, checked again. Answers the names of the fields that changed. */
export const set = Effect.fnUntraced(function* (ticket: Ticket, setting: FieldSetting) {
  const { key } = yield* checkSetting(ticket.departmentId, setting);
  const { value } = setting;
  return yield* answer(ticket, { [key]: Predicate.isBoolean(value) ? value : Redacted.make(value) }, "staff");
});

/** Gives a ticket what was filled in in others that become a part of it, for fields that it has no value of. */
export const takeOver = Effect.fnUntraced(function* (id: TicketId, others: ReadonlyArray<TicketId>) {
  const writer = yield* Writer;
  const own = writer.select({ fieldId: fieldValues.fieldId }).from(fieldValues).where(eq(fieldValues.ticketId, id));
  yield* Effect.forEach(
    others,
    (other) =>
      writer
        .update(fieldValues)
        .set({ ticketId: id })
        .where(and(eq(fieldValues.ticketId, other), notInArray(fieldValues.fieldId, own))),
    { discard: true },
  );
});

const fieldsAt = Effect.fnUntraced(function* (departmentId: DepartmentId) {
  const writer = yield* Writer;
  return yield* writer
    .select()
    .from(fields)
    .where(eq(fields.departmentId, departmentId))
    .orderBy(asc(fields.position), asc(fields.key));
});

/** Whether two fields ask the same of the same people, so that what one of them holds or is set to suits the other. */
const isAlike = (one: typeof fields.$inferSelect, other: typeof fields.$inferSelect): boolean => {
  const asks = ({ enabled, shape, staffOnly }: typeof fields.$inferSelect) => ({ enabled, shape, staffOnly });
  return Equal.equals(asks(one), asks(other));
};

/**
 * Brings the fields of a department to the one that takes its place, with what was filled in for them and with the
 * rules and plans that set them. One that is asked there alike becomes one with that, unless a ticket has an answer to
 * each. Otherwise it gets another key, if its own is taken there.
 */
export const handOver = Effect.fnUntraced(function* (from: DepartmentId, to: DepartmentId) {
  const writer = yield* Writer;
  const going = yield* fieldsAt(from);
  yield* Effect.forEach(
    going,
    Effect.fnUntraced(function* (field) {
      const there = yield* fieldsAt(to);
      const twin = Array.findFirst(there, ({ key }) => key === field.key);
      const answered = writer
        .select({ ticketId: fieldValues.ticketId })
        .from(fieldValues)
        .where(eq(fieldValues.fieldId, field.id));
      if (Option.isSome(twin) && isAlike(field, twin.value)) {
        const { id: fieldId } = twin.value;
        const both = and(eq(fieldValues.fieldId, fieldId), inArray(fieldValues.ticketId, answered));
        if ((yield* writer.$count(fieldValues, both)) === 0) {
          yield* writer.update(fieldValues).set({ fieldId }).where(eq(fieldValues.fieldId, field.id));
          yield* writer.update(ticketRules).set({ fieldId }).where(eq(ticketRules.fieldId, field.id));
          yield* writer.update(ticketPlans).set({ fieldId }).where(eq(ticketPlans.fieldId, field.id));
          yield* writer.delete(fields).where(eq(fields.id, field.id));
          return;
        }
      }
      const key = Option.isNone(twin)
        ? field.key
        : otherKey(field.key, Array.map([...going, ...there], Struct.get("key")));
      yield* writer
        .update(fields)
        .set({ departmentId: to, key, position: last(fields.position) })
        .where(eq(fields.id, field.id));
    }),
    { discard: true },
  );
});
