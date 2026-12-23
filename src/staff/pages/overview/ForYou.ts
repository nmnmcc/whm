/** What waits for whoever looks: tickets that are theirs, their to-dos, and where colleagues have named them. */
import { Checkbox } from "@nmnmcc/material/Checkbox";
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import { Badge, Moment } from "#components/Show";
import { told } from "#components/Submission";
import { undoable, undone } from "#components/Undo";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { MentionId, TodoId } from "#domain/Ids";
import { MentionPlace, type MentionView } from "#domain/Mentions";
import type { StaffTicketEntry } from "#domain/Support";
import { TodoStatus, type TodoView } from "#domain/Todos";

import { commands, queries } from "../../Client.ts";
import { DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListTodos } from "../planning/List.ts";

/** Customers write at any time, and so do colleagues. */
const refetchInterval = "30 seconds";

class ListOwnTickets extends UiHttpApi.QueryService<ListOwnTickets>()("staff/ListOwnTickets", {
  ...queries,
  group: "staffTickets",
  endpoint: "list",
  refetchInterval,
}) {}
class ListMentions extends UiHttpApi.QueryService<ListMentions>()("staff/ListMentions", {
  ...queries,
  group: "overview",
  endpoint: "mentions",
  refetchInterval,
}) {}
class MoveTodo extends UiHttpApi.CommandService<MoveTodo>()("staff/MoveTodo", {
  ...commands,
  group: "planning",
  endpoint: "moveTodo",
}) {}
class HandleMention extends UiHttpApi.CommandService<HandleMention>()("staff/HandleMention", {
  ...commands,
  group: "overview",
  endpoint: "handleMention",
}) {}

/** What can be ticked off, with what it needs to be as it was. */
const Duty = Schema.TaggedUnion({
  Todo: { id: TodoId, status: TodoStatus },
  Mention: { id: MentionId },
});
type Duty = typeof Duty.Type;

const Message = UiSchema.TaggedEnum({
  Ticked: { duty: Duty },
  Done: { duty: Duty },
  NotDone: { duty: Duty, failure: Failure },
  TookBack: { duty: Duty },
  Undone: {},
  NotUndone: { failure: Failure },
});
type Message = typeof Message.Type;

/** Says at the server whether something is done. If not, it is as it was before. */
const say = (
  duty: Duty,
  isDone: boolean,
  then: { readonly onSuccess: () => Message; readonly onFailure: (failure: Failure) => Message },
): Command.Command<Message, MoveTodo | HandleMention> =>
  Duty.match(duty, {
    Todo: ({ id, status }) =>
      MoveTodo.make({ params: { id }, payload: { status: isDone ? "done" : status } }).pipe(Command.match(then)),
    Mention: ({ id }) => HandleMention.make({ params: { id }, payload: { done: isDone } }).pipe(Command.match(then)),
  });

/** What was ticked off without something that is not any more, or never was. */
const without = (ticked: ReadonlyArray<Duty>, { id }: Duty): ReadonlyArray<Duty> =>
  Array.filter(ticked, (one) => one.id !== id);

const none = AsyncResult.success({ entries: Array.empty<StaffTicketEntry>(), isLast: true });

/** As many of each as one sees at a glance. */
const few = 5;

export const ForYou = Html.component({
  name: "ForYou",
  model: Schema.Struct({
    /** What was ticked off here. It is not done again by a second press, and can be taken back as long as it is told. */
    ticked: Schema.Array(Duty),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    tickets: {
      query: ListOwnTickets,
      args: ({ reads: { visit } }) =>
        visit.session !== null && visit.sees("Tickets")
          ? { query: { status: "waiting" as const, assigneeId: visit.session.id } }
          : undefined,
    },
    todos: { query: ListTodos, args: () => ({ query: { whose: "mine" as const } }) },
    mentions: { query: ListMentions, args: () => ({}) },
  },
})
  .make({
    init: () => ({ ticked: [] }),
    update: {
      Ticked: ($, { duty }) =>
        $.set({ ticked: [...without($.model.ticked, duty), duty] }).run(
          say(duty, true, {
            onSuccess: () => Message.Done({ duty }),
            onFailure: (failure) => Message.NotDone({ duty, failure }),
          }),
        ),
      Done: ($, { duty }) =>
        $.set($.model).send(ToastProvider, undoable($.reads.words, duty.id, $.reads.texts.overview.you.done)),
      NotDone: ($, { duty, failure }) =>
        $.set({ ticked: without($.model.ticked, duty) }).send(ToastProvider, told(explain(failure, $.reads.words))),
      TookBack: ($, { duty }) =>
        $.set({ ticked: without($.model.ticked, duty) }).run(
          say(duty, false, {
            onSuccess: () => Message.Undone(),
            onFailure: (failure) => Message.NotUndone({ failure }),
          }),
        ),
      Undone: ($) => $.set($.model).send(ToastProvider, told($.reads.words.messages.common.undone)),
      NotUndone: ($, { failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    subscriptions: ({ model: { ticked } }) =>
      Array.map(ticked, (duty) => undone(duty.id, () => Message.TookBack({ duty }))),
    view: (h, { ticked }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { planning, titles } = texts;
      const own = texts.overview.you;

      const box = (duty: Duty, name: string) =>
        Checkbox(h, {
          key: duty.id,
          checked: Array.some(ticked, ({ id }) => id === duty.id),
          ariaLabel: own.tick(name),
          onToggle: (isDone) => (isDone ? Message.Ticked({ duty }) : Message.TookBack({ duty })),
        });

      const ticket = ({ id, lastReplyAt, priority, requester, subject }: StaffTicketEntry) =>
        h.li
          .key(id)
          .children(
            h.div(
              h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject),
              h.div.class("faint small").children(requester.name, " · ", Moment(h, words, lastReplyAt)),
            ),
            priority === "high" && Badge(h, "bad", texts.support.tickets.high),
          );

      const todo = ({ domain, dueOn, id, status, title }: TodoView) =>
        h.li
          .key(id)
          .children(
            h.div
              .class("tick")
              .children(
                box({ _tag: "Todo", id, status }, title),
                h.div(
                  h.a.attr("href", StaffRoute.Todos.href({ search: { edit: id } })).children(title),
                  domain !== null && h.div.class("small").children(DomainLink(h, words, visit, domain)),
                ),
              ),
            dueOn !== null &&
              h.div(
                dueOn > words.today && h.span.class("faint small").children(format.day(dueOn)),
                dueOn === words.today && Badge(h, "warn", own.dueToday),
                dueOn < words.today && Badge(h, "bad", planning.todos.late),
              ),
          );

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

      const mention = ({ author, createdAt, id, place, text }: MentionView) => {
        const { href, kind, name } = about(place);
        return h.li
          .key(id)
          .children(
            h.div
              .class("tick")
              .children(
                box({ _tag: "Mention", id }, name),
                h.div(
                  h.a.attr("href", href).children(name),
                  h.div
                    .class("faint small")
                    .children(
                      kind,
                      " · ",
                      author ?? messages.vocabulary.actorKind.system,
                      " · ",
                      Moment(h, words, createdAt),
                    ),
                  h.p.class("lines small").children(text),
                ),
              ),
          );
      };

      return Loaded(
        h,
        words,
        AsyncResult.all({
          tickets: visit.sees("Tickets") ? h.queries.tickets : none,
          todos: h.queries.todos,
          mentions: h.queries.mentions,
        }),
        ({ mentions, tickets, todos }) => {
          const waiting = Array.take(tickets.entries, few);
          const toDo = Array.take(todos.entries, few);
          const [first, others] = Array.splitAt(mentions, few);
          return h.div
            .class("stack")
            .children(
              waiting.length + toDo.length + first.length === 0 && h.p(own.quiet),
              waiting.length > 0 &&
                h.section
                  .key("tickets")
                  .children(h.h3(own.tickets), h.ul.class("brief").children(...Array.map(waiting, ticket))),
              toDo.length > 0 &&
                h.section
                  .key("todos")
                  .children(h.h3(own.todos), h.ul.class("brief").children(...Array.map(toDo, todo))),
              first.length > 0 &&
                h.section
                  .key("mentions")
                  .children(
                    h.h3(own.mentions),
                    h.ul.class("brief").children(...Array.map(first, mention)),
                    others.length > 0 &&
                      Unfold(
                        h,
                        own.others(format.count(others.length)),
                        h.ul.class("brief").children(...Array.map(others, mention)),
                      ),
                  ),
              h.p
                .class("row")
                .children(
                  visit.session !== null &&
                    visit.sees("Tickets") &&
                    h.a
                      .attr(
                        "href",
                        StaffRoute.Tickets.href({ search: { status: "waiting", assigneeId: visit.session.id } }),
                      )
                      .children(own.allTickets),
                  h.a.attr("href", StaffRoute.Todos.href()).children(own.allTodos),
                ),
            );
        },
      );
    },
  })
  .pipe(
    Component.provide([ListOwnTickets.layer, ListTodos.layer, ListMentions.layer, MoveTodo.layer, HandleMention.layer]),
  );
