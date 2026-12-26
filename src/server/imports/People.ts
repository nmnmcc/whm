/** The customers of an import, those who own their accounts, and their contacts. */
import { Array, Effect, Function, Option, pipe, Record, Result, Schema, String, Struct } from "effect";
import { SecureRandom } from "effect/crypto";

import type { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import { ContactId, CustomerId, UserId } from "#domain/Ids";
import type { ImportFault, ImportRemark, RowOf } from "#domain/Imports";
import { dialledIn, Phone } from "#domain/Phone";
import { Terms } from "#domain/Terms";
import type { CountryCode } from "#domain/Text";

import type * as tables from "../database/schema/index.ts";
import * as Logins from "../Logins.ts";
import { Office } from "../Operation.ts";
import { located, type Placed } from "../Places.ts";
import { isUsable } from "../security/Passwords.ts";
import { type Ground, pair } from "./Ground.ts";
import {
  all,
  type Candidate,
  candidates,
  finder,
  type Fit,
  type Judged,
  judging,
  noonOf,
  pass,
  repeats,
  unless,
  wherePossible,
} from "./Passing.ts";
import { readIn, type Tables } from "./Reading.ts";

type NewUser = typeof tables.users.$inferInsert & { readonly id: UserId };
type NewCustomer = typeof tables.customers.$inferInsert & { readonly id: CustomerId };
type NewContact = typeof tables.contacts.$inferInsert & { readonly id: ContactId };

/** A customer, as far as what belongs to them has to know. */
export type Owner = Pick<
  typeof tables.customers.$inferSelect,
  "address" | "company" | "currency" | "id" | "language" | "name" | "phone" | "taxId"
> & { readonly email: string; readonly decimals: number };

/** The amount that a column says, in the currency of a customer. Without any, it is nothing. */
export const amountIn =
  ({ must }: Pick<ReturnType<typeof judging>, "must">, decimals: number) =>
  (column: string, text = "0"): Judged<Amount.Amount> =>
    must(
      column,
      Result.fromOption(Amount.parse(text, decimals), (): ImportFault => ({
        _tag: "Field",
        problem: { _tag: "NotNumber" },
      })),
    );

/** The price that a column says, which is not below nothing. */
export const priceIn =
  (line: Pick<ReturnType<typeof judging>, "must" | "problem">, decimals: number) =>
  (column: string, text?: string): Judged<Amount.Amount> =>
    Result.filterOrFail(
      amountIn(line, decimals)(column, text),
      (amount) => amount >= 0,
      () => [line.problem(column, { _tag: "Field", problem: { _tag: "TooSmall", least: 0 } })],
    );

type Written = Partial<
  Pick<
    RowOf<"contacts">,
    "address1" | "address2" | "address3" | "area" | "city" | "country" | "district" | "phone" | "postcode"
  >
>;

/** The address that a line says. One that no letter can be sent to is none. */
const addressOf = (row: Written): Fit<Placed<Address> | null> => {
  const { address1, address2, address3, area = "", city = "", country, district = "", postcode = "" } = row;
  const lines = Array.filter([address1, address2, address3], (line) => line !== undefined);
  if (country === undefined || !Array.isReadonlyArrayNonEmpty(lines)) {
    const isTold = country !== undefined || lines.length > 0 || String.isNonEmpty(city + area + district + postcode);
    return { value: null, remarks: isTold ? [{ _tag: "NoAddress" }] : [] };
  }
  const value = located({ country, area, locality: city, district, postcode, sortingCode: "", lines });
  const isLost = String.isNonEmpty(area) && String.isEmpty(value.area);
  return { value, remarks: isLost ? [{ _tag: "LeftOut", column: "area" }] : [] };
};

const phoneOf = ({ country, phone }: { readonly country?: CountryCode; readonly phone?: string }) =>
  wherePossible("phone", phone, (text) => Schema.decodeOption(Phone)(dialledIn(country, text)));

/** The names of the way to pay that somebody likes, if there is such a way here. */
export const gatewayOf = ({ catalog }: Pick<Ground, "catalog">, name: string | undefined) =>
  wherePossible("gateway", name, (text) => Result.getSuccess(catalog.gateway(text)));

/** The customers, with those who sign in to their accounts. Who owns several of them is one person. */
export const customers = Effect.fn("People.customers")(function* (ground: Ground, files: Tables) {
  const { now, settings, today } = yield* Office;
  const random = yield* SecureRandom.SecureRandom;
  const { catalog, people, taken } = ground;
  const isTaken = new Set(Array.map(taken.emails, Struct.get("name")));
  const rows = readIn(files.customers);
  const hashes = Array.dedupe(
    Array.filterMap(rows, ({ passwordHash }) => Result.fromNullishOr(passwordHash, Function.constVoid)),
  );
  const usable = new Set(yield* Effect.filter(hashes, isUsable));
  const newcomers = Array.filter(
    Array.dedupe(Array.map(rows, ({ email, ownerEmail = email }) => ownerEmail)),
    (email) => !people.has(email),
  );
  const newIds = new Map(
    yield* Effect.forEach(newcomers, (email) => Effect.map(random.uuidV7(), (id) => [email, UserId.make(id)] as const)),
  );
  const ownCurrency = yield* Effect.orDie(Effect.fromOption(catalog.ownCurrency));

  const judge = (record: RowOf<"customers">, { recordId, row }: Candidate<"customers">) => {
    const line = judging("customers", row.line);
    const { email, ownerEmail = email, passwordHash } = record;
    const person = people.get(ownerEmail);
    const ownerId = person === undefined ? newIds.get(ownerEmail) : person.isTheirs ? person.id : undefined;
    const isUseless = passwordHash !== undefined && (person !== undefined || !usable.has(passwordHash));
    const address = addressOf(record);
    const phone = phoneOf(record);
    const gateway = gatewayOf(ground, record.gateway);
    return pipe(
      all({
        currency: line.must("currency", catalog.currency(record.currency ?? ownCurrency.code)),
        group: line.may("group", record.group, catalog.group),
        isFree: unless(isTaken.has(email), () => line.problem("email", { _tag: "Taken", value: email })),
        // Anybody could have signed up here with the address of a customer, and would get the account.
        ownerId: Result.fromNullishOr(ownerId, () => [
          line.problem(record.ownerEmail === undefined ? "email" : "ownerEmail", { _tag: "Taken", value: ownerEmail }),
        ]),
      }),
      Result.flatMap(({ currency, group, ownerId: owner }) =>
        Result.map(priceIn(line, currency.decimals)("credit", record.credit), (credit) => {
          const customer = {
            id: CustomerId.make(recordId),
            ownerId: owner,
            groupId: group?.id ?? null,
            currency: currency.code,
            status: record.status ?? "active",
            // When an account closed there is not told, nor why.
            closing:
              record.status === "closed" ? { closesOn: today, erasesOn: null, cause: "other", isMailed: false } : null,
            email,
            name: record.name,
            company: record.company ?? "",
            address: address.value,
            phone: phone.value,
            taxId: record.taxId ?? "",
            language: record.language ?? settings.language,
            ...Record.map(Terms.fields, (_, term) => record[term] ?? false),
            marketing: record.marketing === true ? "all" : "none",
            gateway: gateway.value,
            createdAt: record.registeredOn === undefined ? now : noonOf(record.registeredOn),
          } satisfies NewCustomer;
          const user: NewUser = {
            id: owner,
            email: ownerEmail,
            name: record.ownerName ?? record.name,
            language: customer.language,
            passwordHash: passwordHash === undefined || isUseless ? null : passwordHash,
            verifiedAt: record.verified === true ? now : null,
            createdAt: customer.createdAt,
          };
          return {
            value: { customer, credit, decimals: currency.decimals, notes: record.notes, user },
            remarks: [
              ...address.remarks,
              ...phone.remarks,
              ...gateway.remarks,
              ...(isUseless ? [{ _tag: "LeftOut", column: "passwordHash" } satisfies ImportRemark] : []),
            ],
          };
        }),
      ),
    );
  };

  const given = yield* candidates(ground, "customers", files.customers, ({ registeredOn = "" }) => registeredOn);
  const passed = pass("customers", given, judge);
  const users = pipe(
    passed.coming,
    Array.map(({ value }) => value.user),
    Array.filter(({ email }) => newIds.has(email)),
    Array.groupBy(({ email }) => email),
    Record.values,
    // Whoever owns several accounts signs in with the first password that is told of them.
    Array.map((same) => ({
      ...Array.headNonEmpty(same),
      // Nobody tells since when it was theirs there.
      ...Option.match(
        Array.head(Array.getSomes(Array.map(same, ({ passwordHash }) => Option.fromNullishOr(passwordHash)))),
        {
          onNone: () => Logins.withoutPassword,
          onSome: (passwordHash) => ({ passwordHash, passwordSince: now }),
        },
      ),
    })),
  );
  const find = finder(
    ground,
    "customers",
    passed,
    ({ customer, decimals }): Owner => ({ ...customer, decimals }),
    ({ customerId }) => ownerIn(ground, customerId),
  );
  return { ...passed, users, find };
});
export type Customers = Effect.Success<ReturnType<typeof customers>>;

/** A customer that is here since an import before, unless the account was erased. */
const ownerIn = ({ catalog, customers: here }: Ground, id: CustomerId | null): Owner | undefined => {
  const customer = id === null ? undefined : here.get(id);
  const currency = customer === undefined ? undefined : Result.getOrUndefined(catalog.currency(customer.currency));
  return customer === undefined || customer.email === null || currency === undefined
    ? undefined
    : { ...customer, email: customer.email, decimals: currency.decimals };
};

/** The contacts. They get copies of mails, and are invited by hand if they are to sign in. */
export const contacts = Effect.fn("People.contacts")(function* (ground: Ground, files: Tables, owners: Customers) {
  const { now } = yield* Office;
  const here = new Set(Array.map(ground.taken.contacts, ({ customerId, email }) => pair(customerId, email)));
  const isRepeated = repeats(readIn(files.contacts), ({ customer, email }) => pair(customer, email));
  const given = yield* candidates(ground, "contacts", files.contacts, () => "");
  return pass("contacts", given, (record, { recordId, row }) => {
    const { must, problem } = judging("contacts", row.line);
    const { email } = record;
    const address = addressOf(record);
    const phone = phoneOf(record);
    return Result.flatMap(must("customer", owners.find(record.customer)), (owner) =>
      Result.map(
        all({
          isOnce: unless(isRepeated(record), () => problem("email", { _tag: "Twice", value: email })),
          isFree: unless(here.has(pair(owner.id, email)), () => problem("email", { _tag: "Taken", value: email })),
        }),
        () => ({
          value: {
            id: ContactId.make(recordId),
            customerId: owner.id,
            email,
            name: record.name,
            company: record.company ?? "",
            address: address.value,
            phone: phone.value,
            language: record.language ?? owner.language,
            rights: null,
            copies: record.copies ?? [],
            createdAt: now,
          } satisfies NewContact,
          remarks: [...address.remarks, ...phone.remarks],
        }),
      ),
    );
  });
});
export type Contacts = Effect.Success<ReturnType<typeof contacts>>;
