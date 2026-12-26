/** What is entered about the mail of a service: mailboxes, forwards, and what becomes of mail to any other address. */
import { Array, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { Familiar } from "#domain/ForwardConsents";
import { ServiceId } from "#domain/Ids";
import { minimumLength } from "#domain/Password";
import { OwnServiceView } from "#domain/Services";
import { Mailbox, MailboxEdit, NewMailbox, SiteForward, Unmatched } from "#domain/SiteMail";
import { Email } from "#domain/Text";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { Visit } from "../../Visit.ts";
import { Asking } from "../domains/Awaited.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { titleOf } from "./Frame.ts";
import { SiteMailTag } from "./Queries.ts";
import { sizeOf } from "./Used.ts";

const changing = { ...commands, group: "services", invalidates: () => [SiteMailTag] } as const;

class AddMailbox extends UiHttpApi.CommandService<AddMailbox>()("customer/AddMailbox", {
  ...changing,
  endpoint: "addMailbox",
}) {}
class EditMailbox extends UiHttpApi.CommandService<EditMailbox>()("customer/EditMailbox", {
  ...changing,
  endpoint: "editMailbox",
}) {}
class RemoveMailbox extends UiHttpApi.CommandService<RemoveMailbox>()("customer/RemoveMailbox", {
  ...changing,
  endpoint: "removeMailbox",
}) {}
class ChangeForwards extends UiHttpApi.CommandService<ChangeForwards>()("customer/ChangeSiteForwards", {
  ...changing,
  endpoint: "changeForwards",
}) {}
class SetUnmatched extends UiHttpApi.CommandService<SetUnmatched>()("customer/SetUnmatched", {
  ...changing,
  endpoint: "setUnmatched",
}) {}

const OneMailbox = Schema.Struct({ id: ServiceId, mailbox: Schema.String });
/** The forwards in whose place the new ones come. All of them are for one address. */
const SameForwards = Schema.Struct({ id: ServiceId, replaced: Schema.Array(SiteForward) });

const AddForm = Form.about("MailboxForm", ServiceId, {
  input: NewMailbox,
  command: AddMailbox,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
const EditForm = Form.about("MailboxEditForm", OneMailbox, {
  input: MailboxEdit,
  command: EditMailbox,
  args: (payload, params) => ({ params, payload }),
  isOnceOnly: true,
});
const RemoveButton = Action.make("RemoveMailbox", OneMailbox, {
  command: RemoveMailbox,
  args: (params) => ({ params }),
});
const ForwardsForm = Form.about("SiteForwardForm", SameForwards, {
  input: Schema.Struct({
    mailbox: SiteForward.fields.mailbox,
    targets: Schema.Array(Email).check(Schema.isMinLength(1), Schema.isMaxLength(20), Schema.isUnique()),
  }),
  command: ChangeForwards,
  args: ({ mailbox, targets }, { id, replaced }) => ({
    params: { id },
    payload: { removed: replaced, added: Array.map(targets, (target) => ({ mailbox, target })) },
  }),
});
const RemoveForward = Action.make("RemoveSiteForward", SameForwards, {
  command: ChangeForwards,
  args: ({ id, replaced }) => ({ params: { id }, payload: { removed: replaced, added: [] } }),
});
const RestForm = Form.about("UnmatchedForm", ServiceId, {
  input: Unmatched,
  command: SetUnmatched,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Changed: {} });
/** Goes back to the page behind the form. */
const goesBack = {
  Changed: ($: { readonly props: { readonly service: OwnServiceView } }) =>
    going($.props.service, "mail").pipe(Command.asNoop),
};

/** A new mailbox, or one as it is. */
export const MailboxForm = Html.component({
  name: "MailboxFront",
  props: Schema.Struct({ service: OwnServiceView, mailbox: Schema.NullOr(Mailbox) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Changed: ($) => $.run(goesBack.Changed($)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { mail: own } = texts.services;
      const { mailbox, service } = h.props;
      const { id, space } = service;
      const back = hrefOf(service, "mail");
      const least = own.passwordHint(words.format.number(minimumLength));
      const left = space === null || space.limitMegabytes === null ? null : space.limitMegabytes - space.usedMegabytes;
      const quota = {
        label: own.quota,
        hint: left === null ? undefined : own.left(sizeOf(words, Math.max(left, 0))),
        unit: own.megabytes,
      };
      if (mailbox === null) {
        return AddForm(h, {
          props: {
            success: own.done,
            subject: id,
            initial: { name: "", password: Redacted.make(""), quotaMegabytes: null, tells: null },
          },
          onEmit: { Sent: () => Message.Changed() },
          view: (written) => {
            const fields = Fields.of(h, words, written);
            return fields.form(
              fields.text(fields.cell("name"), { label: own.address, unit: `@${titleOf(words, service)}` }),
              fields.password(fields.cell("password"), {
                label: own.password,
                hint: least,
                autocomplete: "new-password",
              }),
              fields.optionalInteger(fields.cell("quotaMegabytes"), { ...quota, none: own.usualQuota }),
              // Nobody is written to for somebody of whom it is not known whose address they have.
              !hasUnconfirmedAddress(visit) &&
                fields.optionalText(fields.cell("tells"), { label: own.tells, type: "email" }),
              fields.finish(own.save, back),
            );
          },
        });
      }
      const { address } = mailbox;
      return h.div.class("stack").children(
        EditForm(h, {
          key: address,
          props: {
            success: own.saved,
            subject: { id, mailbox: address },
            initial: {
              password: null,
              quotaMegabytes: mailbox.quotaMegabytes === null ? null : Math.round(mailbox.quotaMegabytes),
            },
          },
          onEmit: { Sent: () => Message.Changed() },
          view: (written) => {
            const fields = Fields.of(h, words, written);
            const password = fields.cell("password");
            return fields.form(
              fields.password(
                {
                  path: password.path,
                  value: password.value ?? Redacted.make(""),
                  set: (next) => password.set(Redacted.value(next) === "" ? null : next),
                },
                { label: own.newPassword, hint: least, autocomplete: "new-password" },
              ),
              fields.optionalInteger(fields.cell("quotaMegabytes"), { ...quota, none: own.noQuota }),
              fields.finish(words.messages.common.save, back),
            );
          },
        }),
        RemoveButton(h, {
          props: {
            subject: { id, mailbox: address },
            label: words.messages.common.remove,
            look: "bad",
            doubt: { question: own.removal(address), consequence: own.lost },
            success: own.removed,
          },
          onEmit: { Done: () => Message.Changed() },
        }),
      );
    },
  })
  .pipe(Component.provide([AddMailbox.layer, EditMailbox.layer, RemoveMailbox.layer]));

/** An address whose mail goes on to others, new or as it is. */
export const SiteForwardForm = Html.component({
  name: "SiteForwardFront",
  props: Schema.Struct({
    service: OwnServiceView,
    replaced: Schema.Array(SiteForward),
    familiar: Schema.NullOr(Familiar),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Changed: ($) => $.run(goesBack.Changed($)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { mail: own } = texts.services;
      const { forwarding } = texts.domains;
      const { familiar, replaced, service } = h.props;
      const [first] = replaced;
      const subject = { id: service.id, replaced };
      const host = titleOf(words, service);
      return h.div.class("stack").children(
        ForwardsForm(h, {
          key: first?.mailbox ?? "",
          props: {
            subject,
            initial: { mailbox: first?.mailbox ?? "", targets: Array.map(replaced, ({ target }) => target) },
            success: own.forwardSaved,
          },
          onEmit: { Sent: () => Message.Changed() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("mailbox"), { label: own.address, unit: `@${host}` }),
              fields.lines(fields.cell("targets"), {
                label: forwarding.targets,
                hint: forwarding.targetsHint,
                rows: 3,
              }),
              Asking(h, words, texts, { familiar, replaced, targets: form.whole.value.targets }),
              fields.finish(first === undefined ? common.add : common.save, hrefOf(service, "mail")),
            );
          },
        }),
        first !== undefined &&
          RemoveForward(h, {
            props: {
              subject,
              label: common.remove,
              look: "bad",
              doubt: { question: forwarding.removal(`${first.mailbox}@${host}`), consequence: forwarding.lost },
              success: own.forwardRemoved,
            },
            onEmit: { Done: () => Message.Changed() },
          }),
      );
    },
  })
  .pipe(Component.provide(ChangeForwards.layer));

/** What becomes of mail to an address that nobody has. */
export const UnmatchedForm = Html.component({
  name: "UnmatchedPart",
  props: Schema.Struct({
    id: ServiceId,
    unmatched: Schema.NullOr(Unmatched),
    /** The addresses of the mailboxes that can get it. */
    mailboxes: Schema.Array(Schema.String),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { unmatched: own } = texts.services.mail;
      const { id, mailboxes, unmatched } = h.props;
      const [first] = mailboxes;
      return h.div.class("stack").children(
        unmatched === null && h.p.class("faint").children(own.other),
        RestForm(h, {
          props: { subject: id, initial: unmatched ?? { _tag: "Refused" }, success: own.saved },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            const blank = {
              Refused: { _tag: "Refused" },
              Discarded: { _tag: "Discarded" },
              Kept: { _tag: "Kept", mailbox: first ?? "" },
            } as const;
            const ways = ["Refused", "Discarded", ...(first === undefined ? [] : (["Kept"] as const))] as const;
            return fields.form(
              h.div.class("columns columns-s").children(
                fields.select(
                  { path: "_tag", value: value._tag, set: (tag) => set(blank[tag]) },
                  { label: own.way, options: Array.map(ways, (way) => ({ value: way, label: own.ways[way] })) },
                ),
                value._tag === "Kept" &&
                  fields.select(
                    { path: "mailbox", value: value.mailbox, set: (mailbox) => set({ _tag: "Kept", mailbox }) },
                    {
                      label: own.mailbox,
                      options: Array.map(mailboxes, (address) => ({ value: address, label: address })),
                    },
                  ),
              ),
              fields.submit(words.messages.common.save, "side"),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide(SetUnmatched.layer));
