/** The pages for customers as the draft of the rules would make them, beside the form for the draft. */
import { Array, DateTime, Effect, Equal, Schema, Stream } from "effect";
import { Mount, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Choices } from "#components/Views";
import { Words } from "#components/Words";
import { PagePart, StartPart } from "#domain/Front";
import { Language } from "#domain/Language";
import { Preview, PreviewPage, previewOf } from "#domain/Preview";
import { SettingsDraft } from "#domain/SettingsVersions";
import { addressIn } from "#domain/Site";

import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Marked, MarkedPage, Told } from "./MarkedPage.ts";

/** What is chosen in the form and waits nowhere yet. */
const { brandColor, brandCorners, brandPalette } = Preview.fields;
const Chosen = Schema.Struct({ brandColor, brandCorners, brandPalette });

const Width = Schema.Literals(["wide", "narrow"]);

const isOfStart = Schema.is(StartPart);

const Message = UiSchema.TaggedEnum({
  ChosePage: { page: PreviewPage },
  ChoseWidth: { width: Width },
  Rested: {},
  Told: { told: Told },
});
const Events = UiSchema.TaggedEnum({ Chose: { part: PagePart } });

export const SitePreview = Html.component({
  name: "SitePreview",
  props: Schema.Struct({
    /** Those that show what the form is about. */
    pages: Schema.NonEmptyArray(PreviewPage),
    language: Language,
    chosen: Chosen,
    /** What waits. Whenever that is something else, the pages come anew. */
    changes: SettingsDraft.fields.changes,
    /** The part that is worked on, if the form is about one. Then all of the page is seen, and another can be chosen. */
    marked: Schema.optionalKey(Marked),
  }),
  model: Schema.Struct({
    page: PreviewPage,
    width: Width,
    /** What was chosen when they last came to rest. */
    shown: Chosen,
    height: Schema.NullOr(Schema.Finite),
  }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: ({ props }) => ({
    page: props.pages[0],
    // One that stands alone is beside its form, where there is room for a telephone.
    width: props.pages.length > 1 ? "wide" : "narrow",
    shown: props.chosen,
    height: null,
  }),
  // Only the first page has its parts.
  onPropsChange: ({ marked }, before) =>
    isOfStart(marked?.part) && marked?.part !== before.marked?.part ? Message.ChosePage({ page: "home" }) : undefined,
  update: {
    ChosePage: ($, { page }) => $.evolve({ page: () => page }),
    ChoseWidth: ($, { width }) => $.evolve({ width: () => width }),
    Rested: ($) => $.evolve({ shown: () => $.props.chosen }),
    Told: ($, { told }) =>
      Told.match(told, {
        Measured: ({ height }) => $.evolve({ height: () => height }),
        Pressed: ({ part }) => $.emit(Events.Chose({ part })),
      }),
  },
  subscriptions: ({ model: { shown }, props: { chosen } }) => {
    const { brandColor: color = null, brandCorners: corners = null, brandPalette: palette = null } = chosen;
    return [
      !Equal.equals(shown, chosen) &&
        Subscription.make("resting", [color, corners, palette], () =>
          Stream.fromEffect(Effect.as(Effect.sleep("300 millis"), Message.Rested())),
        ),
    ];
  },
  view: (h, { height, page, shown, width }) => {
    const { texts, visit, words } = h.reads;
    const { changes, language, marked, pages } = h.props;
    const { preview: own } = texts.setup;
    const { modes } = words.messages.common;
    const waiting = Array.map(changes, ({ changedAt, rule }) => `${rule} ${DateTime.formatIso(changedAt)}`);
    return h.section
      .class("stack preview")
      .attr("aria-label", own.title)
      .children(
        h.div.class("row").children(
          pages.length > 1 &&
            Choices(
              h,
              own.page,
              Array.map(pages, (each) => ({
                label: own.pages[each],
                isCurrent: each === page,
                onPress: Message.ChosePage({ page: each }),
              })),
            ),
          Choices(
            h,
            own.width,
            Array.map(Width.literals, (each) => ({
              label: own.widths[each],
              isCurrent: each === width,
              onPress: Message.ChoseWidth({ width: each }),
            })),
          ),
        ),
        ...Array.map(
          marked === undefined && pages.length > 1 ? (["light", "dark"] as const) : (["light"] as const),
          (mode) => {
            const address = addressIn(visit.site, previewOf({ page, language, mode, ...shown }));
            const picture = h.iframe
              // Another one comes in its place, so that the way back does not lead through all that was tried.
              .key(Array.join([address, ...waiting], "\n"))
              .attrs({
                src: address,
                sandbox: "allow-same-origin",
                title: Array.join([own.title, own.pages[page], modes[mode]], " · "),
              });
            return h.div
              .key(mode)
              .class("preview-window", width === "narrow" && "preview-narrow", marked !== undefined && "preview-whole")
              .style(marked === undefined || height === null ? {} : { "--high": `${height}px` })
              .children(
                marked === undefined
                  ? picture
                  : picture.onMount(MarkedPage({ marked }).pipe(Mount.map((told) => Message.Told({ told })))),
              );
          },
        ),
      );
  },
});
