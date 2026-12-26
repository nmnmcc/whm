/** A document of the operator as it would be printed, beside the rules for how documents look. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BareSelect } from "#components/Control";
import { Loaded } from "#components/Loaded";
import { Choices } from "#components/Views";
import { Words } from "#components/Words";
import type { PagePicture } from "#domain/Documents";
import { addressOf } from "#domain/Look";
import { DocumentTrial, ShownDocument } from "#domain/Preview";
import { addressIn } from "#domain/Site";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class TryDocument extends UiHttpApi.QueryService<TryDocument>()("staff/TryDocument", {
  ...queries,
  group: "look",
  endpoint: "tryDocument",
}) {}

const { rules: Rules } = DocumentTrial.fields;

const newestOf: { readonly [Kind in ShownDocument["_tag"]]: Extract<ShownDocument, { readonly _tag: Kind }> } = {
  Invoice: { _tag: "Invoice", id: null },
  Quote: { _tag: "Quote", id: null },
  CreditNote: { _tag: "CreditNote", id: null },
};
const kinds = [newestOf.Invoice, newestOf.Quote, newestOf.CreditNote];

/** The page letter by letter. */
const Paper = <M>(h: Html.H<M>, { height, logo, marks, width }: PagePicture, title: string, logoAt: string | null) =>
  h.svg
    .class("paper")
    .attrs({ viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": title })
    .children(
      logo !== null &&
        logoAt !== null &&
        h.image.attrs({
          href: logoAt,
          x: `${logo.x}`,
          y: `${logo.y}`,
          width: `${logo.width}`,
          height: `${logo.height}`,
          preserveAspectRatio: "xMinYMin",
        }),
      ...Array.map(marks, ({ color, outlines, stroke }) =>
        h.path.key(`${color} ${stroke}`).attrs({
          d: outlines,
          fill: color,
          ...(stroke === null ? {} : { stroke: color, "stroke-width": `${stroke}`, "stroke-linejoin": "round" }),
        }),
      ),
    );

export const DocumentPreview = Html.component({
  name: "DocumentPreview",
  props: Schema.Struct({
    /** What the form says, as long as it can be tried. */
    rules: Schema.NullOr(Rules),
  }),
  model: Schema.Struct({ wanted: ShownDocument, rules: Schema.NullOr(Rules) }),
  message: UiSchema.TaggedEnum({ Chose: { wanted: ShownDocument }, Written: { rules: Rules } }),
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tried: {
      query: TryDocument,
      args: ({ model: { rules, wanted } }) => (rules === null ? undefined : { payload: { document: wanted, rules } }),
      debounce: "400 millis",
    },
  },
})
  .make({
    init: ({ props: { rules } }) => ({ wanted: newestOf.Invoice, rules }),
    // While something cannot be tried, the page stays as it was.
    onPropsChange: ({ rules }) => (rules === null ? undefined : { _tag: "Written" as const, rules }),
    update: {
      Chose: ($, { wanted }) => $.evolve({ wanted: () => wanted }),
      Written: ($, { rules }) => $.evolve({ rules: () => rules }),
    },
    view: (h, { wanted }) => {
      const { texts, visit, words } = h.reads;
      const { preview } = texts.setup;
      const { document: names, vocabulary } = words.messages;
      const kindNames = {
        Invoice: names.invoice,
        Quote: names.quote,
        CreditNote: vocabulary.documentKind.credit_note,
      };
      return h.section
        .class("stack preview")
        .attr("aria-label", preview.title)
        .children(
          Choices(
            h,
            texts.setup.numbers.document,
            Array.map(kinds, (kind) => ({
              label: kindNames[kind._tag],
              isCurrent: kind._tag === wanted._tag,
              onPress: { _tag: "Chose" as const, wanted: kind },
            })),
          ),
          Loaded(h, words, h.queries.tried, ({ document, fileName, logo, newest, picture, title }) =>
            h.div.class("stack").children(
              Array.isReadonlyArrayNonEmpty(newest) &&
                BareSelect(h, {
                  id: "tried-document",
                  name: "tried-document",
                  label: texts.setup.numbers.number,
                  isRequired: false,
                  value: document.id,
                  options: Array.flatMap(newest, ({ document: { id }, label }) =>
                    id === null ? [] : [{ value: id, label }],
                  ),
                  onPick: (id) =>
                    Option.getOrUndefined(
                      Option.map(
                        Array.findFirst(newest, (one) => one.document.id === id),
                        (one) => ({ _tag: "Chose" as const, wanted: one.document }),
                      ),
                    ),
                }),
              h.div
                .class("paper-ground")
                .children(
                  Paper(h, picture, title, logo === null ? null : addressIn(visit.site, addressOf({ id: logo }))),
                ),
              h.p.class("faint small").children(fileName),
            ),
          ),
        );
    },
  })
  .pipe(Component.provide([TryDocument.layer]));
