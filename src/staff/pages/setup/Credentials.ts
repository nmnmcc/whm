/** What lets wsctl in at another system, such as a password or a key: since when, from whom, and until when. */
import type { Html } from "effect/ui/html";

import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Day, Status } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { type AccountSecret, isEnding } from "#domain/Connections";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** They are never shown again. Whoever may do so enters others. */
export const Credentials = <M>(
  h: Html.H<M>,
  words: Wording,
  { connections: own, setup }: StaffTexts,
  {
    labelOf,
    replacing,
    secrets,
  }: {
    readonly secrets: ReadonlyArray<AccountSecret>;
    readonly labelOf: (name: string) => string;
    /** Where the form for another one is. One that nobody types has none. */
    readonly replacing: (name: string) => string | null;
  },
) => {
  const { format, openedAt } = words;
  const today = format.dayOf(openedAt);
  return Part(
    h,
    { title: own.secrets },
    Table(h, words, {
      rows: secrets,
      key: ({ name }) => name,
      empty: { add: null },
      columns: [
        { name: setup.name, cell: ({ name }) => labelOf(name) },
        {
          name: own.changedAt,
          cell: ({ changedAt }) => (changedAt === null ? "–" : Day(h, words, format.dayOf(changedAt))),
        },
        { name: own.changedBy, cell: ({ changedBy }) => changedBy ?? "–" },
        {
          name: own.endsOn,
          cell: ({ endsOn }) =>
            endsOn === null
              ? "–"
              : isEnding(endsOn, today)
                ? Status(h, "warn", format.day(endsOn))
                : Day(h, words, endsOn),
        },
        {
          name: null,
          isShort: true,
          cell: ({ name }) => {
            const href = replacing(name);
            return href === null ? null : Opening(h, { key: name, props: { label: own.replace, href, look: "text" } });
          },
        },
      ],
    }),
  );
};
