/** The keys of programs that use the API, as administrators see their own, and those who manage the staff see all. */
import { Array, DateTime, Duration, Number, Option, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Columns } from "#components/Chart";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Choices } from "#components/Views";
import type { Wording } from "#components/Words";
import { NotFound } from "#domain/Errors";
import type { ApiKeyId } from "#domain/Ids";
import { writtenAs } from "#domain/Network";
import { type ApiKeyView, KeyFilter, keyStateAt } from "#domain/Staff";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { PermissionList } from "./Permissions.ts";
import { StaffRoute } from "./routes.ts";

/** One of the keys, or that there is none like it. */
export const keyIn = <E>(
  keys: AsyncResult.AsyncResult<ReadonlyArray<ApiKeyView>, E>,
  id: ApiKeyId,
): AsyncResult.AsyncResult<ApiKeyView, E | NotFound> =>
  AsyncResult.flatMap(keys, (all) =>
    Option.match(
      Array.findFirst(all, (one) => one.id === id),
      { onNone: () => AsyncResult.fail(new NotFound()), onSome: (key) => AsyncResult.success(key) },
    ),
  );

/** What programs did with a key. */
export const usesOf = ({ admin, description }: ApiKeyView): string =>
  StaffRoute.Log.href({ search: { kind: "Activity", adminId: admin.id, program: description } });

/** How it stands with a key. What was replaced is to end, so nobody has to be warned of that. */
export const KeyState = <M>(
  h: Html.H<M>,
  words: Wording,
  { profile: { keys: own } }: StaffTexts,
  { expiresAt, isReplaced }: Pick<ApiKeyView, "expiresAt" | "isReplaced">,
) => {
  const state = keyStateAt(words.openedAt, expiresAt);
  if (state === "expired") return Status(h, "bad", own.ended);
  if (isReplaced) return Status(h, "quiet", own.replaced);
  return state === "expiring" ? Status(h, "warn", own.ending) : Status(h, "good", own.valid);
};

/** The end of a key by which whoever has it finds it. */
export const endingOf = ({ ending }: Pick<ApiKeyView, "ending">): string => `…${ending}`;

const networksOf = (words: Wording, { profile: { keys: own } }: StaffTexts, { networks }: ApiKeyView): string =>
  Array.isReadonlyArrayEmpty(networks) ? own.anywhere : words.format.list(Array.map(networks, writtenAs));

const callsOf = ({ days }: ApiKeyView): number => Number.sumAll(Array.map(days, Struct.get("calls")));

const month = Duration.days(30);

const matches = (now: DateTime.Utc, filter: KeyFilter, { createdAt, expiresAt, lastUse }: ApiKeyView): boolean =>
  filter === "unused"
    ? DateTime.isLessThan(lastUse?.at ?? createdAt, DateTime.subtractDuration(now, month))
    : expiresAt !== null && DateTime.between(expiresAt, { minimum: now, maximum: DateTime.addDuration(now, month) });

/** The keys, with the ways to those that need a look. */
export const KeyList = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  keys: ReadonlyArray<ApiKeyView>,
  {
    filter,
    hasOwners,
    hrefOf,
    label,
    listed,
  }: {
    /** What all of them are called. */
    readonly label: string;
    /** Whether they belong to different people. */
    readonly hasOwners: boolean;
    readonly filter: KeyFilter | undefined;
    /** The page of one. */
    readonly hrefOf: (id: ApiKeyId) => string;
    /** The page with those of them. */
    readonly listed: (filter: KeyFilter | undefined) => string;
  },
) => {
  const { profile, setup } = texts;
  const { keys: own } = profile;
  const { format } = words;
  const those = (one: KeyFilter | undefined) =>
    one === undefined ? keys : Array.filter(keys, (key) => matches(words.openedAt, one, key));
  const names = { ending: own.endingSoon, unused: own.unused };
  return h.div.class("stack").children(
    keys.length > 1 &&
      Choices(
        h,
        label,
        Array.map([undefined, ...KeyFilter.literals], (one) => ({
          label: one === undefined ? own.all : names[one],
          count: format.number(those(one).length),
          href: listed(one),
          isCurrent: one === filter,
        })),
      ),
    Table(h, words, {
      rows: those(filter),
      key: ({ id }) => id,
      empty: { add: null },
      columns: [
        {
          name: own.description,
          cell: (key) =>
            h.div(
              h.a.attr("href", hrefOf(key.id)).children(key.description),
              h.div.class("faint small").children(h.code(endingOf(key))),
            ),
        },
        ...(hasOwners ? [{ name: setup.keys.admin, cell: ({ admin }: ApiKeyView) => admin.name }] : []),
        {
          name: own.permissions,
          cell: ({ permissions }: ApiKeyView) => PermissionList(h, words, texts, permissions, own.asOwner),
        },
        // Beside the places of the setup there is no room for these as well. The page of the key has them.
        ...(hasOwners ? [] : [{ name: own.networks, cell: (key: ApiKeyView) => networksOf(words, texts, key) }]),
        {
          name: own.lastUsedAt,
          cell: ({ lastUse }: ApiKeyView) => (lastUse === null ? own.never : Moment(h, words, lastUse.at)),
        },
        { name: own.callsFor, isNumber: true, cell: (key: ApiKeyView) => format.number(callsOf(key)) },
        {
          name: own.expiresAt,
          isShort: true,
          cell: ({ expiresAt, isReplaced }: ApiKeyView) =>
            h.div(
              expiresAt === null ? own.endless : Day(h, words, format.dayOf(expiresAt)),
              (isReplaced || keyStateAt(words.openedAt, expiresAt) !== "valid") &&
                h.div(KeyState(h, words, texts, { expiresAt, isReplaced })),
            ),
        },
      ],
    }),
  );
};

/** A key: what it may do and from where, and what programs did with it. */
export const KeyRecord = <M, Title extends View.Children<M>[number], const Actions extends View.Children<M>>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  key: ApiKeyView,
  { actions, hasOwner, title }: { readonly title: Title; readonly hasOwner: boolean; readonly actions: Actions },
) => {
  const { profile, setup } = texts;
  const { keys: own } = profile;
  const { format } = words;
  const { createdAt, days, expiresAt, lastUse, permissions } = key;
  const today = Array.lastNonEmpty(days);
  const sums = Array.reduce(days, { calls: 0, took: 0 }, (sum, { calls, took }) => ({
    calls: sum.calls + calls,
    took: sum.took + took,
  }));
  return Detail(
    h,
    {
      title,
      state: KeyState(h, words, texts, key),
      about: h.code(endingOf(key)),
      actions,
      figures: Figures(h, [
        [setup.keys.admin, hasOwner ? key.admin.name : null],
        [own.networks, networksOf(words, texts, key)],
        [own.createdAt, Day(h, words, format.dayOf(createdAt))],
        [own.expiresAt, expiresAt === null ? own.endless : Moment(h, words, expiresAt)],
      ]),
      aside: [
        Part(
          h,
          { title: own.lastCall },
          lastUse === null
            ? h.p.class("faint").children(own.never)
            : Facts(h, [
                [own.time, Moment(h, words, lastUse.at)],
                [own.from, h.code(lastUse.from)],
                [own.result, UseStatus(h, lastUse.status)],
              ]),
        ),
      ],
    },
    Part(
      h,
      { title: own.callsFor },
      Figures(h, [
        [own.today, format.number(today.calls)],
        [own.refused, format.number(Number.sumAll(Array.map(days, Struct.get("refused"))))],
        [own.took, sums.calls === 0 ? "–" : format.duration(Duration.millis(Math.round(sums.took / sums.calls)))],
      ]),
      Columns(
        h,
        own.calls,
        Array.map(days, ({ calls, day }) => ({
          label: format.day(day),
          value: calls,
          written: format.number(calls),
          isHot: day === today.day,
        })),
      ),
    ),
    Part(h, { title: own.permissions }, PermissionList(h, words, texts, permissions, own.asOwner)),
  );
};

/** With which status of HTTP a call was answered. */
export const UseStatus = <M>(h: Html.H<M>, status: number) => Status(h, status < 400 ? "good" : "bad", `${status}`);
