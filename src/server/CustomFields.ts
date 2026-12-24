/**
 * Custom fields: what staff define for customers, products and departments,
 * and what customers and staff fill in. What is filled in is checked by the
 * rules of its field, the same ones that its form follows, and a password is
 * sealed at once and shown only to staff who ask for it.
 */
import { and, asc, count, eq, inArray, ne, or, type SQL, sql } from "drizzle-orm";
import {
  Array,
  Effect,
  Match,
  Option,
  pipe,
  Predicate,
  Record,
  Redacted,
  Result,
  Schema,
  String,
  Struct,
} from "effect";

import type { Activity } from "#domain/Activity";
import {
  type AskedField,
  type Answers,
  type FieldInput,
  type FieldOwner,
  FieldKey,
  type FieldView,
  type FilledField,
  type Kept,
  type NewField,
  type Printed,
  type Question,
  questionOf,
  shownOf,
} from "#domain/CustomFields";
import { Refused } from "#domain/Errors";
import type { CustomerId, DepartmentId, FieldId, ProductId, ServiceId, TicketId } from "#domain/Ids";
import * as Problem from "#domain/Problem";
import { Questions, SoundField } from "#domain/Questions";
import { inEachLanguage } from "#localization/Catalogs";

import { Database, Writer } from "./database/Database.ts";
import { last, placeIn } from "./database/Position.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, first, known, officeWording } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

const { customers, departments, fieldValues, fields, productGroups, products, services, tickets } = tables;

type Row = typeof fields.$inferSelect;

/** The fields of one owner. */
const ofOwner = (owner: FieldOwner): SQL | undefined =>
  Match.valueTags(owner, {
    Customers: (): SQL | undefined => eq(fields.of, "customers"),
    Product: ({ productId }) => and(eq(fields.of, "product"), eq(fields.productId, productId)),
    Department: ({ departmentId }) => and(eq(fields.of, "department"), eq(fields.departmentId, departmentId)),
  });

const ownerOf = ({ departmentId, of, productId }: Row): FieldOwner =>
  of === "product" && productId !== null
    ? { _tag: "Product", productId }
    : of === "department" && departmentId !== null
      ? { _tag: "Department", departmentId }
      : { _tag: "Customers" };

const order = [asc(fields.position), asc(fields.key)];

/**
 * The fields of an owner in their order, as they work, with those that are
 * off. An add-on is ordered together with something else, which asks what is
 * needed, so its fields are for staff alone.
 */
const allOf = Effect.fnUntraced(function* (owner: FieldOwner, source: Pick<Writer["Service"], "select">) {
  const rows = yield* source
    .select({ field: fields, groupId: products.groupId })
    .from(fields)
    .leftJoin(products, eq(products.id, fields.productId))
    .where(ofOwner(owner))
    .orderBy(...order);
  return Array.map(rows, ({ field, groupId }) =>
    field.of === "product" && groupId === null ? { ...field, staffOnly: true, required: false } : field,
  );
});

/** Those of them that are on. All others are asked of nobody and shown nowhere. */
const fieldsOf = (...given: Parameters<typeof allOf>) =>
  Effect.map(allOf(...given), Array.filter(Struct.get("enabled")));

/** How many customers, services or tickets there are for the values of a field. */
const holders = sql<number>`case ${fields.of}
  when 'customers' then (select count(*) from ${customers} where ${customers.status} <> 'erased')
  when 'product' then (select count(*) from ${services} where ${services.productId} = ${fields.productId})
  else (select count(*) from ${tickets} where ${tickets.departmentId} = ${fields.departmentId})
end::int`;

/** All fields, or those of one product, by whom they belong to and in the order in which they are asked. */
export const list = Effect.fn("CustomFields.list")(function* ({
  product,
}: {
  readonly product?: ProductId | undefined;
} = {}) {
  const { read } = yield* Database;
  const wanted = product === undefined ? undefined : ofOwner({ _tag: "Product", productId: product });
  const rows = yield* read
    .select({
      field: fields,
      department: departments.name,
      product: products.name,
      filled: sql<number>`(select count(*)::int from ${fieldValues} where ${fieldValues.fieldId} = ${fields.id})`,
      among: holders,
    })
    .from(fields)
    .leftJoin(departments, eq(departments.id, fields.departmentId))
    .leftJoin(products, eq(products.id, fields.productId))
    .leftJoin(productGroups, eq(productGroups.id, products.groupId))
    .where(wanted)
    .orderBy(
      asc(fields.of),
      asc(departments.position),
      asc(departments.id),
      asc(productGroups.position),
      asc(products.position),
      asc(products.id),
      ...order,
    );
  const text = sql<string>`${fieldValues.value} #>> '{}'`;
  const chosen = yield* read
    .select({ id: fields.id, value: text, count: count() })
    .from(fieldValues)
    .innerJoin(fields, eq(fields.id, fieldValues.fieldId))
    .where(and(wanted, sql`${fields.shape} ->> '_tag' = 'Choice'`))
    .groupBy(fields.id, text);
  return Array.map(rows, ({ among, department, field, filled, product: called }): FieldView => ({
    ...Struct.omit(field, ["of", "position", "productId", "departmentId"]),
    owner: ownerOf(field),
    ownerName: department ?? called,
    filled,
    among,
    chosen: Record.fromEntries(
      Array.flatMap(chosen, ({ count: many, id, value }) => (id === field.id ? [[value, many] as const] : [])),
    ),
  }));
});

const kinds = { Customers: "customers", Product: "product", Department: "department" } as const;

/** Whom a new field belongs to. It goes behind all others. */
const placed = (owner: FieldOwner) => ({
  of: kinds[owner._tag],
  productId: owner._tag === "Product" ? owner.productId : null,
  departmentId: owner._tag === "Department" ? owner.departmentId : null,
  position: last(fields.position),
});

/** What a field says, for its owner: a department asks all of its fields with every ticket. */
const columnsOf = ({ _tag }: FieldOwner, input: SoundField) => ({
  ...input,
  asked: _tag === "Department" || input.asked,
});

const isSound = Schema.is(SoundField);
const sound = (input: FieldInput) =>
  isSound(input)
    ? Effect.succeed(input)
    : Effect.fail(new Refused({ rule: "field_pattern_unreadable", part: "shape.pattern" }));

/** Whom fields belong to, which decides what one needs to change them. One that is not there is `NotFound`. */
export const ownersOf = Effect.fn("CustomFields.ownersOf")(function* (ids: ReadonlyArray<FieldId>) {
  const { read } = yield* Database;
  const rows = yield* read
    .select()
    .from(fields)
    .where(inArray(fields.id, [...ids]));
  return yield* Effect.forEach(ids, (id) =>
    asked(
      Effect.succeed(Array.findFirst(rows, (row) => row.id === id).pipe(Option.map(ownerOf), Option.getOrUndefined)),
    ),
  );
});

const saved = Effect.fnUntraced(function* ({ name }: Pick<FieldInput, "name">) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "field", name: translate(name) });
});

/** Only one field asks customers where they have come from: the one that was marked last. */
const forgetOrigin = Effect.fnUntraced(function* ({ origin }: FieldInput, id?: FieldId) {
  if (!origin) return;
  const writer = yield* Writer;
  yield* writer
    .update(fields)
    .set({ origin: false })
    .where(and(eq(fields.origin, true), id === undefined ? undefined : ne(fields.id, id)));
});

/** A product or a department that fields are added to has to be there. */
const present = Effect.fnUntraced(function* (owner: FieldOwner) {
  const writer = yield* Writer;
  if (owner._tag === "Product") {
    yield* asked(writer.query.products.findFirst({ where: { id: owner.productId }, columns: { id: true } }));
  }
  if (owner._tag === "Department") {
    yield* asked(writer.query.departments.findFirst({ where: { id: owner.departmentId }, columns: { id: true } }));
  }
});

export const add = Effect.fn("CustomFields.add")(function* ({ key, owner, ...input }: NewField) {
  const writer = yield* Writer;
  const columns = { ...columnsOf(owner, yield* sound(input)), ...placed(owner), key };
  yield* present(owner);
  yield* forgetOrigin(input);
  const { id } = yield* known(first(writer.insert(fields).values(columns).returning({ id: fields.id })));
  yield* saved(input);
  return id;
});

/** The first part of the name of a name server, such as ns1. */
const prefixField = (key: FieldKey, { description, name }: Pick<FieldInput, "description" | "name">) => ({
  key,
  ...SoundField.make({
    name,
    description,
    shape: { _tag: "Line", most: 63, pattern: "(?i)[a-z0-9]([a-z0-9-]*[a-z0-9])?" },
    staffOnly: false,
    required: false,
    asked: true,
    onInvoice: false,
    origin: false,
    enabled: true,
  }),
});

const serverFields = [
  prefixField(FieldKey.make("ns1_prefix"), {
    name: inEachLanguage(({ serverFields: { firstPrefix } }) => firstPrefix),
    description: inEachLanguage(({ serverFields: { prefixHint } }) => prefixHint),
  }),
  prefixField(FieldKey.make("ns2_prefix"), {
    name: inEachLanguage(({ serverFields: { secondPrefix } }) => secondPrefix),
    description: {},
  }),
];

/**
 * Gives a product of servers what the order of one usually asks besides its
 * host name and root password: the prefixes of two name servers. They are
 * fields like any other, which staff can change.
 */
export const addServerFields = Effect.fn("CustomFields.addServerFields")(function* (productId: ProductId) {
  const writer = yield* Writer;
  yield* writer
    .insert(fields)
    .values(Array.map(serverFields, (input) => ({ ...input, ...placed({ _tag: "Product", productId }) })));
});

/** Puts fields in another order. */
export const arrange = Effect.fn("CustomFields.arrange")(function* (ids: ReadonlyArray<FieldId>) {
  const writer = yield* Writer;
  yield* writer
    .update(fields)
    .set({ position: placeIn(ids, fields.id) })
    .where(inArray(fields.id, [...ids]));
  yield* audit({ _tag: "RecordsArranged", record: "field" });
});

/** Changes a field, and answers whose it is. What was filled in stays, so it keeps its kind of value as long as it has any. */
export const edit = Effect.fn("CustomFields.edit")(function* (id: FieldId, input: FieldInput) {
  const writer = yield* Writer;
  const field = yield* asked(first(writer.select().from(fields).where(eq(fields.id, id)).for("update")));
  const owner = ownerOf(field);
  const kept = yield* first(
    writer.select({ id: fieldValues.fieldId }).from(fieldValues).where(eq(fieldValues.fieldId, id)).limit(1),
  );
  if (field.shape._tag !== input.shape._tag && kept !== undefined) {
    return yield* new Refused({ rule: "field_kind_kept" });
  }
  const columns = columnsOf(owner, yield* sound(input));
  yield* forgetOrigin(input, id);
  yield* writer.update(fields).set(columns).where(eq(fields.id, id));
  yield* saved(input);
  return owner;
});

/** Removes a field with everything that was filled in for it. */
export const remove = Effect.fn("CustomFields.remove")(function* (id: FieldId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(fields).where(eq(fields.id, id)).returning({ name: fields.name })));
  const { translate } = yield* officeWording;
  yield* audit({ _tag: "RecordDeleted", record: "field", name: translate(name) });
});

/**
 * Who fills fields in, and when: staff see all of them and may leave any
 * empty; customers see theirs, and have to fill in what is required; when they
 * sign up or order, they are asked only what is asked then.
 */
export type Asking = "staff" | "customer" | "first";

const isAsked = (asking: Asking) => (field: Row) =>
  asking === "staff" || (!field.staffOnly && (asking === "customer" || field.asked));

const askedOf =
  (asking: Asking) =>
  (field: Row): AskedField & Pick<Row, "id"> => ({
    id: field.id,
    key: field.key,
    name: field.name,
    description: field.description,
    shape: field.shape,
    required: asking !== "staff" && field.required ? "always" : "never",
  });

/** The fields that an owner asks, as a form shows them. */
export const askedFields = Effect.fn("CustomFields.askedFields")(function* (owner: FieldOwner, asking: Asking) {
  const { read } = yield* Database;
  return Array.map(Array.filter(yield* fieldsOf(owner, read), isAsked(asking)), askedOf(asking));
});

/** Whose values they are, with whose fields those are. */
export type Whose =
  | { readonly _tag: "Customer"; readonly customerId: CustomerId }
  | { readonly _tag: "Service"; readonly serviceId: ServiceId; readonly productId: ProductId | null }
  | { readonly _tag: "Ticket"; readonly ticketId: TicketId; readonly departmentId: DepartmentId };

const valuesOf = (whose: Whose): SQL =>
  Match.valueTags(whose, {
    Customer: ({ customerId }) => eq(fieldValues.customerId, customerId),
    Service: ({ serviceId }) => eq(fieldValues.serviceId, serviceId),
    // A ticket keeps what was filled in for the departments that it was in before, which are not the ones asked now.
    Ticket: ({ departmentId, ticketId }): SQL =>
      sql`${fieldValues.ticketId} = ${ticketId} and ${fieldValues.fieldId} in (select ${fields.id} from ${fields} where ${fields.departmentId} = ${departmentId})`,
  });

/** Who has a value, as its row says. */
const holder = (whose: Whose) => ({
  customerId: whose._tag === "Customer" ? whose.customerId : null,
  serviceId: whose._tag === "Service" ? whose.serviceId : null,
  ticketId: whose._tag === "Ticket" ? whose.ticketId : null,
});

/** The owner of the fields of a customer, a service or a ticket. A service without a product has none. */
const ownerFor = (whose: Whose): Option.Option<FieldOwner> =>
  Match.valueTags(whose, {
    Customer: () => Option.some<FieldOwner>({ _tag: "Customers" }),
    Service: ({ productId }) =>
      Option.map(Option.fromNullOr(productId), (id): FieldOwner => ({ _tag: "Product", productId: id })),
    Ticket: ({ departmentId }) => Option.some<FieldOwner>({ _tag: "Department", departmentId }),
  });

type Stored = Pick<typeof fieldValues.$inferSelect, "fieldId" | "value" | "secret">;

const keptOf = (field: Row, stored: Stored | undefined): Kept =>
  field.shape._tag === "Password"
    ? { isStored: stored?.secret !== null && stored !== undefined }
    : (stored?.value ?? (field.shape._tag === "Tick" ? false : ""));

/** The fields of a customer, a service or a ticket with what was filled in, as a page shows them. */
export const filledFields = Effect.fn("CustomFields.filledFields")(function* (whose: Whose, asking: Asking) {
  const { read } = yield* Database;
  const owner = ownerFor(whose);
  if (Option.isNone(owner)) return [];
  const rows = yield* fieldsOf(owner.value, read);
  const stored = yield* read
    .select({ fieldId: fieldValues.fieldId, value: fieldValues.value, secret: fieldValues.secret })
    .from(fieldValues)
    .where(valuesOf(whose));
  return Array.map(Array.filter(rows, isAsked(asking)), (field): FilledField & Pick<Row, "id"> => ({
    ...askedOf(asking)(field),
    value: keptOf(field, Array.findFirst(stored, ({ fieldId }) => fieldId === field.id).pipe(Option.getOrUndefined)),
  }));
});

const wrongAnswer = (key: string) => new Refused({ rule: "field_answer", detail: key, part: `answers.${key}` });

/** Puts an answer into a question. One of the wrong kind is refused. */
const answered = (question: Question, answer: boolean | Redacted.Redacted): Result.Result<Question, Refused> =>
  Match.valueTags(question, {
    Tick: (tick): Result.Result<Question, Refused> =>
      Predicate.isBoolean(answer) ? Result.succeed({ ...tick, value: answer }) : Result.fail(wrongAnswer(tick.key)),
    Secret: (secret) =>
      Predicate.isBoolean(answer) ? Result.fail(wrongAnswer(secret.key)) : Result.succeed({ ...secret, value: answer }),
    Text: (text) =>
      Predicate.isBoolean(answer)
        ? Result.fail(wrongAnswer(text.key))
        : Result.succeed({ ...text, value: Redacted.value(answer) }),
  });

/**
 * Puts answers into the questions of fields, over what is kept of each, and
 * checks the whole by the rules of the fields. What is not answered stays as it
 * is, and has to be right all the same: a field that is required cannot be
 * passed over. Answers to fields that are not asked are refused.
 */
export const answering = Effect.fn("CustomFields.answering")(function* (
  fieldsAsked: ReadonlyArray<readonly [AskedField, Kept | undefined]>,
  answers: Answers,
) {
  const unknown = Array.findFirst(
    Record.keys(answers),
    (key) => !Array.some(fieldsAsked, ([field]) => field.key === key),
  );
  if (Option.isSome(unknown)) {
    return yield* new Refused({ rule: "field_unknown", detail: unknown.value, part: `answers.${unknown.value}` });
  }
  const questions = yield* Effect.forEach(fieldsAsked, ([field, kept]) => {
    const question = questionOf(field, kept);
    const given = answers[field.key];
    return Effect.fromResult(given === undefined ? Result.succeed(question) : answered(question, given));
  });
  yield* Schema.decodeEffect(Questions)(questions).pipe(
    Effect.mapError(({ issue }) =>
      wrongAnswer(
        pipe(
          Array.head(Array.fromIterable(Problem.ofIssue(issue).keys())),
          Option.flatMap((path) => Option.fromUndefinedOr(questions[Number(String.split(".")(path)[0])])),
          Option.match({ onNone: () => "", onSome: ({ key }) => key }),
        ),
      ),
    ),
  );
  return questions;
});

/**
 * Takes what was filled in for a customer, a service or a ticket, and
 * answers the names of the fields that changed.
 */
export const answer = Effect.fn("CustomFields.answer")(function* (whose: Whose, answers: Answers, asking: Asking) {
  const writer = yield* Writer;
  const owner = ownerFor(whose);
  const rows = Option.isNone(owner) ? [] : yield* fieldsOf(owner.value, writer);
  const fieldsAsked = Array.filter(rows, isAsked(asking));
  const stored = yield* writer
    .select({ fieldId: fieldValues.fieldId, value: fieldValues.value, secret: fieldValues.secret })
    .from(fieldValues)
    .where(valuesOf(whose))
    .for("update");
  const keptFor = (field: Row) =>
    keptOf(field, Array.findFirst(stored, ({ fieldId }) => fieldId === field.id).pipe(Option.getOrUndefined));
  const questions = yield* answering(
    Array.map(fieldsAsked, (field) => [askedOf(asking)(field), keptFor(field)]),
    answers,
  );
  const vault = yield* Vault;
  const changed = yield* Effect.forEach(
    Array.zip(fieldsAsked, questions),
    Effect.fnUntraced(function* ([field, question]) {
      if (answers[field.key] === undefined) return Option.none();
      const where = and(eq(fieldValues.fieldId, field.id), valuesOf(whose));
      const kept = { fieldId: field.id, of: field.of, ...holder(whose) };
      const stays = keptFor(field);
      if (question._tag === "Secret") {
        // A password that is not typed stays as it is.
        if (Redacted.value(question.value) === "") return Option.none();
        const secret = yield* vault.seal("field", question.value);
        yield* writer.delete(fieldValues).where(where);
        yield* writer.insert(fieldValues).values({ ...kept, value: null, secret });
        return Option.some(field.name);
      }
      if (question.value === stays) return Option.none();
      yield* writer.delete(fieldValues).where(where);
      if (question.value !== false && question.value !== "") {
        yield* writer.insert(fieldValues).values({ ...kept, value: question.value, secret: null });
      }
      return Option.some(field.name);
    }),
  );
  return Array.getSomes(changed);
});

/**
 * What an invoice of a customer prints of custom fields, as they are now:
 * those of the customer, and those of each service that a line of it is for.
 */
export const printed = Effect.fn("CustomFields.printed")(function* (
  customerId: CustomerId,
  serviceIds: ReadonlyArray<ServiceId>,
) {
  const { read } = yield* Database;
  const rows = yield* read
    .select({ name: fields.name, shape: fields.shape, value: fieldValues.value, serviceId: fieldValues.serviceId })
    .from(fieldValues)
    .innerJoin(fields, eq(fields.id, fieldValues.fieldId))
    .where(
      and(
        fields.enabled,
        fields.onInvoice,
        or(eq(fieldValues.customerId, customerId), inArray(fieldValues.serviceId, serviceIds)),
      ),
    )
    .orderBy(...order);
  const printedOf = (id: ServiceId | null): ReadonlyArray<Printed> =>
    pipe(
      Array.filter(rows, ({ serviceId }) => serviceId === id),
      Array.map(({ name, shape, value }) =>
        Option.map(
          Option.flatMap(Option.fromNullOr(value), (kept) => shownOf(shape, kept)),
          (shown) => ({ name, value: shown }),
        ),
      ),
      Array.getSomes,
    );
  return { ofCustomer: printedOf(null), ofService: (id: ServiceId) => printedOf(id) };
});

/** A value as text, as placeholders and modules read it. A field that is ticked says so in the words of modules. */
const textOf = (value: string | boolean): string => (value === true ? "on" : value === false ? "" : value);

/** The values of a customer, a service or a ticket by the keys of their fields, as far as a reader sees them, without passwords. */
export const textsOf = Effect.fn("CustomFields.textsOf")(function* (whose: Whose, asking: Asking) {
  const { read } = yield* Database;
  const owner = ownerFor(whose);
  if (Option.isNone(owner)) return {};
  const seen = Array.filter(yield* fieldsOf(owner.value, read), isAsked(asking));
  const stored = yield* read
    .select({ fieldId: fieldValues.fieldId, value: fieldValues.value })
    .from(fieldValues)
    .where(valuesOf(whose));
  return Record.fromEntries(
    Array.flatMap(seen, ({ id, key }) =>
      Array.flatMap(stored, ({ fieldId, value }) =>
        fieldId === id && value !== null ? [[key, textOf(value)] as const] : [],
      ),
    ),
  );
});

/** Every value of a service by the keys of its fields, with its passwords, for the module that sets it up. */
export const secretsOf = Effect.fn("CustomFields.secretsOf")(function* ({
  id,
  productId,
}: {
  readonly id: ServiceId;
  readonly productId: ProductId | null;
}) {
  const { read } = yield* Database;
  const vault = yield* Vault;
  if (productId === null) return {};
  const rows = yield* read
    .select({ key: fields.key, value: fieldValues.value, secret: fieldValues.secret })
    .from(fieldValues)
    .innerJoin(fields, eq(fields.id, fieldValues.fieldId))
    .where(and(fields.enabled, eq(fieldValues.serviceId, id), eq(fields.productId, productId)));
  return Record.fromEntries(
    yield* Effect.forEach(rows, ({ key, secret, value }) =>
      secret === null
        ? Effect.succeed([key, Redacted.make(textOf(value ?? ""))] as const)
        : Effect.map(vault.open("field", secret), (opened) => [key, opened] as const),
    ),
  );
});

/** A password that was filled in, for staff who need it. The log keeps that it was shown, and where it belongs. */
export const password = Effect.fn("CustomFields.password")(function* (
  whose: Whose,
  key: FieldKey,
  entryOf: (field: string) => Activity,
  customerId: CustomerId | null,
) {
  const writer = yield* Writer;
  const vault = yield* Vault;
  const { field, secret } = yield* asked(
    first(
      writer
        .select({ field: fields.name, secret: fieldValues.secret })
        .from(fieldValues)
        .innerJoin(fields, eq(fields.id, fieldValues.fieldId))
        .where(and(fields.enabled, valuesOf(whose), eq(fields.key, key))),
    ),
  );
  const sealed = yield* asked(Effect.succeed(secret ?? undefined));
  const { translate } = yield* officeWording;
  yield* audit(entryOf(translate(field)), customerId);
  return { password: yield* vault.open("field", sealed) };
});

/**
 * Brings what was filled in for a service to the product that it becomes:
 * fields of the same name and kind keep it, and the rest is forgotten.
 */
export const moveTo = Effect.fn("CustomFields.moveTo")(function* (serviceId: ServiceId, productId: ProductId | null) {
  const writer = yield* Writer;
  const filled = yield* writer
    .select({ field: fields })
    .from(fieldValues)
    .innerJoin(fields, eq(fields.id, fieldValues.fieldId))
    .where(eq(fieldValues.serviceId, serviceId));
  if (Array.isReadonlyArrayEmpty(filled)) return;
  const next = productId === null ? [] : yield* allOf({ _tag: "Product", productId }, writer);
  yield* Effect.forEach(
    filled,
    ({ field }) => {
      const filledIn = and(eq(fieldValues.serviceId, serviceId), eq(fieldValues.fieldId, field.id));
      return Option.match(
        Array.findFirst(next, ({ key, shape }) => key === field.key && shape._tag === field.shape._tag),
        {
          onNone: () => Effect.asVoid(writer.delete(fieldValues).where(filledIn)),
          onSome: ({ id }) => Effect.asVoid(writer.update(fieldValues).set({ fieldId: id }).where(filledIn)),
        },
      );
    },
    { discard: true },
  );
});
