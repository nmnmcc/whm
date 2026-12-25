/** Takes the second step of signing in away from somebody who has lost it: at once if they have said their PIN, or a day later. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { UserId } from "#domain/Ids";
import { SecondStepsRemoval } from "#domain/LettingIn";
import { UserView } from "#domain/Users";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class RemoveSteps extends UiHttpApi.CommandService<RemoveSteps>()("staff/RemoveStepsOfUser", {
  ...commands,
  group: "users",
  endpoint: "removeSecondSteps",
}) {}

const EndForm = Form.about("EndStepsForm", UserId, {
  input: SecondStepsRemoval,
  command: RemoveSteps,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo: (id) => StaffRoute.User.href({ params: { id } }),
  isFleeting: true,
});

export const EndingSteps = Html.component({
  name: "EndingSteps",
  props: Schema.Struct({
    user: UserView.mapFields(({ email, hasPhonePin, id, passwordSince }) => ({
      email,
      hasPhonePin,
      id,
      passwordSince,
    })),
    /** In how many places they are signed in. */
    sessions: Schema.Int,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { access: own, people } = texts.customers;
      const { sessions, user } = h.props;
      const hasPin = visit.site.phonePin && user.hasPhonePin;
      const unheard = Redacted.make("");
      return EndForm(h, {
        props: {
          subject: user.id,
          initial: { pin: hasPin ? unheard : null, reason: "" },
        },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { path, set, value: pin } = fields.cell("pin");
          const check: Form.Cell<"pin" | "nothing", SecondStepsRemoval> = {
            path: `${path}-check`,
            value: pin === null ? "nothing" : "pin",
            set: (picked) => set(picked === "pin" ? unheard : null),
          };
          return fields.form(
            fields.radios(check, {
              label: own.check,
              options: [
                {
                  value: "pin",
                  label: people.pin.title,
                  end: hasPin ? own.atOnce : people.pin.isUnset,
                  isOff: !hasPin,
                },
                { value: "nothing", label: own.unchecked, end: own.aDayLater },
              ],
            }),
            pin !== null && fields.password({ path, set, value: pin }, { label: people.pin.said, autocomplete: "off" }),
            fields.text(fields.cell("reason"), { label: own.removalReason }),
            // Whoever has just chosen another password may have done so with somebody else's mailbox.
            Facts(h, [
              [own.passwordChanged, user.passwordSince === null ? null : Moment(h, words, user.passwordSince)],
            ]),
            Effects(h, words, [
              { icon: "mail", name: pin === null ? own.keepMail : texts.frame.consequences.mails, end: user.email },
              ...(sessions > 0
                ? [{ icon: "logout", name: own.signOuts, end: words.format.number(sessions) } as const]
                : []),
            ]),
            fields.finish(own.removeSteps, StaffRoute.User.href({ params: { id: user.id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(RemoveSteps.layer));
