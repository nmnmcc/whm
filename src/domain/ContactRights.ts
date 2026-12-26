/**
 * What owners let others do in their account: every permission by the part it is about, the sets that most people want,
 * and what limits them.
 */
import {
  Array,
  DateTime,
  Duration,
  Equal,
  HashSet,
  Option,
  Schema,
  SchemaIssue,
  SchemaTransformation,
  Struct,
} from "effect";

import { includesAll } from "./Access.ts";
import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { fitting } from "./Problem.ts";
import { HostName, Notes } from "./Text.ts";
import {
  AccountMailKind,
  ContactPermission,
  type NamedSet,
  type PermissionArea,
  PermissionSet,
  PermissionTime,
} from "./Vocabulary.ts";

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
export const sets: Readonly<Record<NamedSet, ReadonlyArray<ContactPermission>>> = {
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

/** What both of two rights let somebody do, within the limits of both, if that is anything. */
export const common = (one: Rights, other: Rights): Option.Option<Rights> => {
  const website = one.website ?? other.website;
  const permissions = Array.filter(
    one.permissions,
    (each) => Array.contains(other.permissions, each) && (website === null || isOfWebsites(each)),
  );
  const isElsewhere = other.website !== null && other.website !== website;
  const endsSooner = one.until === null || (other.until !== null && isBefore(other.until, one.until));
  return isElsewhere || Array.isReadonlyArrayEmpty(permissions)
    ? Option.none()
    : Option.some({
        permissions,
        website,
        until: endsSooner ? other.until : one.until,
        needsSecondStep: one.needsSecondStep || other.needsSecondStep,
      });
};

/** What a member asks for who may not do something in the account, for how long, and why. */
export const PermissionRequest = Schema.Struct({
  permissions: Permissions,
  time: PermissionTime,
  note: Notes.check(Schema.isMaxLength(1000)),
});
export type PermissionRequest = typeof PermissionRequest.Type;

/** The same as it is kept until it is answered. */
export const KeptRequest = Schema.Struct({ ...PermissionRequest.fields, askedAt: Schema.DateTimeUtc });
export type KeptRequest = typeof KeptRequest.Type;

export const OpenRequest = Schema.Struct({
  ...KeptRequest.fields,
  /** From when on it counts no more. */
  expiresAt: Schema.DateTimeUtc,
});
export type OpenRequest = typeof OpenRequest.Type;

/** For how long a request waits for an answer. */
const patience = Duration.days(7);

/** A request, as long as it can be answered. */
export const openOf = (request: KeptRequest | null, now: DateTime.Utc): OpenRequest | null => {
  if (request === null) return null;
  const expiresAt = DateTime.addDuration(request.askedAt, patience);
  return DateTime.isGreaterThan(expiresAt, now) ? { ...request, expiresAt } : null;
};

/**
 * The request that somebody answers. Whoever allows or declines says which one they have seen, as whoever made it may
 * have asked for something else since.
 */
export const AnsweredRequest = Schema.Struct({
  /** When it was made, as the request itself tells it. */
  askedAt: Schema.DateTimeUtc,
});
export type AnsweredRequest = typeof AnsweredRequest.Type;

/** Something that a member may do for a while, besides what they may do anyway. */
export const PermissionGrant = Schema.Struct({ permission: ContactPermission, until: Schema.DateTimeUtc });
export type PermissionGrant = typeof PermissionGrant.Type;

/** Those of them that have not ended. */
export const currentOf = (grants: ReadonlyArray<PermissionGrant>, now: DateTime.Utc): ReadonlyArray<PermissionGrant> =>
  Array.filter(grants, ({ until }) => DateTime.isGreaterThan(until, now));

export interface Allowed {
  readonly rights: Rights | null;
  readonly grants: ReadonlyArray<PermissionGrant>;
}

/** All that a member may do at a moment, for a while or for good. */
export const permissionsAt = ({ grants, rights }: Allowed, now: DateTime.Utc): ReadonlyArray<ContactPermission> =>
  Array.dedupe([...(rights?.permissions ?? []), ...Array.map(currentOf(grants, now), ({ permission }) => permission)]);

/** What somebody who may do this in an account can ask for besides. Whoever gets to one website gets nothing about the rest. */
export const missingFor = ({
  permissions,
  website,
}: {
  readonly permissions: ReadonlyArray<ContactPermission>;
  readonly website: HostName | null;
}): ReadonlyArray<ContactPermission> =>
  Array.filter(
    Array.difference(ContactPermission.literals, permissions),
    (each) => website === null || isOfWebsites(each),
  );

/** What somebody may do in an account besides its owner, and whom they ask for more. */
export const OwnRights = Schema.Struct({
  /** The name of whoever owns the account, and answers. */
  owner: Schema.String,
  /** What they may do always, and how far. The owner may do everything, and has none. */
  rights: Schema.NullOr(Rights),
  /** What they may do besides for a while. */
  grants: Schema.Array(PermissionGrant),
  /** What they have asked for, as long as it waits for an answer. */
  request: Schema.NullOr(OpenRequest),
});
export type OwnRights = typeof OwnRights.Type;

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

/** What a contact may do and gets copies of, which is what decides who has a say about them. */
export interface Standing {
  readonly copies: ReadonlyArray<AccountMailKind>;
  readonly rights: Rights | null;
}

/**
 * What keeps somebody from having a say about a contact: what that one may do, what they get copies of, or that they
 * are limited less. So nobody gives more than they have, and nobody sends the invitation of somebody who was given more
 * to an address of their own. The owner and staff, who are `null` here, have a say about everybody.
 */
export const beyond = (
  own: Pick<Standing, "rights"> | null,
  { copies, rights }: Standing,
): Option.Option<"copies_not_yours" | "limits_not_yours" | "permission_not_yours"> => {
  if (own === null) return Option.none();
  const permissions = own.rights?.permissions ?? [];
  return !includesAll(permissions, rights?.permissions ?? [])
    ? Option.some("permission_not_yours")
    : !Array.every(copies, (kind) => mayRead(permissions, kind))
      ? Option.some("copies_not_yours")
      : own.rights === null || rights === null || isWithin(own.rights, rights)
        ? Option.none()
        : Option.some("limits_not_yours");
};

/**
 * A contact as whoever wants a say about them has to match them: with what they may do for a while, as long as that
 * lasts. One's own side is what one has for good, so that nobody hands on what they were lent.
 */
export const standingAt = (
  { copies, grants, rights }: Standing & Pick<Allowed, "grants">,
  now: DateTime.Utc,
): Standing => ({
  copies,
  rights: rights === null ? null : { ...rights, permissions: permissionsAt({ grants, rights }, now) },
});

/** Whether a member is still let in and may do something now, for a while or for good. */
export const mayStill = (
  member: Allowed,
  permission: ContactPermission,
  now: DateTime.Utc,
  today: CalendarDate,
): boolean => !isOver(member.rights, today) && Array.contains(permissionsAt(member, now), permission);

/**
 * Whether a member could invite somebody now: they are still let in, may change who gets into the account, and the
 * other one is to have no more than they have.
 */
export const couldInvite = (member: Allowed, invited: Standing, now: DateTime.Utc, today: CalendarDate): boolean =>
  mayStill(member, "contacts", now, today) && Option.isNone(beyond(member, invited));

/** The same as a form asks for it. */
export const RightsForm = Schema.Struct({ permissions: PermissionChoice, ...limits }).check(fits);
