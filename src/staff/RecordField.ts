/** The field in which staff say what something is about: they type a part of a name or a number, and take what fits. */
import { Array, Layer, Option, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Offer } from "#components/Lookup";
import type { Wording } from "#components/Words";
import { Related } from "#domain/Matter";
import { type Found, type Hit, isEnough } from "#domain/Search";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "./Client.ts";
import { kindNames, relatedOf, shown } from "./Hits.ts";

class FindRecords extends UiHttpApi.QueryService<FindRecords>()("staff/FindRecords", {
  ...queries,
  group: "overview",
  endpoint: "search",
}) {}
class GetRecord extends UiHttpApi.QueryService<GetRecord>()("staff/GetRecord", {
  ...queries,
  group: "overview",
  endpoint: "record",
}) {}

/** What a page with this field needs besides its own calls. */
export const recordQueries = Layer.mergeAll(FindRecords.layer, GetRecord.layer);

const Records = Html.component({
  name: "Records",
  props: Schema.Struct({ chosen: Schema.NullOr(Related), search: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    record: {
      query: GetRecord,
      args: ({ props: { chosen } }) => (chosen === null ? undefined : { params: { kind: chosen._tag, id: chosen.id } }),
    },
    found: {
      query: FindRecords,
      args: ({ props: { search } }) => (isEnough(search) ? { query: { q: search, each: 5 } } : undefined),
      debounce: "250 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ record: p.queries.record, found: p.queries.found }),
});

type Encoded = typeof Related.Encoded;

/** The list of what was found knows its entries by a text. */
const keyOf = ({ _tag, id }: Encoded) => `${_tag} ${id}`;
const decode = Schema.decodeUnknownOption(Related);
const read = (key: string): Encoded | null => {
  const [_tag, id] = String.split(" ")(key);
  return Option.getOrNull(decode({ _tag, id }));
};

const offersOf = ({ texts, words }: { readonly texts: StaffTexts; readonly words: Wording }) => {
  const names = kindNames(texts);
  const show = shown(words);
  return (hit: Hit): ReadonlyArray<Offer> => {
    const related = relatedOf(hit);
    if (related === null) return [];
    const { about, name } = show(hit);
    return [
      {
        value: keyOf(related),
        label: name,
        detail: pipe([names[hit._tag], about], Array.filter(String.isNonEmpty), Array.join(" · ")),
      },
    ];
  };
};

/** The field for a part of a form that holds a record, or none. */
export const RecordField = <M, Whole extends object>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  { path, set, value }: Form.Cell<Encoded | null, Whole>,
  options: Fields.Labelled,
) => {
  const { texts, words } = reads;
  const { todos: own } = texts.planning;
  const fields = Fields.of(h, words, form);
  const cell = { path, value: value === null ? "" : keyOf(value), set: (key: string) => set(read(key)) };
  const search = String.trim(fields.looking(cell));
  return Records(h, {
    props: { chosen: Option.getOrNull(decode(value)), search },
    view: ({ found, record }) =>
      fields.lookup(cell, {
        ...options,
        found:
          search === ""
            ? Array.flatMap(Option.toArray(AsyncResult.value(record)), offersOf(reads))
            : Array.flatMap(
                Option.getOrElse(AsyncResult.value(found), (): Found => []),
                ({ entries }) => Array.flatMap(entries, offersOf(reads)),
              ),
        empty: !isEnough(search) ? own.aboutHint : found.waiting ? words.messages.common.loading : own.aboutNone,
      }),
  });
};
