/** What whoever looks is told, wherever they are. Whoever opens it has read it. */
import { Array, DateTime, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { Dialog } from "#components/Dialog";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Empty, Moment } from "#components/Show";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { MentionPlace } from "#domain/Mentions";
import { Notice, Reading } from "#domain/Notices";
import { Hit } from "#domain/Search";
import { activityText } from "#localization/ActivityText";

import { commands, queries } from "./Client.ts";
import { iconOfHit, nounOfHit, shown } from "./Hits.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";

class ListNotices extends UiHttpApi.QueryService<ListNotices>()("staff/ListNotices", {
  ...queries,
  group: "overview",
  endpoint: "notices",
  // Colleagues write at any time.
  refetchInterval: "1 minute",
}) {}
class ReadNotices extends UiHttpApi.CommandService<ReadNotices>()("staff/ReadNotices", {
  ...commands,
  group: "overview",
  endpoint: "readNotices",
}) {}

const Part = Schema.Literals(["mentions", "watched", "system"]);
type Part = typeof Part.Type;

const partOf = Notice.match({
  Mention: (): Part => "mentions",
  Watched: (): Part => "watched",
  LettingIn: (): Part => "system",
  DailyWork: (): Part => "system",
  Release: (): Part => "system",
});

/** What names one of them, as each is from another table. */
const keyOf: (notice: Notice) => string = Notice.match({
  Mention: ({ id }) => id,
  Watched: ({ id }) => id,
  LettingIn: ({ id }) => id,
  DailyWork: ({ run: { id } }) => id,
  Release: ({ release: { version } }) => version,
});

const Message = UiSchema.TaggedEnum({
  /** It holds what is new, as that is read by now, and is to be seen all the same. */
  Opened: { fresh: Schema.Array(Schema.String), reading: Schema.NullOr(Reading) },
  Closed: { reading: Schema.NullOr(Reading) },
  Chose: { part: Schema.NullOr(Part) },
  Rested: {},
});

const isOf = (part: Part) => (notice: Notice) => partOf(notice) === part;
const isRelease = (notice: Notice) => notice._tag === "Release";

/** By what people name a record that has a number, once it has one. */
const numberOf = (record: Hit): string | null =>
  Hit.isAnyOf(["Ticket", "Quote"])(record)
    ? record.number
    : Hit.isAnyOf(["Order"])(record)
      ? record.order.number
      : Hit.isAnyOf(["Invoice"])(record)
        ? record.invoice.number
        : null;

/** Up to where somebody has read who has seen all that is new. There is nothing to say if nothing is. */
const readingOf = (unread: ReadonlyArray<Notice>): Reading | null => {
  const [others, releases] = [Array.filter(unread, Predicate.not(isRelease)), Array.filter(unread, isRelease)];
  return Array.isReadonlyArrayEmpty(unread)
    ? null
    : {
        until: Array.reduce(others, DateTime.makeUnsafe(0), (latest, { createdAt }) => DateTime.max(latest, createdAt)),
        release: Option.getOrNull(Option.map(Array.head(releases), keyOf)),
      };
};

/** What could not be kept as read is new the next time, and nobody has to be told of that. */
const settled = (reading: Reading | null) =>
  reading === null
    ? []
    : [
        ReadNotices.make({ payload: reading }).pipe(
          Command.match({ onSuccess: () => Message.Rested(), onFailure: () => Message.Rested() }),
        ),
      ];

const spread = (parts: ReadonlyArray<string>) => Array.join(parts, " · ");

export const Notices = Html.component({
  name: "Notices",
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    /** Of which only are shown, if not all. */
    part: Schema.NullOr(Part),
    /** What nobody had read when the window was opened. */
    fresh: Schema.Array(Schema.String),
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { notices: { query: ListNotices, args: () => ({}) } },
})
  .make({
    init: () => ({ isOpen: false, part: null, fresh: [] }),
    update: {
      Opened: ($, { fresh, reading }) => $.set({ isOpen: true, part: null, fresh }).run(...settled(reading)),
      // Something may have come in while it was open.
      Closed: ($, { reading }) => $.set({ isOpen: false, part: null, fresh: [] }).run(...settled(reading)),
      Chose: ($, { part }) => ({ ...$.model, part }),
      Rested: ($) => $.model,
    },
    view: (h, { fresh, isOpen, part: only }) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { frame, logs, overview, titles } = texts;
      const { notices: own } = overview;
      const { actorKind } = messages.vocabulary;
      const all = Option.getOrElse(AsyncResult.value(h.queries.notices), (): ReadonlyArray<Notice> => []);
      const unread = Array.filter(all, ({ isUnread }) => isUnread);
      const reading = readingOf(unread);
      const count = unread.length;
      const show = shown(words);
      const nouns = nounOfHit(texts);
      const placeOf = MentionPlace.match({
        Ticket: ({ id, number }) => ({
          icon: iconOfHit.Ticket,
          href: StaffRoute.Ticket.href({ params: { id } }),
          name: own.numbered(titles.Ticket, number),
        }),
        Project: ({ id, title }) => ({
          icon: iconOfHit.Project,
          href: StaffRoute.Project.href({ params: { id } }),
          name: title,
        }),
        Customer: ({ customer: { id, name } }) => ({
          icon: iconOfHit.Customer,
          href: StaffRoute.CustomerNotes.href({ params: { id } }),
          name,
        }),
      });

      const recordOf = (record: Hit) => {
        const { href, name } = show(record);
        const number = numberOf(record);
        return {
          icon: iconOfHit[record._tag],
          href,
          name: number === null ? name : own.numbered(nouns[record._tag], number),
        };
      };

      const drawn = Notice.match({
        Mention: ({ author, place, text }) => ({
          ...placeOf(place),
          text: own.said(author ?? actorKind.system, text),
        }),
        Watched: ({ activity, actor, name, record }) => ({
          ...recordOf(record),
          text: own.said(name ?? actorKind[actor], activityText(words, activity)),
        }),
        LettingIn: ({ admin: { id, name } }) => ({
          icon: "key" as const,
          href: StaffRoute.LettingIn.href({ params: { id } }),
          name: texts.setup.admins.letIn.title(name),
          text: messages.entrance.recover.request,
        }),
        DailyWork: ({ run: { day, done, failed, id }, took }) => ({
          icon: "schedule" as const,
          href: StaffRoute.DailyRun.href({ params: { id } }),
          name: own.dailyWork(format.day(day)),
          text: spread([
            logs.daily.doneCount(format.count(done)),
            logs.daily.failedCount(format.count(failed)),
            format.duration(took),
          ]),
        }),
        Release: ({ release: { address, publishedAt, running, version } }) => ({
          icon: "announce" as const,
          href: address,
          name: overview.newRelease.title(version),
          text: overview.newRelease.about(running, format.day(format.dayOf(publishedAt))),
        }),
      });

      const row = (notice: Notice) => {
        const key = keyOf(notice);
        const { href, icon, name, text } = drawn(notice);
        const isFresh = notice.isUnread || Array.contains(fresh, key);
        return h.li
          .key(key)
          .class("news-entry")
          .children(
            Icon(h, icon),
            h.div(
              h.a
                .attrs({ href, rel: isRelease(notice) ? "external" : undefined })
                .on("click", () => Message.Closed({ reading }))
                .children(name),
              h.p(text),
            ),
            h.div
              .class("news-time")
              .children(
                isFresh && h.span.class("news-mark").attrs({ role: "img", "aria-label": own.unread }),
                Moment(h, words, notice.createdAt),
              ),
          );
      };

      const partsOf = (notices: ReadonlyArray<Notice>) => {
        const view = (label: string, part: Part | null, inside: ReadonlyArray<Notice>) => ({
          label,
          count: format.number(inside.length),
          isCurrent: only === part,
          onPress: Message.Chose({ part }),
        });
        return Views(h, own.title, [
          view(messages.common.all, null, notices),
          ...Array.map(Part.literals, (part) => view(own[part], part, Array.filter(notices, isOf(part)))),
        ]);
      };

      return h.div.class("told").children(
        IconButton(h, {
          icon: "bell",
          label: own.title,
          isBare: true,
          onPress: Message.Opened({ fresh: Array.map(unread, keyOf), reading }),
        }).attr("aria-haspopup", "dialog"),
        count > 0 &&
          h.span
            .class("count")
            .children(
              h.span.attr("aria-hidden", "true").children(format.number(count)),
              h.span.class("unseen").children(frame.waiting(format.number(count))),
            ),
        Dialog(
          h,
          words,
          { title: own.title, isOpen, onClosed: Message.Closed({ reading }) },
          h.div.class("front-body stack").children(
            Loaded(h, words, h.queries.notices, (notices) => {
              const inside = only === null ? notices : Array.filter(notices, isOf(only));
              return h.div
                .class("stack")
                .children(
                  partsOf(notices),
                  Array.isReadonlyArrayEmpty(inside)
                    ? Empty(h, { text: own.none })
                    : h.ul.class("news").children(...Array.map(inside, row)),
                );
            }),
            h.div.children(
              h.a
                .class("button")
                .attr("href", StaffRoute.Profile.href())
                .on("click", () => Message.Closed({ reading }))
                .children(Icon(h, "settings"), own.settings),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListNotices.layer, ReadNotices.layer]));
