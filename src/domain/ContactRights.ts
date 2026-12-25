/**
 * What owners let others do in their account: every permission by the part it is about, the sets that most people want,
 * and what limits them.
 */
import { Array, Equal, HashSet, Option, Schema, SchemaIssue, SchemaTransformation, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { fitting } from "./Problem.ts";
import { HostName } from "./Text.ts";
import { AccountMailKind, ContactPermission, type PermissionArea, PermissionSet } from "./Vocabulary.ts";

const areas: Readonly<Record<ContactPermission, PermissionArea>> = {
  services: "services",
  "services.change": "services",
  "services.access": "services",
  domains: "domains",
  "domains.change": "domains",
  "domains.transfer": "domains",
  billing: "billing",
  quotes: "billing",
  orders: "billing",
  support: "support",
  projects: "support",
  affiliate: "support",
  mails: "account",
  profile: "account",
  contacts: "account",
};

export const permissionsOf = (area: PermissionArea): ReadonlyArray<ContactPermission> =>
  Array.filter(ContactPermission.literals, (permission) => areas[permission] === area);

/** What somebody has to see to change something of it. */
const seen: Readonly<Partial<Record<ContactPermission, ContactPermission>>> = {
  "services.change": "services",
  "services.access": "services",
  "domains.change": "domains",
  "domains.transfer": "domains",
};

/** Permissions with all that they need. */
export const completed = (permissions: ReadonlyArray<ContactPermission>): ReadonlyArray<ContactPermission> => {
  const needed = Array.flatMap(permissions, (permission) => Array.fromNullishOr(seen[permission]));
  return Array.filter(ContactPermission.literals, (each) => Array.contains([...permissions, ...needed], each));
};

/** What is left of permissions without one of them, and without those that need it. */
export const without = (
  permissions: ReadonlyArray<ContactPermission>,
  taken: ContactPermission,
): ReadonlyArray<ContactPermission> => Array.filter(permissions, (each) => each !== taken && seen[each] !== taken);

/** What is about websites, and can be let to somebody who gets to one of them only. The rest is about the whole account. */
const WebsitePermission = ContactPermission.pick([
  "services",
  "services.change",
  "services.access",
  "domains",
  "domains.change",
  "domains.transfer",
  "support",
  "projects",
]);
export const isOfWebsites = Schema.is(WebsitePermission);

/** To look is to read and nothing else: with these nobody orders, pays or changes anything. */
export const sets: Readonly<Record<Exclude<PermissionSet, "chosen">, ReadonlyArray<ContactPermission>>> = {
  everything: ContactPermission.literals,
  billing: ["billing"],
  technical: ["services", "services.access", "domains", "domains.change", "support", "projects"],
  look: ["services", "domains"],
};

/** The set that these permissions are, in whatever order they come. */
export const setOf = (permissions: ReadonlyArray<ContactPermission>): PermissionSet =>
  Option.getOrElse(
    Array.findFirst(Struct.keys(sets), (name) =>
      Equal.equals(HashSet.fromIterable(sets[name]), HashSet.fromIterable(permissions)),
    ),
    () => "chosen",
  );

/** Whoever may change something sees it as well, whether or not that was said. */
export const Permissions = Schema.Array(ContactPermission)
  .check(Schema.isMinLength(1))
  .pipe(Schema.decode(SchemaTransformation.transform({ decode: completed, encode: (permissions) => permissions })));

const missing = new SchemaIssue.MissingKey(undefined);

/** Permissions as a form asks for them: first for a set, and one by one only from those who want that. */
export const PermissionChoice = Schema.Struct({
  /** Nothing is chosen beforehand, as to let somebody do everything should be said and not overlooked. */
  set: Schema.NullOr(PermissionSet),
  chosen: Schema.Array(ContactPermission),
})
  .check(
    Schema.makeFilter(({ chosen, set }) =>
      set === null
        ? { path: ["set"], issue: missing }
        : set !== "chosen" || Array.isReadonlyArrayNonEmpty(chosen) || { path: ["chosen"], issue: missing },
    ),
  )
  .pipe(
    Schema.decodeTo(
      Permissions,
      SchemaTransformation.transform({
        decode: ({ chosen, set }) => (set === null || set === "chosen" ? chosen : sets[set]),
        encode: (permissions) => ({ set: setOf(permissions), chosen: permissions }),
      }),
    ),
  );

const limits = {
  /** The only website that they get to, which is what the account has under a domain. Without one they get to all of it. */
  website: Schema.NullOr(HostName),
  /** The last day on which they get in, if there is one. */
  until: Schema.NullOr(CalendarDate),
  /** Whether they get in only with a second step. */
  needsSecondStep: Schema.Boolean,
};

const fits = fitting(
  "website",
  "whole_account",
  ({ permissions, website }: { readonly permissions: typeof Permissions.Type; readonly website: HostName | null }) =>
    website === null || Array.every(permissions, isOfWebsites),
);

/** What somebody may do in an account of which they are not the owner, and how far they get in it. */
export const Rights = Schema.Struct({ permissions: Permissions, ...limits }).check(fits);
export type Rights = typeof Rights.Type;

/** What the former owner of an account may do there, who asks for nothing. */
export const allRights: Rights = {
  permissions: ContactPermission.literals,
  website: null,
  until: null,
  needsSecondStep: false,
};

/** Whether the time is over for which somebody was let in. */
export const isOver = (rights: Rights | null, today: CalendarDate): boolean =>
  rights !== null && rights.until !== null && rights.until < today;

/**
 * Whether the limits of what somebody gives hold them at least as much as their own do: they end no later, and demand a
 * second step if theirs do. Whoever may give anything gets to the whole account, so that no website limits them.
 */
export const isWithin = (own: Rights, given: Rights): boolean =>
  (own.until === null || (given.until !== null && given.until <= own.until)) &&
  (!own.needsSecondStep || given.needsSecondStep);

const ofWebsites = Schema.is(AccountMailKind.pick(["product", "domain", "support"]));

/** Whether mails of a kind can be copied to a contact. Whoever gets to one website only gets none about the whole account. */
export const isCopied =
  (rights: Rights | null) =>
  (kind: AccountMailKind): boolean =>
    (rights?.website ?? null) === null || ofWebsites(kind);

/** With which permission somebody reads on the pages what the mails of a kind say. */
const readWith: Readonly<Record<AccountMailKind, ContactPermission>> = {
  general: "profile",
  invoice: "billing",
  product: "services",
  domain: "domains",
  support: "support",
  network: "services",
  affiliate: "affiliate",
};

/** Whether somebody with these permissions could read anyway what the mails of a kind say. */
export const mayRead = (permissions: ReadonlyArray<ContactPermission>, kind: AccountMailKind): boolean =>
  Array.contains(permissions, "mails") || Array.contains(permissions, readWith[kind]);

/** The same as a form asks for it. */
export const RightsForm = Schema.Struct({ permissions: PermissionChoice, ...limits }).check(fits);
