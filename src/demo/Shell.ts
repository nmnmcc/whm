/**
 * The page around the demo. It shows one company from three places at once:
 * what a customer sees, what its staff see, and the mails to everyone.
 */
import { Array, DateTime, Effect, Option, Queue, Schema, Stream, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";
import { CountryCode } from "#domain/Text";
import * as Format from "#localization/Format";

import { password } from "./Browser.ts";
import type { Letter } from "./Stage.ts";
import { homeIn, texts } from "./Texts.ts";
import { Letters, PassDay, Save, Welcome } from "./Theatre.ts";

/** So many days pass at once at most. */
const month = 30;

const Side = Schema.Literals(["shop", "office"]);
type Side = typeof Side.Type;
const Place = Schema.Union([Side, Schema.Literal("mails")]);

/** Where the window of a side was sent last. People go on from there on their own. */
const Visit = Schema.Struct({ address: Schema.String, turn: Schema.Int });

const Message = UiSchema.TaggedEnum({
  Chose: { place: Place },
  LetPass: { days: Schema.Int },
  Passed: { day: CalendarDate },
  Stopped: {},
  ChoseLetter: { id: Schema.String },
  Followed: { address: Schema.String, reader: Schema.String },
  Arrived: { address: Schema.String },
  Wanted: { letter: Schema.String, name: Schema.String },
});

/** Sends a window on when it has another visit to make, and shows its page anew after days have passed. */
const Window = Mount.make(
  "Window",
  { args: { ...Visit.fields, day: CalendarDate } },
  (node: HTMLIFrameElement, first, changes) =>
    changes.pipe(
      Stream.mapAccum(
        () => first,
        (before, now) => [now, [{ before, now }]],
      ),
      Stream.runForEach(({ before, now }) =>
        Effect.sync(() => {
          const there = node.contentWindow?.location;
          if (now.turn !== before.turn) there?.assign(now.address);
          else if (now.day !== before.day) there?.reload();
        }),
      ),
      Effect.as(Component.noop),
    ),
);

/** Follows the links of a mail that lead to wsctl. All others open in a window of their own. */
const Links = Mount.makeStream("Links", { args: { url: Schema.String } }, (node: HTMLIFrameElement, { url }) =>
  Stream.callback<string>((queue) =>
    Effect.sync(() => {
      node.addEventListener("load", () => {
        const links = Array.fromIterable(node.contentDocument?.links ?? []);
        Array.forEach(
          Array.filter(links, ({ href }) => String.startsWith(url)(href)),
          (link) => {
            link.addEventListener("click", (event) => {
              event.preventDefault();
              Queue.offerUnsafe(queue, link.href);
            });
          },
        );
      });
    }),
  ),
);

const inNewWindows = String.replace("<head>", '<head><base target="_blank">');

/** Lets one day pass. The next one is ordered when it is over, so that everyone can watch. */
const nextDay = () =>
  PassDay.make({}).pipe(
    Command.match({ onSuccess: (day) => Message.Passed({ day }), onFailure: () => Message.Stopped() }),
  );

const Props = Schema.Struct({
  /** Where the pages of wsctl are. */
  url: Schema.String,
  language: Language,
  region: Schema.NullOr(CountryCode),
  today: CalendarDate,
});

const ShellNoDeps = Html.component({
  name: "Shell",
  props: Props,
  model: Schema.Struct({
    place: Place,
    shop: Visit,
    office: Visit,
    today: CalendarDate,
    /** How many days are still to pass. */
    left: Schema.Int,
    /** The day that the windows show. */
    shown: CalendarDate,
    letter: Schema.NullOr(Schema.String),
  }),
  message: Message,
  queries: { letters: { query: Letters, args: () => ({}) } },
}).make({
  init: ({ props: { today, url } }) => ({
    place: "shop",
    shop: { address: url, turn: 0 },
    office: { address: `${url}admin`, turn: 0 },
    today,
    left: 0,
    shown: today,
    letter: null,
  }),
  update: {
    Chose: ($, { place }) => $.evolve({ place }),
    // Whoever presses twice does not wait twice.
    LetPass: ($, { days }) => ($.model.left > 0 ? $.model : $.evolve({ left: days }).run(nextDay())),
    Passed: ($, { day }) => {
      const left = $.model.left - 1;
      return left > 0 ? $.evolve({ today: day, left }).run(nextDay()) : $.evolve({ today: day, left, shown: day });
    },
    Stopped: ($) => $.evolve({ left: 0, shown: $.model.today }),
    ChoseLetter: ($, { id }) => $.evolve({ letter: id }),
    // Only the one who got a mail can see what it is about.
    Followed: ($, { address, reader }) =>
      $.run(
        Welcome.make({ email: reader }).pipe(
          Command.match({ onSuccess: () => Message.Arrived({ address }), onFailure: () => Message.Stopped() }),
        ),
      ),
    Arrived: ($, { address }) => {
      const place: Side = String.startsWith(`${$.props.url}admin`)(address) ? "office" : "shop";
      return $.evolve({ place, [place]: { address, turn: $.model[place].turn + 1 } });
    },
    Wanted: ($, wanted) => $.run(Save.make(wanted)),
  },
  view: (h, model) => {
    const { language, region, url } = h.props;
    const words = texts[language];
    const { day } = Format.make({ language, region, timeZone: DateTime.zoneMakeOffset(0) });
    const letters = Option.getOrElse(AsyncResult.value(h.queries.letters), (): ReadonlyArray<Letter> => []);
    const open = Option.orElse(
      Array.findFirst(letters, ({ id }) => id === model.letter),
      () => Array.head(letters),
    );
    const isBusy = model.left > 0;

    const choice = (place: typeof Place.Type) =>
      h.button
        .key(place)
        .attrs({ type: "button", "aria-pressed": model.place === place ? "true" : "false" })
        .on("click", Message.Chose({ place }))
        .children(
          words[place],
          place === "mails" && letters.length > 0 && h.span.class("count").children(`${letters.length}`),
        );
    const passing = (days: number, label: string) =>
      h.button
        .class("button button-small")
        .attrs({ type: "button", "aria-disabled": isBusy ? "true" : undefined })
        .on("click", Message.LetPass({ days }))
        .children(label);
    const window = (side: Side) =>
      h.iframe
        .key(side)
        .attrs({
          src: side === "shop" ? url : `${url}admin`,
          title: words[side],
          loading: "lazy",
          hidden: model.place === side ? undefined : "",
        })
        .onMount(Window({ ...model[side], day: model.shown }));

    return h.div.class("demo").children(
      h.header
        .attr("aria-label", words.title)
        .children(
          h.h1("wsctl"),
          h.nav.attr("aria-label", words.title).children(choice("shop"), choice("office"), choice("mails")),
          h.div
            .class("time")
            .children(
              h.p.attr("role", "status").children(words.today(day(model.today))),
              passing(1, words.nextDay),
              passing(month, words.nextMonth),
              h.button
                .class("button button-small")
                .attrs({ type: "button", popovertarget: "about" })
                .children(words.website),
            ),
        ),
      h.div
        .id("about")
        .class("card stack")
        .attr("popover", "")
        .children(
          h.p(words.about),
          h.p(words.people(password)),
          h.div.class("row").children(
            h.a
              .class("button")
              .attr("href", `../${homeIn(language)}`)
              .children(words.website),
            h.a.class("button").attr("href", "https://github.com/nmnmcc/wsctl").children("GitHub"),
            h.a.class("button").attr("href", "").children(words.startOver),
          ),
        ),
      h.main.attr("aria-label", words[model.place]).children(
        window("shop"),
        window("office"),
        h.section
          .class("mails")
          .key("mails")
          .attrs({ "aria-label": words.mails, hidden: model.place === "mails" ? undefined : "" })
          .children(
            Option.match(open, {
              onNone: () => h.p.class("faint").children(words.noMails),
              onSome: ({ enclosures, html, id, recipient, sender, subject }) => [
                h.ul.children(
                  Array.map(letters, (letter) =>
                    h.li.key(letter.id).children(
                      h.button
                        .attrs({ type: "button", "aria-pressed": letter.id === id ? "true" : "false" })
                        .on("click", Message.ChoseLetter({ id: letter.id }))
                        .children(h.span(letter.subject), h.span.class("faint small").children(letter.recipient)),
                    ),
                  ),
                ),
                h.article.children(
                  h.h2(subject),
                  h.p.class("faint small").children(`${sender} → ${recipient}`),
                  enclosures.length > 0 &&
                    h.div.class("row").children(
                      Array.map(enclosures, (name) =>
                        h.button
                          .key(name)
                          .class("button button-small")
                          .attr("type", "button")
                          .on("click", Message.Wanted({ letter: id, name }))
                          .children(name),
                      ),
                    ),
                  // Each mail has a window of its own, as what it shows belongs to its reader.
                  h.iframe
                    .key(id)
                    .attrs({
                      srcdoc: inNewWindows(html),
                      title: subject,
                      // A mail runs no scripts here either.
                      sandbox: "allow-same-origin allow-popups allow-popups-to-escape-sandbox",
                    })
                    .onMount(
                      Links({ url }).pipe(Mount.map((address) => Message.Followed({ address, reader: recipient }))),
                    ),
                ),
              ],
            }),
          ),
      ),
    );
  },
});

export const Shell = ShellNoDeps.pipe(Component.provide([Letters.layer, PassDay.layer, Save.layer, Welcome.layer]));
