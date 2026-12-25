/** Hands the account over: to which member, what follows from it, and the way back until that one has accepted. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { type Effect, Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Day, Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import { HandoverOffer, type HandoverView } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { NamedSet } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export class GetHandover extends UiHttpApi.QueryService<GetHandover>()("customer/GetHandover", {
  ...queries,
  group: "ownership",
  endpoint: "handover",
}) {}
class OfferAccount extends UiHttpApi.CommandService<OfferAccount>()("customer/OfferAccount", {
  ...commands,
  group: "ownership",
  endpoint: "offer",
}) {}
class WithdrawOffer extends UiHttpApi.CommandService<WithdrawOffer>()("customer/WithdrawOffer", {
  ...commands,
  group: "ownership",
  endpoint: "withdraw",
}) {}

const OfferForm = Form.make("OfferForm", {
  input: HandoverOffer,
  command: OfferAccount,
  args: (payload) => ({ payload }),
});
const WithdrawButton = Action.make("WithdrawOfferButton", Schema.Null, { command: WithdrawOffer, args: () => ({}) });

/** For how many days it is offered if nobody says otherwise. */
const usualDays = 7;

/** To whom the account is offered now, and how. */
export const heirOf = ({ members, offer }: HandoverView) =>
  Option.flatMap(Option.fromNullOr(offer), ({ contactId, ...terms }) =>
    Option.map(
      Array.findFirst(members, ({ id }) => id === contactId),
      (member) => ({ ...member, ...terms }),
    ),
  );

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const NewOwner = Html.component({
  name: "NewOwner",
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts },
  queries: { handover: { query: GetHandover, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($, saved) => $.emit(saved) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { members: inviting, owner: own } = texts.account;
      const { permissionSet } = words.messages.vocabulary;
      const back = CustomerRoute.Account.href();

      const consequences = (
        { movesMails, payMethods, unpaid }: HandoverView,
        heir: Option.Option<HandoverView["members"][number]>,
      ) => {
        const mails = movesMails ? Array.fromOption(heir) : [];
        const effects: ReadonlyArray<Effect> = [
          ...Array.map(mails, ({ email, isReachedThere, name }) => ({
            icon: "mail" as const,
            name: own.mails,
            end: isReachedThere ? email : name,
          })),
          ...Array.map(payMethods, (name) => ({ icon: "payment" as const, name, end: own.deleted })),
          ...Array.map(unpaid, ({ buyer, number }) => ({
            icon: "invoice" as const,
            name: own.invoice(number),
            end: buyer,
          })),
        ];
        return Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects);
      };

      return Loaded(h, words, h.queries.handover, (handover) => {
        const { members, owner } = handover;
        const heir = heirOf(handover);
        if (Option.isSome(heir)) {
          const { name, role, until } = heir.value;
          return h.div.class("stack").children(
            Facts(h, [
              [own.next, name],
              [own.role(owner), permissionSet[role]],
              [own.until, Day(h, words, until)],
            ]),
            consequences(handover, heir),
            Finish(
              h,
              words,
              back,
              WithdrawButton(h, {
                props: { subject: null, label: own.withdraw, look: "bad" },
                onEmit: { Done: () => Message.Saved() },
              }),
            ),
          );
        }
        if (!Array.isReadonlyArrayNonEmpty(members)) {
          const invite = CustomerRoute.Members.href({ search: { do: "invite" } });
          return h.div
            .class("stack")
            .children(
              h.p(own.nobody),
              Finish(h, words, back, LinkButton(h, { label: inviting.add, look: "main", href: invite })),
            );
        }
        return OfferForm(h, {
          props: {
            subject: null,
            initial: {
              contactId: members.length === 1 ? members[0].id : "",
              role: "everything",
              until: CalendarDate.addDays(words.today, usualDays),
            },
          },
          onEmit: { Sent: () => Message.Saved() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { contactId } = form.whole.value;
            return fields.form(
              fields.radios(fields.cell("contactId"), {
                label: own.next,
                options: Array.map(members, ({ email, id, isTwoStep, name }) => ({
                  value: id,
                  label: name,
                  about: `${email} · ${own.twoStep(isTwoStep)}`,
                })),
              }),
              h.div.class("form-pairs").children(
                h.div.class("stack").children(
                  fields.select(fields.cell("role"), {
                    label: own.role(owner),
                    options: Array.map(NamedSet.literals, (value) => ({ value, label: permissionSet[value] })),
                  }),
                  fields.day(fields.cell("until"), { label: own.until }),
                ),
              ),
              consequences(
                handover,
                Array.findFirst(members, ({ id }) => id === contactId),
              ),
              fields.finish(inviting.send, back),
            );
          },
        });
      });
    },
  })
  .pipe(Component.provide([GetHandover.layer, OfferAccount.layer, WithdrawOffer.layer]));
