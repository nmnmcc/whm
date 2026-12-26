/** What has to change where somebody has their domain, before it leads to what they order. */
import { Array, Option, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Breaking } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";
import type { DomainDirection } from "#domain/Store";
import { HostName } from "#domain/Text";

import { Texts } from "../../Texts.ts";
import { FindDirections } from "./Queries.ts";

/** The records one by one, each that is there now beside one that takes its place. */
const rowsOf = ({ now, target, type }: DomainDirection) =>
  Array.makeBy(Math.max(target.length, now?.length ?? 0), (index) => ({
    key: `${type} ${index}`,
    type,
    now: now?.[index] ?? null,
    target: target[index] ?? null,
  }));

export const Directions = Html.component({
  name: "Directions",
  props: Schema.Struct({ productId: ProductId, name: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    directions: {
      query: FindDirections,
      args: ({ props: { name, productId: id } }) =>
        Option.getOrUndefined(
          Option.map(Schema.decodeOption(HostName)(name), (known) => ({ params: { id }, query: { name: known } })),
        ),
      // Each question goes to the name servers of others.
      debounce: "1 second",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { records } = texts.store.domain;
      const { directions } = h.queries;
      const Address = (text: string | null) => (text === null ? "–" : h.code(Breaking(h, text)));
      return h.div.attr("aria-live", "polite").children(
        Option.isSome(Schema.decodeOption(HostName)(h.props.name)) &&
          Loaded(h, words, directions, (found) => {
            const rows = Array.flatMap(found, rowsOf);
            return h.div.children(
              Array.isReadonlyArrayNonEmpty(rows) &&
                Rows(h, words, {
                  rows,
                  key: ({ key }) => key,
                  columns: [
                    { name: records.type, cell: ({ type }) => type, isShort: true },
                    { name: records.now, cell: ({ now }) => Address(now) },
                    { name: records.target, cell: ({ target }) => Address(target) },
                    {
                      name: null,
                      cell: ({ key, target }) =>
                        target !== null && Copyable(h, { key, props: { text: target, isAlone: true } }),
                      isShort: true,
                    },
                  ],
                }),
            );
          }),
      );
    },
  })
  .pipe(Component.provide([FindDirections.layer]));
