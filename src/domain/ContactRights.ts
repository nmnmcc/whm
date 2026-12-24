/** What owners let others do in their account: every permission by the part it is about, and the sets that most people want. */
import { Array, Equal, HashSet, Option, Schema, SchemaIssue, SchemaTransformation, Struct } from "effect";

import { ContactPermission, type PermissionArea, PermissionSet } from "./Vocabulary.ts";

const areas: Readonly<Record<ContactPermission, PermissionArea>> = {
  profile: "account",
  contacts: "account",
  mails: "account",
  orders: "billing",
  billing: "billing",
  quotes: "billing",
  affiliate: "billing",
  services: "holdings",
  "services.change": "holdings",
  "services.access": "holdings",
  domains: "holdings",
  "domains.change": "holdings",
  "domains.transfer": "holdings",
  support: "help",
  projects: "help",
  "projects.change": "help",
};

export const permissionsOf = (area: PermissionArea): ReadonlyArray<ContactPermission> =>
  Array.filter(ContactPermission.literals, (permission) => areas[permission] === area);

/** To look is to read and nothing else: with these nobody orders, pays or changes anything. */
export const sets: Readonly<Record<Exclude<PermissionSet, "chosen">, ReadonlyArray<ContactPermission>>> = {
  everything: ContactPermission.literals,
  billing: ["billing"],
  look: ["services", "domains", "projects"],
};

/** The set that these permissions are, in whatever order they come. */
export const setOf = (permissions: ReadonlyArray<ContactPermission>): PermissionSet =>
  Option.getOrElse(
    Array.findFirst(Struct.keys(sets), (name) =>
      Equal.equals(HashSet.fromIterable(sets[name]), HashSet.fromIterable(permissions)),
    ),
    () => "chosen",
  );

export const Permissions = Schema.Array(ContactPermission).check(Schema.isMinLength(1));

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
