/**
 * What somebody of the staff can do who cannot sign in. Whoever has shown the
 * password and has lost the second step is let in by a colleague, and whoever
 * has forgotten the password has a link sent, unless the operator has none
 * sent.
 */
import { Array, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Moment } from "#components/Show";
import { Rows } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { ResetRequest } from "#domain/Credentials";
import type { Recovery } from "#domain/LettingIn";
import { GetRecovery } from "#entrance/Begun";
import { RecoveryCode } from "#entrance/RecoveryCode";
import { Waiting } from "#entrance/Waiting";
import { Whose } from "#entrance/Whose";

import { StaffRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

class AskForReset extends UiHttpApi.CommandService<AskForReset>()("staff/AskForReset", {
  ...shared,
  group: "entrance",
  endpoint: "requestReset",
}) {}

const AddressForm = Form.make("AddressForm", {
  input: ResetRequest,
  command: AskForReset,
  args: (payload) => ({ params: { realm: "staff" } as const, payload }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Entered: {} });
const realm = "staff" as const;

export const Recover = Html.component({
  name: "Recover",
  props: Schema.Struct({ route: StaffRoute.subset(["Recover"]) }),
  model: Schema.Null,
  message: Message,
  reads: { visit: Visit, words: Words },
  queries: { recovery: { query: GetRecovery, args: () => ({ params: { realm } }) } },
})
  .make({
    init: () => null,
    update: {
      Entered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, StaffRoute.Queue.href()) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { visit, words } = h.reads;
      const { common, entrance, rule } = words.messages;
      const { forgotten, recover: own, second, signIn } = entrance;
      const { way, ...search } = h.props.route.search;

      const byLink = (email: string) =>
        visit.site.staffReset
          ? AddressForm(h, {
              props: { success: null, subject: null, initial: { email } },
              view: (form) => {
                // It stays, as people read it again while they wait for the mail.
                if (form.submission._tag === "Done") {
                  return h.p.class("notice notice-good").attr("role", "status").children(forgotten.sent);
                }
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.text(fields.cell("email"), { label: signIn.email, type: "email", autocomplete: "username" }),
                  fields.submit(forgotten.send),
                );
              },
            })
          : h.p(rule.reset_closed);

      const byColleague = ({ colleagues, email, waiting }: Recovery) =>
        h.div.class("stack stack-l").children(
          Waiting(h, { props: { realm, waiting }, onEmit: { Entered: () => Message.Entered() } }),
          h.div.class("stack").children(
            h.h2(own.colleagues),
            Array.isReadonlyArrayNonEmpty(colleagues)
              ? Rows(h, words, {
                  rows: colleagues,
                  key: ({ name, seenAt }) => `${name} ${seenAt.epochMilliseconds}`,
                  columns: [
                    { name: own.colleague, cell: ({ name }) => name },
                    { name: own.used, isNumber: true, cell: ({ seenAt }) => Moment(h, words, seenAt) },
                  ],
                })
              : h.p(own.alone),
          ),
          // Whoever runs the server has more than any colleague, and needs none.
          h.div
            .class("stack")
            .children(h.h2(own.command), h.pre.class("card").children(`node src/main.ts recover ${email}`)),
        );

      const found = h.queries.recovery;
      const hasBegun = Option.exists(AsyncResult.value(found), Predicate.isNotNull);
      return Page(h, {
        props: { title: hasBegun ? own.title : forgotten.title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, found, (recovery) => {
              if (recovery === null) return byLink("");
              const at = (next: typeof way) =>
                StaffRoute.Recover.href({ search: next === undefined ? search : { ...search, way: next } });
              const view = (label: string, next: typeof way) => ({ label, isCurrent: way === next, href: at(next) });
              return h.div
                .class("stack")
                .children(
                  Whose(h, { props: { realm, email: recovery.email } }),
                  Views(h, own.title, [
                    view(own.byColleague, undefined),
                    ...(visit.site.staffReset ? [view(own.byLink, "link")] : []),
                    view(second.recoveryCode, "code"),
                  ]),
                  way === "link"
                    ? byLink(recovery.email)
                    : way === "code"
                      ? RecoveryCode(h, { props: { realm, back: null }, onEmit: { Entered: () => Message.Entered() } })
                      : byColleague(recovery),
                );
            }),
            h.p(h.a.attr("href", StaffRoute.SignIn.href({ search })).children(common.signIn)),
          ),
      });
    },
  })
  .pipe(Component.provide([AskForReset.layer, GetRecovery.layer]));
