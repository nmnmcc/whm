/** What somebody can do who has shown their password or a code, and has lost what they show besides. */
import { Array, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Empty, Facts, Moment, Status } from "#components/Show";
import { Rows } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { Recovery } from "#domain/LettingIn";
import { GetRecovery } from "#entrance/Begun";
import { RecoveryCode } from "#entrance/RecoveryCode";
import { Waiting } from "#entrance/Waiting";
import { Whose } from "#entrance/Whose";

import { CustomerRoute } from "../../routes.ts";

const Message = UiSchema.TaggedEnum({ Entered: {} });

export const Recover = Html.component({
  name: "Recover",
  props: Schema.Struct({ route: CustomerRoute.subset(["Recover"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words },
  queries: { recovery: { query: GetRecovery, args: () => ({ params: { realm: "customer" } as const }) } },
})
  .make({
    init: () => null,
    update: {
      Entered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { words } = h.reads;
      const { common, entrance, rule } = words.messages;
      const { recover: own } = entrance;
      const { way, ...search } = h.props.route.search;

      const byDevice = ({ devices, waiting }: Recovery) =>
        Array.isReadonlyArrayNonEmpty(devices)
          ? h.div.class("stack").children(
              Waiting(h, { props: { realm: "customer", waiting }, onEmit: { Entered: () => Message.Entered() } }),
              h.h2(own.devices),
              Rows(h, words, {
                rows: devices,
                key: ({ device, seenAt }) => `${words.messages.device(device)} ${seenAt.epochMilliseconds}`,
                columns: [
                  { name: own.device, cell: ({ device }) => words.messages.device(device) },
                  { name: own.used, isNumber: true, cell: ({ seenAt }) => Moment(h, words, seenAt) },
                ],
              }),
            )
          : Empty(h, { text: own.nowhere });

      const byStaff = ({ secondStepsEndAt }: Recovery) =>
        h.div
          .class("stack")
          .children(
            Facts(h, [
              [own.state, secondStepsEndAt === null ? null : Status(h, "warn", own.agreed)],
              secondStepsEndAt === null ? [own.wait, own.aDay] : [own.ends, Moment(h, words, secondStepsEndAt)],
            ]),
            secondStepsEndAt === null &&
              LinkButton(h, { label: own.write, look: "main", href: CustomerRoute.NewTicket.href() }),
          );

      return Page(h, {
        props: { title: own.title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.recovery, (recovery) =>
              recovery === null
                ? h.div.class("stack").children(
                    h.p.class("notice notice-bad").children(rule.sign_in_expired),
                    LinkButton(h, {
                      label: common.signIn,
                      look: "main",
                      href: CustomerRoute.SignIn.href({ search }),
                    }),
                  )
                : h.div.class("stack").children(
                    Whose(h, { props: { realm: "customer", email: recovery.email } }),
                    Views(h, own.title, [
                      {
                        label: own.byDevice,
                        isCurrent: way === undefined,
                        href: CustomerRoute.Recover.href({ search }),
                      },
                      {
                        label: entrance.second.recoveryCode,
                        isCurrent: way === "code",
                        href: CustomerRoute.Recover.href({ search: { ...search, way: "code" } }),
                      },
                      {
                        label: own.byStaff,
                        isCurrent: way === "staff",
                        href: CustomerRoute.Recover.href({ search: { ...search, way: "staff" } }),
                      },
                    ]),
                    way === undefined
                      ? byDevice(recovery)
                      : way === "code"
                        ? RecoveryCode(h, {
                            props: { realm: "customer", back: null },
                            onEmit: { Entered: () => Message.Entered() },
                          })
                        : byStaff(recovery),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetRecovery.layer));
