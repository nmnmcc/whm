/** What else can be done with something, in a menu: the things that are not needed every day, and those that destroy something. */
import { IconButton } from "@nmnmcc/material/IconButton";
import { Menu, MenuItem, MenuLinkItem } from "@nmnmcc/material/Menu";
import { Array, Option, Record, Schema, String } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { Need } from "#domain/Permission";
import { Refusals } from "#domain/Several";

import { Doubt, Doubting } from "./Doubt.ts";
import { explain, Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { Rights } from "./Rights.ts";
import { told } from "./Submission.ts";
import { Words } from "./Words.ts";

const about = {
  label: Schema.String,
  icon: Schema.String,
  /** Whether it destroys something. */
  isBad: Schema.optionalKey(Schema.Boolean),
  /** The key that does the same on this page. */
  shortcut: Schema.optionalKey(Schema.String),
};

/** A page that it leads to, or something that is done at the server. */
const Entry = Schema.Union([
  Schema.Struct({ ...about, href: Schema.String }),
  Schema.Struct({
    ...about,
    /** Which of the commands it is. */
    name: Schema.String,
    doubt: Schema.optionalKey(Doubt),
    /** What is told once it was done, unless the page shows that by itself. */
    success: Schema.optionalKey(Schema.String),
  }),
]);
type Entry = typeof Entry.Type;

/** What is done at the server under a name. */
const doneBy = (entries: ReadonlyArray<Entry>, name: string) =>
  Array.findFirst(entries, (entry) => ("name" in entry && entry.name === name ? Option.some(entry) : Option.none()));

const Refused = Refusals(Schema.String);

/** What was done, and what of several things was left as it is. */
const Done = { name: Schema.String, refused: Refused };

const refusedIn = (sent: unknown) => (Schema.is(Refused)(sent) ? sent : []);

const Message = UiSchema.TaggedEnum({
  Asked: { isOpen: Schema.Boolean },
  Picked: { value: Schema.String },
  Closed: {},
  Confirmed: {},
  Done,
  Failed: { failure: Failure },
});

const Events = UiSchema.TaggedEnum({ Done });

interface Doing<Subject, R> {
  readonly run: (name: string, subject: Subject) => Command.Command<typeof Message.Type, R>;
  /** What it needs, if that is not what is usual on the page. Who may not do it does not find it in the menu. */
  readonly needs: Need | undefined;
}

/** Something that can be done: how it is sent to the server for the subject of the menu. */
export const doing = <Subject, Args, Sent, R>({
  args,
  command,
  needs,
}: {
  readonly command: Sender<Args, Sent, R>;
  readonly args: (subject: Subject) => Args;
  readonly needs?: Need;
}): Doing<Subject, R> => {
  const run = (name: string, subject: Subject) =>
    command.make(args(subject)).pipe(
      Command.match({
        onSuccess: (sent) => Message.Done({ name, refused: refusedIn(sent) }),
        onFailure: (failure) => Message.Failed({ failure }),
      }),
    );
  return { needs, run };
};

export const make = <Subject, SubjectCode, Needs extends Readonly<Record<string, unknown>>>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  commands: { readonly [Name in keyof Needs]: Doing<Subject, Needs[Name]> },
) => {
  const known: Readonly<Record<string, Doing<Subject, Needs[keyof Needs]>>> = commands;
  return Html.component({
    name,
    props: Schema.Struct({
      subject,
      entries: Schema.Array(Entry),
      /** What the menu is about, if there are several on a page, such as one in each line of a list. */
      label: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({
      isOpen: Schema.Boolean,
      /** What was picked, and is asked for once more. */
      asked: Schema.NullOr(Schema.String),
    }),
    message: Message,
    events: Events,
    reads: { words: Words, rights: Rights },
  }).make({
    init: () => ({ isOpen: false, asked: null }),
    update: ($, message) => {
      const { entries, subject: whom } = $.props;
      const start = (which: string) =>
        Option.match(Record.get(known, which), {
          onNone: () => $.evolve({ asked: () => null }),
          onSome: ({ run }) => $.evolve({ asked: () => null }).run(run(which, whom)),
        });
      return Message.match(message, {
        Asked: ({ isOpen }) => $.evolve({ isOpen: () => isOpen }),
        Picked: ({ value }) =>
          Option.exists(doneBy(entries, value), ({ doubt }) => doubt !== undefined)
            ? $.evolve({ asked: () => value })
            : start(value),
        Closed: () => $.evolve({ asked: () => null }),
        Confirmed: () => ($.model.asked === null ? $.model : start($.model.asked)),
        Done: ({ name: done, refused }) => {
          const next = $.emit(Events.Done({ name: done, refused }));
          const success = Option.flatMap(doneBy(entries, done), (entry) => Option.fromUndefinedOr(entry.success));
          return Option.match(success, { onNone: () => next, onSome: (text) => next.send(ToastProvider, told(text)) });
        },
        Failed: ({ failure }) => $.send(ToastProvider, told(explain(failure, $.reads.words))),
      });
    },
    view: (h, { asked, isOpen }) => {
      const { rights, words } = h.reads;
      const { label = words.messages.common.more } = h.props;
      const entries = Array.filter(
        h.props.entries,
        (entry) => !("name" in entry) || rights.may(known[entry.name]?.needs),
      );
      if (Array.isReadonlyArrayEmpty(entries)) return h.span.attr("hidden", "");
      const inQuestion = Option.flatMap(
        Option.flatMap(Option.fromNullishOr(asked), (which) => doneBy(entries, which)),
        ({ doubt, isBad = false, label: what }) =>
          Option.map(Option.fromUndefinedOr(doubt), (asking) => ({ doubt: asking, isBad, label: what })),
      );
      return Menu(h, {
        props: {
          open: isOpen,
          items: Array.map(entries, (entry) => ({
            value: "name" in entry ? entry.name : entry.href,
            label: entry.label,
          })),
        },
        onEmit: (event) =>
          event._tag === "Picked"
            ? Message.Picked({ value: event.value })
            : event._tag === "RequestedOpen" || event._tag === "RequestedClose"
              ? Message.Asked({ isOpen: event._tag === "RequestedOpen" })
              : undefined,
        view: (menu) =>
          h.div.class("more").children(
            menu.trigger({ element: IconButton(h, { icon: "more_vert", ariaLabel: label }) }),
            menu.positioner(h.div).children(
              menu.popup(h.div.attr("aria-label", label)).children(
                ...Array.map(entries, (entry) => {
                  const { shortcut } = entry;
                  const looks = {
                    label: entry.label,
                    leadingIcon: entry.icon,
                    ...(shortcut === undefined ? {} : { trailingText: String.toUpperCase(shortcut) }),
                  };
                  const isBad = entry.isBad === true && "danger";
                  const keys = { "aria-keyshortcuts": shortcut };
                  return "name" in entry
                    ? menu.item({ element: MenuItem(h, looks).class(isBad).attrs(keys), value: entry.name })
                    : menu.linkItem({
                        element: MenuLinkItem(h, { ...looks, href: entry.href })
                          .class(isBad)
                          .attrs(keys),
                        value: entry.href,
                      });
                }),
              ),
            ),
            Option.match(inQuestion, {
              onNone: () => null,
              onSome: (question) =>
                Doubting(h, words, {
                  ...question,
                  isOpen: true,
                  onClosed: Message.Closed(),
                  onConfirmed: Message.Confirmed(),
                }),
            }),
          ),
      });
    },
  });
};
