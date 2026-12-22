/**
 * The page around the demo. It shows one company from three places at once:
 * what a customer sees, what its staff see, and the mails to everyone. A
 * telephone beside them pays what waits on the screen to be scanned.
 */
import { Button, LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { List, ListItemButton } from "@nmnmcc/material/List";
import { LinearProgress } from "@nmnmcc/material/Progress";
import { show, SnackbarProviderProps, Snackbars } from "@nmnmcc/material/Snackbar";
import { Tabs } from "@nmnmcc/material/Tabs";
import { Array, DateTime, Effect, Option, Queue, Schema, Stream, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";
import { CountryCode } from "#domain/Text";
import * as Format from "#localization/Format";

import { password } from "./Browser.ts";
import { Channel, type Code, Day, type Letter, type Progress } from "./Stage.ts";
import { places, Start } from "./Start.ts";
import { homeIn, texts } from "./Texts.ts";
import { Codes, Letters, Opened, PassDay, Save, Scan, Welcome } from "./Theatre.ts";

/** So many days pass at once at most. */
const month = 30;

type Side = "shop" | "office";
const Place = Schema.Literals(Struct.keys(places));

/** Where the window of a side was sent last. People go on from there on their own. */
const Visit = Schema.Struct({ address: Schema.String, turn: Schema.Int });

const Message = UiSchema.TaggedEnum({
  Chose: { place: Place },
  LetPass: { days: Schema.Int },
  Passed: { day: Day },
  Stopped: {},
  ChoseLetter: { id: Schema.String },
  Followed: { address: Schema.String, reader: Schema.String },
  Arrived: { address: Schema.String },
  Wanted: { letter: Schema.String, name: Schema.String },
  Scanned: { channel: Channel, trade: Schema.String },
});

/**
 * Browsers ask no service worker for a file that a link says is to be kept,
 * and nobody else has it here. So a link no longer says it once it is pressed.
 */
const giveFiles = (page: Document | null) =>
  page?.addEventListener(
    "click",
    ({ target }) => {
      if (page.defaultView !== null && target instanceof page.defaultView.Element) {
        target.closest("a[download]")?.removeAttribute("download");
      }
    },
    { capture: true },
  );

/** Sends a window on when it has another visit to make, and shows its page anew each time that days have passed. */
const Window = Mount.make(
  "Window",
  { args: { ...Visit.fields, passed: Schema.Int } },
  (node: HTMLIFrameElement, first, changes) => {
    node.addEventListener("load", () => giveFiles(node.contentDocument));
    return changes.pipe(
      Stream.mapAccum(
        () => first,
        (before, now) => [now, [{ before, now }]],
      ),
      Stream.runForEach(({ before, now }) =>
        Effect.sync(() => {
          const there = node.contentWindow?.location;
          if (now.turn !== before.turn) there?.assign(now.address);
          else if (now.passed !== before.passed) there?.reload();
        }),
      ),
      Effect.as(Component.noop),
    );
  },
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

/** The addresses in this world are longer than those of a real one, and break where they must. */
const inNewWindows = String.replace(
  "<head>",
  '<head><base target="_blank"><style>a { overflow-wrap: anywhere }</style>',
);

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
});

/** What wsctl has done since time was last let pass. */
const Done = Day.mapFields(Struct.pick(["invoices", "payments", "mails"]));
const nothing: typeof Done.Type = { invoices: 0, payments: 0, mails: 0 };

const formatOf = (language: Language, region: CountryCode | null) =>
  Format.make({ language, region, timeZone: DateTime.zoneMakeOffset(0) });

/** A mail as its reader gets it, with the files that came with it. */
const Mail = (h: Html.H<typeof Message.Type>, url: string, letter: Letter) => {
  const { enclosures, html, id, recipient, sender, subject } = letter;
  return h.article.class("mail").children(
    h.h2(subject),
    h.p.class("mail-ends").children(`${sender} → ${recipient}`),
    enclosures.length > 0 &&
      h.div.class("mail-files").children(
        ...Array.map(enclosures, (name) =>
          Button(h, {
            label: name,
            icon: "download",
            color: "outlined",
            size: "extraSmall",
            onPress: Message.Wanted({ letter: id, name }),
          }).key(name),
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
      .onMount(Links({ url }).pipe(Mount.map((address) => Message.Followed({ address, reader: recipient })))),
  );
};

const Shell = Html.component({
  name: "Shell",
  props: Props,
  model: Schema.Struct({
    /** Nobody has chosen one at first. */
    place: Schema.NullOr(Place),
    shop: Visit,
    office: Visit,
    /** The day, if it is another than that on which the world was opened. */
    today: Schema.NullOr(CalendarDate),
    /** How many days were wanted, and how many of them are still to pass. */
    wanted: Schema.Int,
    left: Schema.Int,
    done: Done,
    /** How often time has passed. */
    passed: Schema.Int,
    letter: Schema.NullOr(Schema.String),
  }),
  message: Message,
  queries: {
    opened: { query: Opened, args: () => ({}) },
    letters: { query: Letters, args: () => ({}) },
    codes: { query: Codes, args: () => ({}) },
  },
}).make({
  init: ({ props: { url } }) => ({
    place: null,
    shop: { address: url, turn: 0 },
    office: { address: `${url}admin`, turn: 0 },
    today: null,
    wanted: 0,
    left: 0,
    done: nothing,
    passed: 0,
    letter: null,
  }),
  update: {
    Chose: ($, { place }) => $.evolve({ place }),
    // Whoever presses twice does not wait twice.
    LetPass: ($, { days }) =>
      $.model.left > 0 ? $.model : $.evolve({ wanted: days, left: days, done: nothing }).run(nextDay()),
    Passed: ($, { day }) => {
      const { language, region } = $.props;
      const left = $.model.left - 1;
      const done = Struct.evolve($.model.done, {
        invoices: (before) => before + day.invoices,
        payments: (before) => before + day.payments,
        mails: (before) => before + day.mails,
      });
      if (left > 0) return $.evolve({ today: day.today, left, done }).run(nextDay());
      const { number } = formatOf(language, region);
      const message = texts[language].meanwhile({
        invoices: number(done.invoices),
        payments: number(done.payments),
        mails: number(done.mails),
      });
      return $.evolve({ today: day.today, left, done, passed: $.model.passed + 1 }).send(
        ToastProvider,
        show({ id: "meanwhile", message, duration: "long", showClose: true }),
      );
    },
    Stopped: ($) => $.evolve({ left: 0, passed: $.model.passed + 1 }),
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
    // The page of the customer sees by itself that it was paid, and the code leaves the telephone.
    Scanned: ($, scanned) =>
      $.run(
        Scan.make(scanned).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop })),
      ),
  },
  view: (h, model) => {
    const { language, region, url } = h.props;
    const { place } = model;
    const words = texts[language];
    const progress = Option.getOrElse(AsyncResult.value(h.queries.opened), (): Progress => ({
      _tag: "Underway",
      step: "files",
    }));
    if (place === null || progress._tag !== "Open") {
      return AsyncResult.isFailure(h.queries.opened)
        ? h.main.class("start").children(h.p.class("start-brand").children("wsctl"), h.p(words.failed))
        : Start(h, words, { progress, chosen: place, onChose: (chosen) => Message.Chose({ place: chosen }) });
    }

    const { day, money } = formatOf(language, region);
    const letters = Option.getOrElse(AsyncResult.value(h.queries.letters), (): ReadonlyArray<Letter> => []);
    const codes = Option.getOrElse(AsyncResult.value(h.queries.codes), (): ReadonlyArray<Code> => []);
    const open = Option.orElse(
      Array.findFirst(letters, ({ id }) => id === model.letter),
      () => Array.head(letters),
    );
    const isPassing = model.left > 0;

    const passing = (days: number, label: string) =>
      Button(h, {
        label,
        color: days === month ? "filled" : "outlined",
        icon: days === month ? "fast_forward" : "skip_next",
        disabled: isPassing,
        softDisabled: true,
        onPress: Message.LetPass({ days }),
      });
    const window = (side: Side) =>
      h.iframe
        .key(side)
        .attrs({
          src: side === "shop" ? url : `${url}admin`,
          title: words[side],
          loading: "lazy",
          hidden: place === side ? undefined : "",
        })
        .onMount(Window({ ...model[side], passed: model.passed }));

    return h.div.class("stage").children(
      h.nav
        .class("stage-places")
        .attr("aria-label", words.title)
        .children(
          h.h1("wsctl"),
          Tabs(h, {
            label: words.title,
            value: place,
            tabs: Array.map(Struct.keys(places), (value) => ({
              value,
              label: words[value],
              icon: places[value],
              badge: value === "mails" && letters.length > 0 && `${letters.length}`,
            })),
            onSelect: (value) =>
              Message.Chose({ place: Option.getOrElse(Schema.decodeUnknownOption(Place)(value), () => place) }),
          }),
          IconButton(h, { icon: "smartphone", ariaLabel: words.phone.title }).attr("popovertarget", "phone"),
          IconButton(h, { icon: "help", ariaLabel: words.help }).attr("popovertarget", "about"),
        ),
      h.section
        .class("stage-time")
        .attr("aria-label", words.time)
        .children(
          h.p.children(Icon(h, "calendar_today"), h.span(day(model.today ?? progress.today))),
          passing(1, words.nextDay),
          passing(month, words.nextMonth),
        ),
      h.div
        .id("about")
        .class("about")
        .attrs({ popover: "", role: "dialog", "aria-label": words.help })
        .children(
          h.h2(words.help),
          h.p(words.about),
          h.p(words.people(password)),
          h.div
            .class("about-ways")
            .children(
              LinkButton(h, { label: words.startOver, color: "text", href: "" }),
              LinkButton(h, { label: "GitHub", color: "text", href: "https://github.com/nmnmcc/wsctl" }),
              LinkButton(h, { label: words.website, color: "tonal", href: `../${homeIn(language)}` }),
            ),
        ),
      h.div
        .id("phone")
        .class("about")
        .attrs({ popover: "", role: "dialog", "aria-label": words.phone.title })
        .children(
          h.h2(words.phone.title),
          h.p(words.phone.about),
          Array.isReadonlyArrayEmpty(codes)
            ? h.p.class("phone-none").children(words.phone.none)
            : List(h, { label: words.phone.title }).children(
                ...Array.map(codes, ({ amount, channel, subject, trade }) =>
                  ListItemButton(h, {
                    headline: words.phone.pay(money(amount)),
                    supportingText: `${words.phone.channels[channel]} · ${subject}`,
                    onPress: Message.Scanned({ channel, trade }),
                  }).key(trade),
                ),
              ),
        ),
      h.main
        .class("stage-window")
        .attr("aria-label", words[place])
        .children(
          isPassing &&
            LinearProgress(h, { label: words.passing, value: (100 * (model.wanted - model.left)) / model.wanted }),
          window("shop"),
          window("office"),
          h.section
            .key("mails")
            .class("mails")
            .attrs({ "aria-label": words.mails, hidden: place === "mails" ? undefined : "" })
            .children(
              ...Option.match(open, {
                onNone: () => [h.p.class("mails-none").children(Icon(h, "mail"), words.noMails)],
                onSome: (letter) => [
                  List(h, { label: words.mails })
                    .class("mails-list")
                    .children(
                      ...Array.map(letters, ({ id, recipient, subject }) => {
                        const selected = id === letter.id;
                        return ListItemButton(h, {
                          headline: subject,
                          supportingText: recipient,
                          selected,
                          onPress: Message.ChoseLetter({ id }),
                        })
                          .attr("aria-current", selected ? "true" : undefined)
                          .key(id);
                      }),
                    ),
                  Mail(h, url, letter),
                ],
              }),
            ),
        ),
    );
  },
});

const ShellWithWorld = Shell.pipe(
  Component.provide([Codes.layer, Letters.layer, Opened.layer, PassDay.layer, Save.layer, Scan.layer, Welcome.layer]),
);

/** The page with what is told at its edge. */
export const Demo = Html.component({ name: "Demo", props: Props, model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { close, notifications } = texts[h.props.language];
    return ToastProvider(h, {
      props: SnackbarProviderProps,
      view: (toasts) =>
        h.div
          .class("demo")
          .children(
            ShellWithWorld(h, { props: h.props }),
            Snackbars(h, toasts, { label: notifications, closeLabel: close }),
          ),
    });
  },
});
