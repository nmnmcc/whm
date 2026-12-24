/** What other name servers answer for the records of a domain, before it is led to them. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Delegation } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { isAnswered, recordKey, shortly, valueOf } from "#domain/Zone";

import { outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class Compare extends UiHttpApi.QueryService<Compare>()("customer/CompareRecords", {
  ...outside,
  group: "domains",
  endpoint: "comparison",
}) {}

const Message = UiSchema.TaggedEnum({ Asked: {} });

export const Comparison = Html.component({
  name: "Comparison",
  props: Schema.Struct({ id: DomainId, nameservers: Delegation }),
  model: Schema.Struct({
    /** Those that were asked about. Nobody asks servers whose names are still being typed. */
    asked: Schema.NullOr(Delegation),
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    comparison: {
      query: Compare,
      args: ({ model: { asked }, props: { id } }) =>
        asked === null ? undefined : { params: { id }, query: { nameservers: asked } },
    },
  },
})
  .make({
    init: () => ({ asked: null }),
    update: { Asked: ($) => ({ asked: $.props.nameservers }) },
    view: (h, { asked }) => {
      const { texts, words } = h.reads;
      const { comparison: own, dns } = texts.domains;
      return Part(
        h,
        { title: own.title, more: Button(h, { label: own.check, look: "text", onPress: Message.Asked() }) },
        asked === null
          ? h.p.class("faint").children(own.notYet)
          : Loaded(h, words, h.queries.comparison, (lines) =>
              Table(h, words, {
                rows: lines,
                key: ({ record }) => recordKey(record),
                empty: { add: null },
                columns: [
                  { name: dns.name, cell: ({ record }) => h.code(shortly(record)) },
                  { name: own.now, cell: ({ record }) => h.code.class("record-value").children(valueOf(record)) },
                  {
                    name: own.planned,
                    cell: ({ found }) =>
                      found === null || Array.isReadonlyArrayEmpty(found)
                        ? "–"
                        : h.div.children(
                            ...Array.map(found, (record) =>
                              h.div
                                .key(recordKey(record))
                                .children(h.code.class("record-value").children(valueOf(record))),
                            ),
                          ),
                  },
                  {
                    name: texts.domains.list.status,
                    cell: (line) =>
                      line.found === null
                        ? Status(h, "quiet", own.silent)
                        : isAnswered(line)
                          ? Status(h, "good", own.same)
                          : Array.isReadonlyArrayEmpty(line.found)
                            ? Status(h, "bad", own.missing)
                            : Status(h, "warn", own.differs),
                  },
                ],
              }),
            ),
      );
    },
  })
  .pipe(Component.provide(Compare.layer));
