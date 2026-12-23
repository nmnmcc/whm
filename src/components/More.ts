/**
 * What else can be done with something, in a menu: the things that are not
 * needed every day, and those that destroy something. The first of them can
 * stand beside the menu, so that each is described once and drawn once.
 */
import { Button, LinkButton } from "@nmnmcc/material/Button";
import { IconButton } from "@nmnmcc/material/IconButton";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuLinkItem } from "@nmnmcc/material/Menu";
import { Array, Effect, Option, Record, Schema, String } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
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
  /** The heading that it stands under in the menu. Those without one come first. */
  group: Schema.optionalKey(Schema.String),
  /** The key that does the same on this page. */
  shortcut: Schema.optionalKey(Schema.String),
};

/** A page that it leads to, or something that is done at the server. */
const Entry = Schema.Union([
  Schema.Struct({
    ...about,
    href: Schema.String,
    /** Whether it leads to a file, and to no page. */
    isFile: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({
    ...about,
    /** Which of the commands it is. */
    name: Schema.String,
    doubt: Schema.optionalKey(Doubt),
    /** Why it cannot be done now. It stays in the menu, which has room for that, so that people know of it. */
    why: Schema.optionalKey(Schema.String),
    /** What is told once it was done, unless the page shows that by itself. */
    success: Schema.optionalKey(Schema.String),
  }),
]);
export type Entry = typeof Entry.Type;

const valueOf = (entry: Entry) => ("name" in entry ? entry.name : entry.href);
const whyNot = (entry: Entry) => ("why" in entry ? entry.why : undefined);
const file = { rel: "external", download: "" };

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
  Done: { ...Done, next: Schema.NullOr(Schema.String) },
  Failed: { failure: Failure },
});

/** Leads to a page that nobody knew before it was done, such as that of something new. */
class Follow extends Command.Service<Follow>()("Follow", { args: { href: Schema.String } }) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ href }) =>
          Effect.asVoid(router.navigate(href)),
    ),
  );
}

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
  leadsTo,
  needs,
}: {
  readonly command: Sender<Args, Sent, R>;
  readonly args: (subject: Subject) => Args;
  readonly needs?: Need;
  /** The page that comes after it, if that is another one. */
  readonly leadsTo?: (result: Sent, subject: Subject) => string;
}): Doing<Subject, R> => {
  const run = (name: string, subject: Subject) =>
    command.make(args(subject)).pipe(
      Command.match({
        onSuccess: (sent) => Message.Done({ name, refused: refusedIn(sent), next: leadsTo?.(sent, subject) ?? null }),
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
      /** How many of the entries that are possible, from the first, are buttons beside the menu. */
      shown: Schema.optionalKey(Schema.Int),
      /** What the menu is about, if there are several on a page, such as one in each line of a list. */
      label: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({
      isOpen: Schema.Boolean,
      /** What was picked, and is asked for once more. */
      asked: Schema.NullOr(Schema.String),
      /** What is being done. Nothing else is begun meanwhile, or a second press would do it twice. */
      doing: Schema.NullOr(Schema.String),
    }),
    message: Message,
    events: Events,
    reads: { words: Words, rights: Rights },
  })
    .make({
      init: () => ({ isOpen: false, asked: null, doing: null }),
      update: ($, message) => {
        const { entries, subject: whom } = $.props;
        const start = (which: string) =>
          Option.match(Record.get(known, which), {
            onNone: () => $.evolve({ asked: () => null }),
            onSome: ({ run }) =>
              $.model.doing === null
                ? $.evolve({ asked: () => null, doing: () => which }).run(run(which, whom))
                : $.evolve({ asked: () => null }),
          });
        return Message.match(message, {
          Asked: ({ isOpen }) => $.evolve({ isOpen: () => isOpen }),
          Picked: ({ value }) =>
            Option.exists(doneBy(entries, value), ({ doubt }) => doubt !== undefined)
              ? $.evolve({ asked: () => value })
              : start(value),
          Closed: () => $.evolve({ asked: () => null }),
          Confirmed: () => ($.model.asked === null ? $.model : start($.model.asked)),
          Done: ({ name: done, next: href, refused }) => {
            const ended = $.evolve({ doing: () => null }).emit(Events.Done({ name: done, refused }));
            const next = href === null ? ended : ended.run(Follow.make({ href }).pipe(Command.asNoop));
            const success = Option.flatMap(doneBy(entries, done), (entry) => Option.fromUndefinedOr(entry.success));
            return Option.match(success, {
              onNone: () => next,
              onSome: (text) => next.send(ToastProvider, told(text)),
            });
          },
          Failed: ({ failure }) =>
            $.evolve({ doing: () => null }).send(ToastProvider, told(explain(failure, $.reads.words))),
        });
      },
      view: (h, { asked, doing: now, isOpen }) => {
        const { rights, words } = h.reads;
        const { label = words.messages.common.more, shown = 0 } = h.props;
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
        const first = Array.take(
          Array.filter(entries, (entry) => whyNot(entry) === undefined),
          shown,
        );
        const buttons = Array.map(first, (entry) =>
          h.span
            .key(valueOf(entry))
            .class(entry.isBad === true ? "danger" : "as-is")
            .children(
              "name" in entry
                ? Button(h, {
                    label: entry.label,
                    color: "tonal",
                    disabled: now === entry.name,
                    softDisabled: true,
                    onPress: Message.Picked({ value: entry.name }),
                  }).attr("aria-busy", now === entry.name ? "true" : undefined)
                : LinkButton(h, { label: entry.label, color: "tonal", href: entry.href }).attrs(
                    entry.isFile === true ? file : {},
                  ),
            ),
        );
        const others = Array.difference(entries, first);
        const groups = Array.dedupe(Array.map(others, ({ group = "" }) => group));
        const rest = Menu(h, {
          props: {
            open: isOpen,
            items: Array.map(others, (entry) => ({
              value: valueOf(entry),
              label: entry.label,
              disabled: whyNot(entry) !== undefined,
            })),
          },
          onEmit: (event) =>
            event._tag === "Picked"
              ? Message.Picked({ value: event.value })
              : event._tag === "RequestedOpen" || event._tag === "RequestedClose"
                ? Message.Asked({ isOpen: event._tag === "RequestedOpen" })
                : undefined,
          view: (menu) => {
            const item = (entry: Entry) => {
              const { shortcut } = entry;
              const looks = {
                label: entry.label,
                leadingIcon: entry.icon,
                supportingText: whyNot(entry),
                ...(shortcut === undefined ? {} : { trailingText: String.toUpperCase(shortcut) }),
              };
              const keys = { "aria-keyshortcuts": shortcut };
              const isBad = entry.isBad === true && "danger";
              return "name" in entry
                ? menu.item({ element: MenuItem(h, looks).class(isBad).attrs(keys), value: entry.name })
                : menu.linkItem({
                    element: MenuLinkItem(h, { ...looks, href: entry.href })
                      .class(isBad)
                      .attrs({ ...keys, ...(entry.isFile === true ? file : {}) }),
                    value: entry.href,
                  });
            };
            return h.div.class("more").children(
              menu.trigger({ element: IconButton(h, { icon: "more_vert", ariaLabel: label }) }),
              menu.positioner(h.div).children(
                menu.popup(h.div.attr("aria-label", label)).children(
                  ...(groups.length < 2
                    ? Array.map(others, item)
                    : Array.map(groups, (group) =>
                        menu.group({ element: MenuGroup(h), group }).children(
                          group !== "" && menu.groupLabel({ element: MenuGroupLabel(h, group), group }),
                          ...Array.map(
                            Array.filter(others, (entry) => (entry.group ?? "") === group),
                            item,
                          ),
                        ),
                      )),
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
            );
          },
        });
        return shown === 0 ? rest : h.div.class("as-is").children(...buttons, rest);
      },
    })
    .pipe(Component.provide(Follow.layer));
};
