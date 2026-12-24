/** What became of the records of a domain, change by change. Each change can be taken back with all that came after it. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { HistoryEntry } from "#domain/History";
import { DomainId } from "#domain/Ids";
import { before, differenceOf, outlineOf, ZoneChange, ZoneRecord } from "#domain/Zone";
import { listed } from "#localization/Listed";

import { Texts } from "../../Texts.ts";
import { ChangeRecords } from "./RecordForm.ts";

const RestoreButton = Action.make("RestoreRecords", Schema.Struct({ id: DomainId, change: ZoneChange }), {
  command: ChangeRecords,
  args: ({ change, id }) => ({ params: { id }, payload: change }),
});

interface Version extends Pick<HistoryEntry, "by" | "createdAt" | "id"> {
  readonly change: ZoneChange;
}

const versionsOf = (entries: ReadonlyArray<HistoryEntry>): ReadonlyArray<Version> =>
  Array.flatMap(entries, ({ activity, by, createdAt, id }) =>
    activity._tag === "ZoneChanged"
      ? [{ id, by, createdAt, change: { added: activity.added, removed: activity.removed } }]
      : [],
  );

export const Versions = Html.component({
  name: "ZoneVersions",
  props: Schema.Struct({
    id: DomainId,
    records: Schema.Array(ZoneRecord),
    /** The changes, the latest first. */
    entries: Schema.Array(HistoryEntry),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { dns: own } = texts.domains;
      const { entries, id, records } = h.props;
      const versions = versionsOf(entries);
      const rows: ReadonlyArray<Version & { readonly back: ZoneChange }> = Array.map(versions, (version, index) => {
        const since = Array.map(Array.take(versions, index), ({ change }) => change);
        return { ...version, back: differenceOf(records, before(records, since)) };
      });
      return Part(
        h,
        { title: own.versions.title },
        Table(h, words, {
          rows,
          key: ({ id: version }) => version,
          empty: { add: null },
          columns: [
            { name: own.versions.time, cell: ({ createdAt }) => Moment(h, words, createdAt) },
            {
              name: own.versions.change,
              cell: ({ change }) => {
                const { named, way } = outlineOf(change);
                return own.versions.ways[way](listed(format, named));
              },
            },
            { name: own.versions.by, cell: ({ by }) => by.name ?? messages.vocabulary.actorKind[by.kind] },
            {
              name: null,
              cell: ({ back: change, createdAt, id: version }) =>
                Array.isReadonlyArrayEmpty(change.added) && Array.isReadonlyArrayEmpty(change.removed)
                  ? h.span.class("faint small").children(own.versions.current)
                  : RestoreButton(h, {
                      key: version,
                      props: {
                        subject: { id, change },
                        label: own.versions.restore,
                        look: "text",
                        doubt: {
                          question: own.versions.question(format.instant(createdAt)),
                          consequence: own.versions.consequence(
                            format.number(change.added.length),
                            format.number(change.removed.length),
                          ),
                        },
                        success: messages.registry.records.saved,
                      },
                    }),
            },
          ],
        }),
      );
    },
  })
  .pipe(Component.provide(ChangeRecords.layer));
