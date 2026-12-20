/**
 * What can be done at the control panel of a service. The panel may be slow or
 * not answer at all, so each part comes by itself, and the page is there
 * without them.
 */
import { Array, Option, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { minimumLength, NewPassword } from "#domain/Password";

import { commands, outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Machine } from "./Machine.ts";

class GetAbilities extends UiHttpApi.QueryService<GetAbilities>()("customer/GetAbilities", {
  ...outside,
  group: "services",
  endpoint: "abilities",
  staleTime: "5 minutes",
}) {}
class GetUsage extends UiHttpApi.QueryService<GetUsage>()("customer/GetUsage", {
  ...outside,
  group: "services",
  endpoint: "usage",
  staleTime: "5 minutes",
}) {}
class SignInToPanel extends UiHttpApi.CommandService<SignInToPanel>()("customer/SignInToPanel", {
  ...commands,
  group: "services",
  endpoint: "signIn",
  invalidates: () => [],
}) {}
class SetPanelPassword extends UiHttpApi.CommandService<SetPanelPassword>()("customer/SetPanelPassword", {
  ...commands,
  group: "services",
  endpoint: "setPassword",
  invalidates: () => [],
}) {}

const OpenButton = Action.make("OpenButton", ServiceId, {
  command: SignInToPanel,
  args: (id) => ({ params: { id } }),
});
const PasswordForm = Form.about("PasswordForm", ServiceId, {
  input: Schema.Struct({ password: NewPassword }),
  command: SetPanelPassword,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

const Usage = Html.component({
  name: "Usage",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { usage: { query: GetUsage, args: ({ props: { id } }) => ({ params: { id } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { panel: own } = texts.services;
    const size = (megabytes: number) => words.format.fileSize(megabytes * 2 ** 20);
    const used = (megabytes: number | null, limit: number | null) =>
      megabytes === null
        ? null
        : limit === null
          ? own.unlimited(size(megabytes))
          : own.of(size(megabytes), size(limit));
    return h.div.attr("aria-live", "polite").children(
      AsyncResult.match(h.queries.usage, {
        onInitial: () => h.p.class("loading").children(words.messages.common.loading),
        onFailure: () => h.p.class("faint").children(own.unknown),
        onSuccess: ({ value: { diskLimit, diskMegabytes, trafficLimit, trafficMegabytes } }) =>
          Facts(h, [
            [own.disk, used(diskMegabytes, diskLimit)],
            [own.traffic, used(trafficMegabytes, trafficLimit)],
          ]),
      }),
    );
  },
});

const Message = UiSchema.TaggedEnum({ SignedIn: { url: Schema.URL } });

export const Panel = Html.component({
  name: "Panel",
  props: Schema.Struct({
    id: ServiceId,
    /** What the service is called, where reinstalling its machine is asked for once more. */
    title: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { abilities: { query: GetAbilities, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: { SignedIn: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { panel: own } = texts.services;
      const { id, title } = h.props;
      const found = AsyncResult.value(h.queries.abilities);
      const hasNone = Option.exists(
        found,
        ({ actions, login, password, usage }) =>
          !(login || password || usage || Array.isReadonlyArrayNonEmpty(actions)),
      );
      if (hasNone) return h.section.attr("hidden", "");
      return h.section.class("stack").children(
        h.h2(own.title),
        Option.match(found, {
          onNone: () =>
            AsyncResult.isFailure(h.queries.abilities)
              ? h.p.class("faint").children(own.unreachable)
              : h.p.class("loading").attr("role", "status").children(words.messages.common.loading),
          onSome: ({ actions, login, password, usage }) =>
            h.div.class("stack").children(
              login &&
                OpenButton(h, {
                  props: { subject: id, label: own.open, look: "primary" },
                  onEmit: { Done: ({ result }) => Message.SignedIn({ url: result }) },
                }),
              usage && Usage(h, { props: { id } }),
              Array.isReadonlyArrayNonEmpty(actions) && Machine(h, { props: { id, title, actions } }),
              password &&
                h.details(
                  h.summary(own.changePassword),
                  PasswordForm(h, {
                    props: { success: own.passwordDone, subject: id, initial: { password: Redacted.make("") } },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.password(fields.cell("password"), {
                          label: own.password,
                          hint: own.passwordHint(words.format.number(minimumLength)),
                          autocomplete: "new-password",
                        }),
                        fields.submit(own.passwordSave),
                      );
                    },
                  }),
                ),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([GetAbilities.layer, GetUsage.layer, SignInToPanel.layer, SetPanelPassword.layer]));
