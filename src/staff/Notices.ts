/** What whoever looks is told, wherever they are: where colleagues have named them, until they have dealt with it. */
import { Array, Option, Order, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { BareCheck } from "#components/Control";
import { Dialog } from "#components/Dialog";
import { explain, Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import { Empty, Moment } from "#components/Show";
import { Wrong } from "#components/Submission";
import { Words } from "#components/Words";
import { MentionPlace, MentionView } from "#domain/Mentions";

import { commands, queries } from "./Client.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";

class ListMentions extends UiHttpApi.QueryService<ListMentions>()("staff/ListMentions", {
  ...queries,
  group: "overview",
  endpoint: "mentions",
  // Colleagues write at any time.
  refetchInterval: "1 minute",
}) {}
class HandleMention extends UiHttpApi.CommandService<HandleMention>()("staff/HandleMention", {
  ...commands,
  group: "overview",
  endpoint: "handleMention",
}) {}

const Message = UiSchema.TaggedEnum({
  Toggled: { isOpen: Schema.Boolean },
  /** What is told leads to a page, which is behind the window. */
  Left: {},
  Ticked: { mention: MentionView, done: Schema.Boolean },
  Said: {},
  Failed: { mention: MentionView, done: Schema.Boolean, failure: Failure },
});

/** What they have dealt with here, once a tick is put or taken away. */
const ticking = (handled: ReadonlyArray<MentionView>, mention: MentionView, done: boolean) => {
  const others = Array.filter(handled, ({ id }) => id !== mention.id);
  return done ? [...others, mention] : others;
};

const latestFirst = Order.mapInput(Order.flip(Order.String), ({ id }: MentionView) => id);

export const Notices = Html.component({
  name: "Notices",
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    /** What was ticked off here stays in sight until the window is closed, so that a tick can be taken away again. */
    handled: Schema.Array(MentionView),
    failure: Schema.NullOr(Failure),
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { mentions: { query: ListMentions, args: () => ({}) } },
})
  .make({
    init: () => ({ isOpen: false, handled: [], failure: null }),
    update: {
      Toggled: (_, { isOpen }) => ({ isOpen, handled: [], failure: null }),
      Left: () => ({ isOpen: false, handled: [], failure: null }),
      Ticked: ($, { done, mention }) =>
        $.set({ ...$.model, handled: ticking($.model.handled, mention, done), failure: null }).run(
          HandleMention.make({ params: { id: mention.id }, payload: { done } }).pipe(
            Command.match({
              onSuccess: () => Message.Said(),
              onFailure: (failure) => Message.Failed({ mention, done, failure }),
            }),
          ),
        ),
      Said: ($) => $.model,
      Failed: ($, { done, failure, mention }) => ({
        ...$.model,
        handled: ticking($.model.handled, mention, !done),
        failure,
      }),
    },
    view: (h, { failure, handled, isOpen }) => {
      const { texts, words } = h.reads;
      const { notices: own } = texts.overview;
      const { titles } = texts;
      const count = Option.match(AsyncResult.value(h.queries.mentions), { onNone: () => 0, onSome: Array.length });

      const about = (place: MentionPlace) =>
        MentionPlace.match(place, {
          Ticket: ({ id, subject }) => ({
            kind: titles.Ticket,
            name: subject,
            href: StaffRoute.Ticket.href({ params: { id } }),
          }),
          Project: ({ id, title }) => ({
            kind: titles.Project,
            name: title,
            href: StaffRoute.Project.href({ params: { id } }),
          }),
          Customer: ({ customer: { id, name } }) => ({
            kind: titles.CustomerNotes,
            name,
            href: StaffRoute.CustomerNotes.href({ params: { id } }),
          }),
        });

      const row = (mention: MentionView) => {
        const { author, createdAt, id, place, text } = mention;
        const isDone = Array.some(handled, (one) => one.id === id);
        const { href, kind, name } = about(place);
        return h.li.key(id).children(
          h.div.class("with-box").children(
            BareCheck(h, {
              label: own.tick(name),
              isChecked: isDone,
              onToggle: () => Message.Ticked({ mention, done: !isDone }),
            }),
            h.div(
              h.a
                .attr("href", href)
                .on("click", () => Message.Left())
                .children(name),
              h.div
                .class("faint small")
                .children(
                  kind,
                  " · ",
                  author ?? words.messages.vocabulary.actorKind.system,
                  " · ",
                  Moment(h, words, createdAt),
                ),
              h.p.class("lines small").children(text),
            ),
          ),
        );
      };

      return h.div.class("told").children(
        IconButton(h, {
          icon: "bell",
          label: own.title,
          isBare: true,
          onPress: Message.Toggled({ isOpen: true }),
        }).attr("aria-haspopup", "dialog"),
        count > 0 &&
          h.span
            .class("count")
            .children(
              h.span.attr("aria-hidden", "true").children(words.format.number(count)),
              h.span.class("unseen").children(texts.frame.waiting(words.format.number(count))),
            ),
        Dialog(
          h,
          words,
          { title: own.title, isOpen, onClosed: Message.Toggled({ isOpen: false }) },
          h.div.class("front-body").children(
            failure !== null && Wrong(h, explain(failure, words)),
            Loaded(h, words, h.queries.mentions, (open) => {
              const mentions = Array.sort(
                Array.unionWith(open, handled, (one, other) => one.id === other.id),
                latestFirst,
              );
              return Array.isReadonlyArrayEmpty(mentions)
                ? Empty(h, { text: own.none })
                : h.ul.class("brief").children(...Array.map(mentions, row));
            }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListMentions.layer, HandleMention.layer]));
