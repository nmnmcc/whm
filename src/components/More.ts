/**
 * What else can be done with something, in a menu: the things that are not
 * needed every day, and those that destroy something. The first of them can
 * stand beside the menu, so that each is described once and drawn once.
 */
import { Array, Effect, Option, Record, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { Need } from "#domain/Permission";
import { Refusals } from "#domain/Several";

import { Button, LinkButton, type Look } from "./Button.ts";
import { Doubt, Doubting } from "./Doubt.ts";
import { explain, Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { GoingOn, goneTo } from "./GoingOn.ts";
import { IconName } from "./Icon.ts";
import { Menu, MenuButton, MenuLink, MenuPart } from "./Menu.ts";
import { Around } from "./Place.ts";
import { pursued, Purpose } from "./Purpose.ts";
import { Rights } from "./Rights.ts";
import { told } from "./Toasts.ts";
import { Words } from "./Words.ts";

const about = {
  label: Schema.String,
  icon: IconName,
  /** Whether it destroys something. */
  isBad: Schema.optionalKey(Schema.Boolean),
  /** Whether it is what people come to the page for. A page has one at most, and it is the first. */
  isMain: Schema.optionalKey(Schema.Boolean),
  /** The heading that it stands under in the menu. Those without one come first. */
  group: Schema.optionalKey(Schema.String),
  /** The key that does the same on the page. Only a menu that is there once has such entries. */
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

/** The entries that are there now. */
export const possible = (entries: ReadonlyArray<Entry | false>): ReadonlyArray<Entry> =>
  Array.filter(entries, (entry) => entry !== false);

const lookOf = ({ isBad = false, isMain = false }: Entry): Look => (isMain ? "main" : isBad ? "bad" : "side");
const whyNot = (entry: Entry) => ("why" in entry ? entry.why : undefined);
const file = { rel: "external", download: "" };

/** What is done at the server under a name. */
const doneBy = (entries: ReadonlyArray<Entry | false>, name: string) =>
  Array.findFirst(entries, (entry) =>
    entry !== false && "name" in entry && entry.name === name ? Option.some(entry) : Option.none(),
  );

const Refused = Refusals(Schema.String);

/** What was done, and what of several things was left as it is. */
const Done = { name: Schema.String, refused: Refused };
/** The page that comes after it, if that is another one, and whether the subject is gone. */
const After = { next: Schema.NullOr(Schema.String), isGone: Schema.Boolean };

const refusedIn = (sent: unknown) => (Schema.is(Refused)(sent) ? sent : []);

const Message = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  /** The key of an entry. */
  Pressed: { key: Schema.String },
  Closed: {},
  Confirmed: {},
  Done: { ...Done, ...After },
  /** What was to take the thing of the page away has not made anything old, so the page still has to look again. */
  Failed: { failure: Failure },
});

/** Leads to a page that no link on this one leads to by itself, such as that of something new. */
class Follow extends Command.Service<Follow>()("Follow", {
  args: { href: Schema.String },
}) {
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
  readonly needs: Need | null | undefined;
}

/** Something that can be done: how it is sent to the server for the subject of the menu. */
export const doing = <Subject, Args, Sent, R>({
  args,
  backTo,
  command,
  leadsTo,
  needs,
}: {
  readonly command: Sender<Args, Sent, R>;
  readonly args: (subject: Subject) => Args;
  /** `null` if whoever sees the menu may do it. */
  readonly needs?: Need | null;
  /**
   * The list that is left once the subject is gone. If its page stands beside a list, the next one of that comes.
   */
  readonly backTo?: (subject: Subject) => string;
  /** The page that comes after it, if that is another one. */
  readonly leadsTo?: (result: Sent, subject: Subject) => string;
}): Doing<Subject, R> => {
  const run = (name: string, subject: Subject) => {
    const issued = command.make(args(subject));
    return issued.pipe(
      Command.match({
        onSuccess: (sent) =>
          Message.Done({
            name,
            refused: refusedIn(sent),
            next: backTo === undefined ? (leadsTo?.(sent, subject) ?? null) : backTo(subject),
            isGone: backTo !== undefined,
          }),
        onFailure: (failure) => Message.Failed({ failure }),
      }),
    );
  };
  return { needs, run };
};

export const make = <Subject, SubjectCode, Needs extends Readonly<Record<string, unknown>>>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  commands: { readonly [Name in keyof Needs]: Doing<Subject, Needs[Name]> },
) => {
  const known: Readonly<Record<string, Doing<Subject, Needs[keyof Needs]>>> = commands;
  /** What whoever looks may do. */
  const allowed = (entries: ReadonlyArray<Entry | false>, may: (need: Need | null | undefined) => boolean) =>
    Array.filter(possible(entries), (entry) => !("name" in entry) || may(known[entry.name]?.needs));
  return Html.component({
    name,
    props: Schema.Struct({
      subject,
      /** What is not possible now, or for whoever looks, is left out as `false`. */
      entries: Schema.Array(Schema.Union([Entry, Schema.Literal(false)])),
      /** How many of the entries that are possible, from the first, are buttons beside the menu. */
      shown: Schema.optionalKey(Schema.Int),
      /** What the menu is about, if there are several on a page, such as one in each line of a list. */
      label: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({
      /** What was picked, and is asked for once more. */
      asked: Schema.NullOr(Schema.String),
      /** What is being done. Nothing else is begun meanwhile, or a second press would do it twice. */
      doing: Schema.NullOr(Schema.String),
    }),
    message: Message,
    events: Events,
    reads: { around: Around, words: Words, rights: Rights },
  })
    .make({
      init: () => ({ asked: null, doing: null }),
      update: ($, message) => {
        const { entries, subject: whom } = $.props;
        const start = (which: string) =>
          Option.match(Record.get(known, which), {
            onNone: () => $.evolve({ asked: () => null }),
            onSome: ({ run }) =>
              $.model.doing === null
                ? $.evolve({ asked: () => null, doing: () => which })
                    .send(Purpose, purposeOf(which))
                    .run(run(which, whom))
                : $.evolve({ asked: () => null }),
          });
        const purposeOf = (which: string) =>
          Option.match(doneBy(entries, which), {
            onNone: () => pursued(null),
            onSome: ({ doubt, label }) =>
              doubt === undefined ? pursued(label, $.props.label) : pursued(doubt.question),
          });
        const picked = (which: string) =>
          Option.exists(doneBy(entries, which), ({ doubt }) => doubt !== undefined)
            ? $.evolve({ asked: () => which })
            : start(which);
        return Message.match(message, {
          Picked: ({ value }) => picked(value),
          Pressed: ({ key }) =>
            Option.match(
              Array.findFirst(
                allowed(entries, $.reads.rights.may),
                (entry) =>
                  entry.shortcut === key &&
                  whyNot(entry) === undefined &&
                  !("name" in entry && $.reads.rights.looksOnly),
              ),
              {
                onNone: () => $.model,
                onSome: (entry) =>
                  "name" in entry ? picked(entry.name) : $.run(Follow.make({ href: entry.href }).pipe(Command.asNoop)),
              },
            ),
          Closed: () => $.evolve({ asked: () => null }),
          Confirmed: () => ($.model.asked === null ? $.model : start($.model.asked)),
          Done: ({ isGone, name: done, next: href, refused }) => {
            const heard = $.evolve({ doing: () => null }).emit(Events.Done({ name: done, refused }));
            const goal = isGone ? ($.reads.around.beside?.next ?? href) : href;
            const next =
              goal === null
                ? heard
                : isGone
                  ? heard.send(GoingOn, goneTo(goal))
                  : heard.run(Follow.make({ href: goal }).pipe(Command.asNoop));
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
      subscriptions: ({ props: { entries } }) => {
        const pressed = Array.flatMap(possible(entries), ({ shortcut: key }) =>
          key === undefined ? [] : [{ key, message: Message.Pressed({ key }) }],
        );
        return [Array.isReadonlyArrayNonEmpty(pressed) && HtmlSubscription.shortcuts(pressed)];
      },
      view: (h, { asked, doing: now }) => {
        const { rights, words } = h.reads;
        const { label = words.messages.common.more, shown = 0 } = h.props;
        const entries = allowed(h.props.entries, rights.may);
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
        const rest = Array.filter(entries, (entry) => !Array.contains(first, entry));
        const buttons = Array.map(first, (entry) =>
          "name" in entry
            ? Button(h, {
                label: entry.label,
                look: lookOf(entry),
                isBusy: now === entry.name,
                isOff: rights.looksOnly,
                onPress: Message.Picked({ value: entry.name }),
              }).key(entry.name)
            : LinkButton(h, { label: entry.label, look: lookOf(entry), href: entry.href })
                .key(entry.href)
                .attrs(entry.isFile === true ? file : {}),
        );
        const groups = Array.dedupe(Array.map(rest, ({ group = "" }) => group));
        const menu = h.id("menu");
        const item = (entry: Entry) => {
          const { icon, isBad = false, label: what, shortcut } = entry;
          const said = { icon, label: what, shortcut };
          const why = whyNot(entry);
          return "name" in entry
            ? MenuButton(h, {
                ...said,
                menu,
                about: why,
                isBad,
                isOff: rights.looksOnly || why !== undefined,
                onPress: Message.Picked({ value: entry.name }),
              }).key(entry.name)
            : MenuLink(h, { ...said, href: entry.href })
                .key(entry.href)
                .attrs(entry.isFile === true ? file : {});
        };
        return h.div.class("actions").children(
          ...buttons,
          Array.isReadonlyArrayNonEmpty(rest) &&
            Menu(h, {
              props: { id: menu, label, icon: "more" },
              slots: {
                button: null,
                entries: h.div.children(
                  ...Array.map(groups, (group) =>
                    MenuPart(
                      h,
                      group === "" ? null : group,
                      ...Array.map(
                        Array.filter(rest, (entry) => (entry.group ?? "") === group),
                        item,
                      ),
                    ).key(group),
                  ),
                ),
              },
            }),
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
    })
    .pipe(Component.provide(Follow.layer));
};
