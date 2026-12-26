/** How the permissions of roles and keys are chosen and shown: a row for each area, with how far one gets there. */
import { Array, Option, pipe, Result, String, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { BareCheck, Check } from "#components/Control";
import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { Unfold } from "#components/Unfold";
import type { Wording } from "#components/Words";
import { grants, looking, type Need, Permission, PermissionArea, turned } from "#domain/Permission";
import { ReportName } from "#domain/Reports";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Told = Pick<StaffTexts, "permissions" | "report">;
type Permissions = ReadonlyArray<Permission>;

/** What a permission is called beside the others of its area. */
export const nameOf = ({ permissions: { special, verbs }, report }: Told, permission: Permission): string =>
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

/** What one needs to do something, as whoever grants it finds it. */
export const neededName = (texts: Told, needed: Need): string => {
  const { areas } = texts.permissions;
  const area = Option.getOrElse(
    Array.findFirst(PermissionArea.literals, (each) => each === needed || String.startsWith(`${each}.`)(needed)),
    () => null,
  );
  const name = needed === "reports" ? "" : nameOf(texts, needed);
  return Array.join(Array.filter([area === null ? "" : areas[area], name], String.isNonEmpty), " · ");
};

/** All that one needs, or asks for. */
export const neededNames = (texts: Told, { format }: Wording, needs: ReadonlyArray<Need>): string =>
  format.list(Array.map(needs, (needed) => neededName(texts, needed)));

/** Those of them that lie in an area, which is what stands before the dot. */
const within = (area: PermissionArea, permissions: Permissions): Permissions =>
  Array.filter(permissions, (each) => each === area || String.startsWith(`${area}.`)(each));

/** The areas in which some of these permissions lie, each with those. */
const byArea = (permissions: Permissions) =>
  pipe(
    Array.map(PermissionArea.literals, (area) => ({ area, permissions: within(area, permissions) })),
    Array.filter((each) => Array.isReadonlyArrayNonEmpty(each.permissions)),
  );

/** Those of them with which one looks and does no more. */
const looksIn = (permissions: Permissions): Permissions => Array.intersection(permissions, looking);

const areSame = (some: Permissions, others: Permissions): boolean =>
  some.length === others.length && Array.isReadonlyArrayEmpty(Array.difference(some, others));

/** How far one gets in most areas, each step further than the one before it. */
export const steps = ["look", "change", "delete"] as const;
type Step = (typeof steps)[number];

/** An area, what each step in it takes, and what goes beyond them. */
export interface AreaRights extends Readonly<Record<Step, Permissions>> {
  readonly area: PermissionArea;
  readonly single: Permissions;
}

/** The areas of these permissions. To look at reports takes one permission for each of them. */
export const areasOf = (permissions: Permissions): ReadonlyArray<AreaRights> =>
  Array.map(byArea(permissions), ({ area, permissions: all }) => {
    const has = (name: string) => Array.filter(all, (each) => each === name);
    const further = { change: has(`${area}.change`), delete: has(`${area}.delete`) };
    return area === "reports"
      ? { area, ...further, look: all, single: all }
      : {
          area,
          ...further,
          look: has(area),
          single: Array.filter(all, (each) => !Array.contains([area, ...further.change, ...further.delete], each)),
        };
  });

/** Those of them that somebody has with these permissions. */
export const heldOf = (permissions: Permissions, some: Permissions): Permissions =>
  Array.filter(some, (each) => grants(permissions, each));

/** Something that is not saved yet, and what would take it back. */
interface Changed {
  readonly key: string;
  readonly area: PermissionArea;
  readonly name: string;
  readonly before: string;
  readonly after: string;
  readonly undone: Permissions;
}

/** What is different from what was there before, for each area and each single permission. */
export const changesOf = (texts: Told, words: Pick<Wording, "format">, before: Permissions, after: Permissions) => {
  const { areas, off, on, verbs } = texts.permissions;
  const furthest = (permissions: Permissions, rights: AreaRights): string => {
    const seen = heldOf(permissions, rights.look).length;
    if (rights.area === "reports" && seen > 0) return amountOf(words, seen, rights.look.length);
    return verbs[
      Option.getOrElse(
        Array.findLast(steps, (step) => Array.isReadonlyArrayNonEmpty(heldOf(permissions, rights[step]))),
        () => "none" as const,
      )
    ];
  };
  /** The same as before for some of them, each as it was. */
  const undone = (some: Permissions) =>
    Array.reduce(some, after, (all, each) => turned(all, [each], grants(before, each)));
  const isChanged = (some: Permissions) => Array.some(some, (each) => grants(before, each) !== grants(after, each));

  return Array.flatMap(
    areasOf(Array.filter(Permission.literals, (each) => each !== "all")),
    (rights): ReadonlyArray<Changed> => {
      const { area, single } = rights;
      const own = Array.flatMap(steps, (step) => rights[step]);
      return [
        ...(isChanged(own)
          ? [
              {
                key: area,
                area,
                name: areas[area],
                before: furthest(before, rights),
                after: furthest(after, rights),
                undone: undone(own),
              },
            ]
          : []),
        ...pipe(
          area === "reports" ? [] : single,
          Array.filter((each) => isChanged([each])),
          Array.map((each) => ({
            key: each,
            area,
            name: nameOf(texts, each),
            before: grants(before, each) ? on : off,
            after: grants(after, each) ? on : off,
            undone: undone([each]),
          })),
        ),
      ];
    },
  );
};

/** So many of so many. */
export const amountOf = ({ format }: Pick<Wording, "format">, some: number, all: number): string =>
  `${format.number(some)} / ${format.number(all)}`;

/** A row for each area: how far one gets there, and what goes beyond that. */
const RightsTable = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  texts: Told,
  cell: Cell<Permissions, Whole>,
  { changed, offered }: { readonly offered: Permissions; readonly changed: ReadonlyArray<PermissionArea> },
) => {
  const { permissions: own } = texts;
  const { areas, granted, verbs } = own;

  /** A box for some of them at once. */
  const box = (key: string, some: Permissions, label: string, isBare: boolean) => {
    const held = heldOf(cell.value, some).length;
    return fields.drawn({ ...cell, path: `${cell.path}.${key}` }, (inside, tell) =>
      (isBare ? BareCheck : Check)(inside, {
        label,
        name: `${cell.path}.${key}`,
        isChecked: held === some.length,
        isPartly: held > 0 && held < some.length,
        onToggle: (isOn) => tell(cell.set(turned(cell.value, some, isOn))),
      }),
    );
  };

  const singles = ({ area, single }: AreaRights) => {
    const boxes = h.div
      .class("rights-single")
      .attrs({ role: "group", "aria-label": areas[area] })
      .children(...Array.map(single, (each) => box(each, [each], nameOf(texts, each), false)));
    // There are many reports, and most people see all of them or none.
    return area === "reports"
      ? Unfold(h, amountOf(words, heldOf(cell.value, single).length, single.length), boxes)
      : boxes;
  };

  return h.table.class("rights").children(
    h.thead(
      h.tr(
        h.th.attr("scope", "col").children(own.name),
        ...Array.map(steps, (step) => h.th.key(step).attr("scope", "col").children(verbs[step])),
        h.th.attr("scope", "col").children(own.single),
      ),
    ),
    h.tbody(
      ...Array.map(areasOf(offered), (rights) => {
        const { area, single } = rights;
        return h.tr.key(area).children(
          h.th
            .attr("scope", "row")
            .children(areas[area], Array.contains(changed, area) && h.span.class("tag").children(own.changed)),
          ...Array.map(steps, (step) =>
            h.td
              .key(step)
              .attr("data-name", verbs[step])
              .children(
                Array.isReadonlyArrayNonEmpty(rights[step]) &&
                  box(`${area}.${step}`, rights[step], granted(areas[area], verbs[step]), true),
              ),
          ),
          h.td.children(Array.isReadonlyArrayNonEmpty(single) && singles(rights)),
        );
      }),
    ),
  );
};

/** Fields for some of those permissions that whoever chooses `may` give away. */
export const permissionFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  texts: Told,
  cell: Cell<Permissions, Whole>,
  {
    changed = [],
    everything,
    label,
    may,
    templates = [],
  }: {
    readonly label: string;
    readonly may: (permission: Permission) => boolean;
    /** What it is called to grant everything, if whoever chooses can do that. */
    readonly everything: string | null;
    /** Where something is not saved yet. */
    readonly changed?: ReadonlyArray<PermissionArea>;
    /** What is often granted together. Whoever chooses gives away of it what they can. */
    readonly templates?: ReadonlyArray<{ readonly label: string; readonly grants: Permissions }>;
  },
) => {
  const { onlyLook, ownChoice, template } = texts.permissions;
  const offered = Array.filter(Permission.literals, (each) => each !== "all" && may(each));
  const ready: ReadonlyArray<{ readonly label: string; readonly grants: Permissions }> = [
    ...(everything === null ? [] : [{ label: everything, grants: ["all" as const] }]),
    { label: onlyLook, grants: looksIn(offered) },
    ...Array.map(templates, ({ grants: all, label: name }) => ({
      label: name,
      grants: Array.intersection(offered, all),
    })),
  ];
  const chosen = Array.findFirstIndex(ready, (one) => areSame(cell.value, one.grants));
  return fields.group(
    cell.path,
    { label },
    fields.select<string>(
      {
        path: `${cell.path}.template`,
        value: Option.match(chosen, { onNone: () => "own", onSome: (index) => `${index}` }),
        set: (key) =>
          cell.set(
            Option.match(
              Array.findFirst(ready, (_, index) => `${index}` === key),
              { onNone: () => [], onSome: (one) => one.grants },
            ),
          ),
      },
      {
        label: template,
        isDemanded: true,
        options: [
          { value: "own", label: ownChoice },
          ...Array.map(ready, ({ label: name }, index) => ({ value: `${index}`, label: name })),
        ],
      },
    ),
    // Whoever may do everything needs nothing else.
    !Array.contains(cell.value, "all") && RightsTable(h, words, fields, texts, cell, { changed, offered }),
  );
};

/** The permissions that something has, in a cell of a table. `everything` says what it means to have all. */
export const PermissionList = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: Told,
  permissions: Permissions,
  everything: string = texts.permissions.everything,
) => {
  const { areas, granted, nothing, verbs } = texts.permissions;
  if (Array.contains(permissions, "all")) return h.div(everything);
  if (Array.isReadonlyArrayEmpty(permissions)) return h.div(nothing);
  const { format } = words;
  // Where one sees everything and does nothing, the name of the area is enough.
  const [seen, others] = Array.partition(byArea(permissions), (each) =>
    areSame(each.permissions, within(each.area, looking)) ? Result.succeed(areas[each.area]) : Result.fail(each),
  );
  return h.ul.children(
    Array.isReadonlyArrayNonEmpty(seen) && h.li.key("look").children(granted(verbs.look, format.list(seen))),
    ...Array.map(others, ({ area, permissions: some }) =>
      h.li.key(area).children(granted(areas[area], format.list(Array.map(some, (each) => nameOf(texts, each))))),
    ),
  );
};
