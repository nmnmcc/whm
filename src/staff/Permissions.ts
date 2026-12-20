/** How the permissions of roles and keys are chosen and shown: for each area together what may be done there. */
import { Array, Option, pipe, String, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import type { Wording } from "#components/Words";
import { Permission } from "#domain/Permission";
import { ReportName } from "#domain/Reports";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Told = Pick<StaffTexts, "permissions" | "report">;

/** What a permission is called beside the others of its area. */
const nameOf = ({ permissions: { special, verbs }, report }: Told, permission: Permission): string =>
  pipe(
    Array.findFirst(ReportName.literals, (name) => permission === `reports.${name}`),
    Option.map((name) => report.report[name].title),
    Option.orElse(() =>
      pipe(
        Struct.keys(special),
        Array.findFirst((each) => each === permission),
        Option.map((each) => special[each]),
      ),
    ),
    Option.orElse(() =>
      pipe(
        Struct.keys(verbs),
        Array.findFirst((verb) => String.endsWith(`.${verb}`)(permission)),
        Option.map((verb) => verbs[verb]),
      ),
    ),
    Option.getOrElse(() => verbs.look),
  );

/** The areas in which some of these permissions lie, each with those. The area is what stands before the dot. */
const byArea = ({ permissions: { areas } }: Told, permissions: ReadonlyArray<Permission>) =>
  pipe(
    Struct.keys(areas),
    Array.map((area) => ({
      area,
      permissions: Array.filter(permissions, (each) => each === area || String.startsWith(`${area}.`)(each)),
    })),
    Array.filter((each) => Array.isReadonlyArrayNonEmpty(each.permissions)),
  );

/** Fields for some of those permissions that whoever chooses `may` give away. */
export const permissionFields = <M, Whole extends object>(
  h: Html.H<M>,
  fields: Fields<M, Whole>,
  texts: Told,
  cell: Cell<ReadonlyArray<Permission>, Whole>,
  { label, may }: { readonly label: string; readonly may: (permission: Permission) => boolean },
) => {
  const { areas, everything } = texts.permissions;
  const offered = Array.filter(Permission.literals, may);
  const hasAll = Array.contains(cell.value, "all");
  return h.div.class("stack").children(
    fields.checks(
      // Whoever may do everything needs nothing else.
      { ...cell, set: (next) => cell.set(Array.contains(next, "all") ? ["all"] : next) },
      {
        label,
        options: Array.map(
          Array.filter(offered, (each) => each === "all"),
          (value) => ({ value, label: everything }),
        ),
      },
    ),
    ...(hasAll
      ? []
      : Array.map(byArea(texts, offered), ({ area, permissions }) =>
          h.div.key(area).children(
            fields.checks(cell, {
              label: areas[area],
              options: Array.map(permissions, (value) => ({ value, label: nameOf(texts, value) })),
            }),
          ),
        )),
  );
};

/** The permissions that something has, in a cell of a table. */
export const PermissionList = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: Told,
  permissions: ReadonlyArray<Permission>,
) => {
  const { areas, everything, granted, nothing } = texts.permissions;
  if (Array.contains(permissions, "all")) return h.div(everything);
  if (Array.isReadonlyArrayEmpty(permissions)) return h.div(nothing);
  return h.ul
    .class("plain")
    .children(
      ...Array.map(byArea(texts, permissions), ({ area, permissions: some }) =>
        h.li
          .key(area)
          .children(granted(areas[area], words.format.list(Array.map(some, (each) => nameOf(texts, each))))),
      ),
    );
};
