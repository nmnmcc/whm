/** How the permissions of roles and keys are chosen and shown: for each area together what may be done there. */
import { ChipSet, ChipSetItem } from "@nmnmcc/material/Chip";
import { SegmentedButton } from "@nmnmcc/material/SegmentedButton";
import { Array, Option, pipe, Result, String, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { Unfold } from "#components/Unfold";
import type { Wording } from "#components/Words";
import { looking, Permission } from "#domain/Permission";
import { ReportName } from "#domain/Reports";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Told = Pick<StaffTexts, "permissions" | "report">;
type Permissions = ReadonlyArray<Permission>;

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

/** Those of them that lie in an area, which is what stands before the dot. */
const within = (area: string, permissions: Permissions): Permissions =>
  Array.filter(permissions, (each) => each === area || String.startsWith(`${area}.`)(each));

/** The areas in which some of these permissions lie, each with those. */
const byArea = ({ permissions: { areas } }: Told, permissions: Permissions) =>
  pipe(
    Struct.keys(areas),
    Array.map((area) => ({ area, permissions: within(area, permissions) })),
    Array.filter((each) => Array.isReadonlyArrayNonEmpty(each.permissions)),
  );

/** Those of them with which one looks and does no more. */
const looksIn = (permissions: Permissions): Permissions => Array.intersection(permissions, looking);

const isChange = (permission: Permission): boolean => String.endsWith(".change")(permission);

const areSame = (some: Permissions, others: Permissions): boolean =>
  some.length === others.length && Array.isReadonlyArrayEmpty(Array.difference(some, others));

/** How far something goes in an area. What few need goes beyond that, and is chosen one by one. */
type Level = "none" | "look" | "change";

const levelOf = (chosen: Permissions): Level =>
  Array.some(chosen, isChange) ? "change" : Array.isReadonlyArrayEmpty(chosen) ? "none" : "look";

/** What is chosen in an area once it goes so far there. What was chosen before stays if it can. */
const atLevel = (level: Level, chosen: Permissions, offered: Permissions): Permissions => {
  const looks = Array.isReadonlyArrayEmpty(looksIn(chosen)) ? looksIn(offered) : looksIn(chosen);
  return { none: [], look: looks, change: [...looks, ...chosen, ...Array.filter(offered, isChange)] }[level];
};

/** One line for an area: how far it goes there, and behind its name what goes beyond that. */
const AreaLine = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  texts: Told,
  cell: Cell<Permissions, Whole>,
  { area, permissions: offered }: ReturnType<typeof byArea>[number],
) => {
  const { areas, verbs } = texts.permissions;
  const label = areas[area];
  const chosen = within(area, cell.value);
  const level = levelOf(chosen);
  const levels: ReadonlyArray<Level> = Array.some(offered, isChange) ? ["none", "look", "change"] : ["none", "look"];
  const choose = (next: Permissions) => {
    const all = [...Array.difference(cell.value, chosen), ...next];
    return cell.set(Array.filter(Permission.literals, (each) => Array.contains(all, each)));
  };

  const beyond = Array.filter(offered, (each) => each !== area && !isChange(each));
  // Whoever sees all there is to see in an area need not be told each part of it.
  const seesAll = Array.isReadonlyArrayEmpty(Array.difference(looksIn(offered), chosen));
  const told = Array.filter(Array.intersection(beyond, chosen), (each) => !(seesAll && Array.contains(looking, each)));
  const name = h.span
    .class("permission-name")
    .children(
      h.span(label),
      Array.isReadonlyArrayNonEmpty(told) &&
        h.span.class("permission-more").children(words.format.list(Array.map(told, (each) => nameOf(texts, each)))),
    );

  return h.div
    .key(area)
    .class("permission")
    .children(
      Array.isReadonlyArrayEmpty(beyond)
        ? name
        : Unfold(
            h,
            name,
            h.div
              .class("permission-beyond")
              .attrs({ role: "group", "aria-label": label })
              .children(
                ...Array.map(beyond, (each) =>
                  fields.checkbox(
                    {
                      path: `${cell.path}.${each}`,
                      value: Array.contains(chosen, each),
                      set: (isChosen) =>
                        choose(isChosen ? [...chosen, each] : Array.filter(chosen, (other) => other !== each)),
                    },
                    { label: nameOf(texts, each) },
                  ),
                ),
              ),
          ),
      fields.drawn({ ...cell, path: `${cell.path}.${area}.level` }, (inside, tell) =>
        SegmentedButton(inside, {
          ariaLabel: label,
          required: true,
          density: -2,
          segments: Array.map(levels, (each) => ({ value: each, label: verbs[each] })),
          value: [level],
          onChange: ([picked]) =>
            Option.match(
              Array.findFirst(levels, (each) => each === picked),
              {
                onNone: () => tell(cell.set(cell.value)),
                onSome: (next) => tell(choose(atLevel(next, chosen, offered))),
              },
            ),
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
    everything,
    label,
    may,
  }: {
    readonly label: string;
    readonly may: (permission: Permission) => boolean;
    /** What it is called to grant everything, if whoever chooses can do that. */
    readonly everything: { readonly label: string; readonly hint?: string } | null;
  },
) => {
  const { onlyLook, presets } = texts.permissions;
  const offered = Array.filter(Permission.literals, may);
  const ready: ReadonlyArray<{ readonly value: string; readonly label: string; readonly grants: Permissions }> = [
    ...(everything === null ? [] : [{ value: "everything", label: everything.label, grants: ["all" as const] }]),
    { value: "look", label: onlyLook, grants: looksIn(offered) },
  ];
  // Whoever may do everything needs nothing else.
  const hasAll = Array.contains(cell.value, "all");
  return fields.composed(
    cell,
    { label, hint: hasAll ? everything?.hint : undefined },
    fields.drawn({ ...cell, path: `${cell.path}.presets` }, (inside, tell) =>
      ChipSet(inside, {
        props: {
          label: presets,
          selection: "single",
          chips: Array.map(ready, ({ grants, label: name, value }) =>
            ChipSetItem.Filter({ value, label: name, selected: areSame(cell.value, grants) }),
          ),
        },
        onEmit: (event) =>
          event._tag === "Toggled"
            ? pipe(
                ready,
                Array.findFirst(({ value }) => event.selected && value === event.value),
                Option.match({ onNone: () => tell(cell.set([])), onSome: ({ grants }) => tell(cell.set(grants)) }),
              )
            : undefined,
      }),
    ),
    !hasAll &&
      h.div
        .class("permissions")
        .children(...Array.map(byArea(texts, offered), (each) => AreaLine(h, words, fields, texts, cell, each))),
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
  const [seen, others] = Array.partition(byArea(texts, permissions), (each) =>
    areSame(each.permissions, within(each.area, looking)) ? Result.succeed(areas[each.area]) : Result.fail(each),
  );
  return h.ul.children(
    Array.isReadonlyArrayNonEmpty(seen) && h.li.key("look").children(granted(verbs.look, format.list(seen))),
    ...Array.map(others, ({ area, permissions: some }) =>
      h.li.key(area).children(granted(areas[area], format.list(Array.map(some, (each) => nameOf(texts, each))))),
    ),
  );
};
