/**
 * Lets a colleague in who has lost the second step. They say the number on the
 * phone that their browser shows, and a wrong one refuses it. Without a browser
 * that waits, their second step can still be taken away.
 */
import { Array, Number, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Countdown } from "#components/Countdown";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Empty, Moment, Status } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { AdminId, LetInId } from "#domain/Ids";
import { type ColleagueLetIn, LetInNumber } from "#domain/LettingIn";
import { noNumber } from "#domain/Problem";
import type { AdminView } from "#domain/Staff";

import { commands, outside } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListAdmins } from "./Parts.ts";

const group = "admins";

/** A browser waits for some minutes only, and whoever is on the phone does not want to press anything to see it. */
class ListLetIns extends UiHttpApi.QueryService<ListLetIns>()("staff/ListLetIns", {
  ...outside,
  group,
  endpoint: "letIns",
  refetchInterval: "5 seconds",
}) {}

class AnswerLetIn extends UiHttpApi.CommandService<AnswerLetIn>()("staff/AnswerLetIn", {
  ...commands,
  group,
  endpoint: "letIn",
}) {}

const Subject = Schema.Struct({ id: AdminId, request: LetInId });

const NumberForm = Form.about("LetInForm", Subject, {
  input: Schema.Struct({ number: LetInNumber }),
  command: AnswerLetIn,
  args: (payload, params) => ({ params, payload }),
  isFleeting: true,
});
const RefuseButton = Action.make("RefuseLetIn", Subject, {
  command: AnswerLetIn,
  args: (params) => ({ params, payload: { number: null } }),
});

class RemoveSteps extends UiHttpApi.CommandService<RemoveSteps>()("staff/RemoveStepsOfAdmin", {
  ...commands,
  group,
  endpoint: "removeSecondSteps",
}) {}

const RemoveStepsButton = Action.make("RemoveStepsButton", AdminId, {
  command: RemoveSteps,
  args: (admin) => ({ params: { id: admin } }),
});

const Message = UiSchema.TaggedEnum({ Answered: { isLetIn: Schema.Boolean } });

export const LettingIn = Html.component({
  name: "LettingIn",
  props: Schema.Struct({ route: StaffRoute.subset(["LettingIn"]) }),
  model: Schema.Struct({
    /** Whether the last one was let in, once it was answered here. */
    isLetIn: Schema.NullOr(Schema.Boolean),
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    admins: { query: ListAdmins, args: () => ({}) },
    waiting: { query: ListLetIns, args: ({ props: { route } }) => ({ params: route.params }) },
  },
})
  .make({
    init: () => ({ isLetIn: null }),
    update: { Answered: (_, { isLetIn }) => ({ isLetIn }) },
    view: (h, { isLetIn }) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { recover } = messages.entrance;
      const { letIn: own, ...admins } = texts.setup.admins;
      const { id } = h.props.route.params;
      const profile = StaffRoute.Admins.href({ search: { edit: id } });

      /** What helps without a number as well, and so without any proof but the voice of the colleague. */
      const removing = ({ isTwoStep, name }: typeof AdminView.Type) =>
        isTwoStep &&
        h.div
          .key("removing")
          .class("row")
          .children(
            RemoveStepsButton(h, {
              props: {
                subject: id,
                label: own.remove,
                look: "text",
                doubt: { question: own.question(name), consequence: own.consequence },
                success: own.removed,
              },
            }),
          );

      const asking = (admin: typeof AdminView.Type, one: ColleagueLetIn) => {
        const { before } = one;
        const subject = { id, request: one.id };
        const compared = Array.make(
          {
            name: own.time,
            now: Moment(h, words, one.createdAt),
            before: before === null ? null : Moment(h, words, before.createdAt),
          },
          {
            name: recover.device,
            now: messages.device(one.device),
            before: before === null ? null : messages.device(before.device),
          },
          { name: recover.network, now: h.code(one.ip), before: before === null ? null : h.code(before.ip) },
        );
        return h.div
          .key(one.id)
          .class("stack stack-l")
          .children(
            Figures(h, [
              [own.colleague, h.a.attr("href", profile).children(admin.name)],
              [admins.role, admin.role],
              [recover.asked, Moment(h, words, one.createdAt)],
              [
                messages.entrance.code.valid,
                Countdown(h, {
                  props: { until: one.expiresAt },
                  view: ({ seconds }) =>
                    h.span
                      .attr("role", "timer")
                      .children(seconds !== null && messages.entrance.code.left(format.countdown(seconds))),
                }),
              ],
            ]),
            h.section.class("stack").children(
              NumberForm(h, {
                props: { subject, initial: { number: noNumber }, success: null },
                onEmit: { Sent: ({ result }) => Message.Answered({ isLetIn: result.isLetIn }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const { path, set, value } = fields.cell("number");
                  return fields.form(
                    h.div.class("numbers-said").children(
                      fields.segments(
                        {
                          path,
                          value: `${value}`,
                          set: (key) => set(Option.getOrElse(Number.parse(key), () => noNumber)),
                        },
                        {
                          label: recover.choose,
                          options: Array.map(one.numbers, (number) => ({ value: `${number}`, label: `${number}` })),
                        },
                      ),
                    ),
                    Effects(h, words, [
                      { icon: "key", name: own.stepsEnd, end: format.number(one.secondSteps) },
                      { icon: "logout", name: own.sessionsEnd, end: format.number(one.sessions) },
                      { icon: "mail", name: own.mail, end: admin.email },
                    ]),
                    h.div.class("row").children(
                      fields.submit(own.action),
                      RefuseButton(h, {
                        props: { subject, label: recover.refuse },
                        onEmit: { Done: ({ result }) => Message.Answered({ isLetIn: result.isLetIn }) },
                      }),
                    ),
                  );
                },
              }),
              removing(admin),
            ),
            Part(
              h,
              { title: recover.request },
              Rows(h, words, {
                rows: compared,
                key: ({ name }) => name,
                columns: [
                  { name: null, cell: ({ name }) => name },
                  { name: own.before, cell: (row) => row.before ?? "–" },
                  // On a narrow screen the last one stands beside the name.
                  { name: own.now, cell: ({ now }) => now },
                ],
              }),
            ),
          );
      };

      return LoadedPage(
        h,
        words,
        AsyncResult.all({ admins: h.queries.admins, waiting: h.queries.waiting }),
        (known) => {
          const found = Array.findFirst(known.admins, (admin) => admin.id === id);
          return Page(h, {
            props: { title: own.title(Option.match(found, { onNone: () => "", onSome: ({ name }) => name })) },
            view: (page) =>
              h.article.class("stack stack-l").children(
                Head(h, {
                  title: page.title(h.h1),
                  state: Array.isReadonlyArrayNonEmpty(known.waiting) && Status(h, "warn", recover.waits),
                }),
                isLetIn !== null &&
                  h.p
                    .class("notice", isLetIn ? "notice-good" : "notice-warn")
                    .attr("role", "status")
                    .children(isLetIn ? own.done : recover.refused),
                pipe(
                  Option.all({ admin: found, one: Array.head(known.waiting) }),
                  Option.match({
                    onSome: ({ admin, one }) => asking(admin, one),
                    onNone: () =>
                      h.div
                        .class("stack")
                        .children(
                          isLetIn !== true && Empty(h, { text: own.nobody }),
                          LinkButton(h, { label: admins.edit, href: profile }),
                          Option.match(found, { onNone: () => false, onSome: removing }),
                        ),
                  }),
                ),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([ListAdmins.layer, ListLetIns.layer, AnswerLetIn.layer, RemoveSteps.layer]));
