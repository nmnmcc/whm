/** Who gets into the account, what they may do there, how far and until when. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { RightsFields, undecided } from "#components/Contact";
import { Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Cut, Moment, Status } from "#components/Show";
import { ContactBadge } from "#components/Status";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { contactName, InviteForm, type Members as Found } from "#domain/Accounts";
import type { CalendarDate } from "#domain/CalendarDate";
import { setOf } from "#domain/ContactRights";
import { ContactId } from "#domain/Ids";
import { Language } from "#domain/Language";
import type { ContactState } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetMembers, InviteAgain, RemoveContact } from "./MemberData.ts";
import { StaffAccess } from "./StaffAccess.ts";

class InviteMember extends UiHttpApi.CommandService<InviteMember>()("customer/InviteMember", {
  ...commands,
  group: "account",
  endpoint: "inviteMember",
}) {}

/** Whoever is invited says the rest of themselves. Until then their mails are in the language of whoever invites them. */
const Invite = Form.about("Invite", Language, {
  input: InviteForm,
  command: InviteMember,
  args: (invited, language) => ({ payload: { ...invited, language } }),
  names: Struct.get("email"),
});

const about = (id: ContactId) => ({ params: { id } });
const Menu = More.make("Menu", ContactId, {
  invite: More.doing({ command: InviteAgain, args: about }),
  remove: More.doing({ command: RemoveContact, args: about }),
});

const Message = UiSchema.TaggedEnum({ Sent: {} });

const { Members: address } = Router.navigable(CustomerRoute);

/** One who gets in, whoever it is. */
interface Row {
  readonly key: string;
  readonly name: string;
  /** What else is known of them: their address, or when they were invited if their address is all there is. */
  readonly about: string;
  readonly role: string;
  readonly website: string | null;
  readonly isTwoStep: boolean | null;
  readonly lastLoginAt: Found["owner"]["lastLoginAt"];
  readonly until: CalendarDate | null;
  readonly state: ContactState;
  /** Whether they wait to be let do more. */
  readonly isAsking: boolean;
  /** What can be done about them, if that is for whoever looks. */
  readonly changeable: Found["others"][number] | null;
  readonly href: string | null;
}

const rowsOf = (
  { format, messages: { rights, vocabulary } }: Wording,
  added: (day: string) => string,
  { others, owner }: Found,
): ReadonlyArray<Row> => [
  {
    ...owner,
    key: "owner",
    about: owner.email,
    role: rights.owner,
    website: null,
    until: null,
    state: "member",
    isAsking: false,
    changeable: null,
    href: null,
  },
  ...Array.map(others, (member): Row => {
    const { createdAt, email, id, isChangeable, isTwoStep, joinedAt, lastLoginAt, name, state } = member;
    return {
      key: id,
      name: contactName(member),
      about: name === null ? added(format.day(format.dayOf(createdAt))) : email,
      role: vocabulary.permissionSet[setOf(member.rights.permissions)],
      website: member.rights.website,
      isTwoStep: joinedAt === null ? null : isTwoStep,
      lastLoginAt,
      until: member.rights.until,
      state,
      isAsking: member.request !== null,
      changeable: isChangeable ? member : null,
      href: CustomerRoute.Member.href({ params: { id } }),
    };
  }),
];

export const Members = Html.component({
  name: "Members",
  props: Schema.Struct({ route: CustomerRoute.subset(["Members"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { members: { query: GetMembers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, entrance, rights } = words.messages;
      const { members: own } = texts.account;
      const { before, do: doing } = h.props.route.search;
      const isInviting = doing === "invite";

      return Page(h, {
        props: { title: texts.titles.Members },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: CustomerRoute.Members.href({ search: { do: "invite" } }),
            }),
            Loaded(h, words, h.queries.members, (found) =>
              h.div.class("stack").children(
                Front(h, {
                  props: { title: isInviting ? own.add : null, name: "do" },
                  slots: {
                    form: isInviting
                      ? Invite(h, {
                          props: {
                            subject: words.language,
                            initial: { email: "", rights: undecided },
                            success: own.invited,
                          },
                          onEmit: { Sent: () => Message.Sent() },
                          view: (form) => {
                            const fields = Fields.of(h, words, form);
                            return fields.form(
                              fields.text(fields.cell("email"), {
                                label: entrance.signIn.email,
                                hint: own.lasts,
                                type: "email",
                              }),
                              RightsFields(h, words, fields, fields.cell("rights"), {
                                held: visit.session?.permissions ?? [],
                                websites: found.websites,
                              }),
                              fields.finish(own.send, CustomerRoute.Members.href()),
                            );
                          },
                        })
                      : null,
                  },
                }),
                Table(h, words, {
                  rows: rowsOf(words, own.added, found),
                  key: ({ key }) => key,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.member,
                      cell: ({ about: more, href, name }) =>
                        h.div(
                          href === null
                            ? h.strong.class("cut").attr("title", name).children(name)
                            : h.a.class("cut").attrs({ href, title: name }).children(name),
                          h.div.class("small faint").children(Cut(h, more)),
                        ),
                    },
                    { name: rights.role, cell: ({ role }) => role },
                    { name: rights.scope, cell: ({ website }) => Cut(h, website ?? rights.whole) },
                    {
                      name: rights.twoStep,
                      isShort: true,
                      cell: ({ isTwoStep }) => (isTwoStep === null ? "–" : isTwoStep ? rights.on : rights.off),
                    },
                    {
                      name: own.lastLogin,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? "–" : Moment(h, words, lastLoginAt)),
                    },
                    {
                      name: rights.until,
                      isShort: true,
                      cell: ({ until }) => (until === null ? "–" : words.format.day(until)),
                    },
                    {
                      name: own.state,
                      cell: ({ isAsking, state }) =>
                        isAsking ? Status(h, "warn", texts.account.access.asks) : ContactBadge(h, words, state),
                    },
                    {
                      name: null,
                      cell: ({ changeable, name }) =>
                        changeable !== null &&
                        Menu(h, {
                          key: changeable.id,
                          props: {
                            subject: changeable.id,
                            label: name,
                            entries: [
                              (changeable.state === "invited" || changeable.state === "missed") && {
                                name: "invite",
                                label: own.inviteAgain,
                                icon: "send",
                                success: own.invited,
                              },
                              {
                                name: "remove",
                                label: common.remove,
                                icon: "delete",
                                isBad: true,
                                doubt: { question: own.question(name), consequence: own.consequence },
                              },
                            ],
                          },
                        }),
                    },
                  ],
                }),
              ),
            ),
            StaffAccess(h, { props: before === undefined ? {} : { before } }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetMembers.layer, InviteMember.layer, InviteAgain.layer, RemoveContact.layer]));
