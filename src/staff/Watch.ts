/** Whether whoever looks is told of what others do to a record, for the menu on its page. */
import { Array, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";

import * as More from "#components/More";
import type { Watchable } from "#domain/Matter";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "./Client.ts";

/** All that they watch, besides tickets and projects, which say themselves who watches them. */
export class ListWatched extends UiHttpApi.QueryService<ListWatched>()("staff/ListWatched", {
  ...queries,
  group: "overview",
  endpoint: "watched",
}) {}

export class WatchRecord extends UiHttpApi.CommandService<WatchRecord>()("staff/WatchRecord", {
  ...commands,
  group: "overview",
  endpoint: "watch",
}) {}

/** What the entry of the menu does. Whoever sees a record may watch it, also if they may change nothing. */
export const watching = <Subject>(aboutOf: (subject: Subject) => Watchable) => {
  const saying = (watches: boolean) =>
    More.doing({
      command: WatchRecord,
      needs: null,
      args: (subject: Subject) => ({ payload: { about: aboutOf(subject), watches } }),
    });
  return { watch: saying(true), unwatch: saying(false) };
};

export const watchEntry = ({ overview: { notices } }: StaffTexts, isWatched: boolean): More.Entry =>
  isWatched
    ? { name: "unwatch", label: notices.unwatch, icon: "bell" }
    : { name: "watch", label: notices.watch, icon: "bell" };

/** The same for a record that does not say itself who watches it. As long as nobody knows, there is no entry. */
export const watchEntryOf = <E>(
  texts: StaffTexts,
  watched: AsyncResult.AsyncResult<ReadonlyArray<Watchable>, E>,
  id: string,
): More.Entry | false =>
  Option.match(AsyncResult.value(watched), {
    onNone: () => false as const,
    onSome: (all) =>
      watchEntry(
        texts,
        Array.some(all, (one) => one.id === id),
      ),
  });
