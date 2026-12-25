/** Somebody who gets into the account: what they may do there, how far and until when, and what they have done. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LimitFields, PermissionRows, RoleSelect } from "#components/Contact";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Log } from "#components/Log";
import { Missing } from "#components/Missing";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Facts, Moment, Pager } from "#components/Show";
import { ContactBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { includesAll } from "#domain/Access";
import { contactName, Members } from "#domain/Accounts";
import { AnsweredRequest, RightsForm, setOf } from "#domain/ContactRights";
import { ActivityId, ContactId } from "#domain/Ids";
import { activityText } from "#localization/ActivityText";
import { permissionsIn } from "#localization/Allowed";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetMembers, InviteAgain, RemoveContact } from "./MemberData.ts";
import { Requested } from "./Requested.ts";

const group = "account";

class EditMember extends UiHttpApi.CommandService<EditMember>()("customer/EditMember", {
  ...commands,
  group,
  endpoint: "editMember",
}) {}
class GrantRequest extends UiHttpApi.CommandService<GrantRequest>()("customer/GrantRequest", {
  ...commands,
  group,
  endpoint: "grantRequest",
}) {}
class DeclineRequest extends UiHttpApi.CommandService<DeclineRequest>()("customer/DeclineRequest", {
  ...commands,
  group,
  endpoint: "declineRequest",
}) {}
class EndGrants extends UiHttpApi.CommandService<EndGrants>()("customer/EndGrants", {
  ...commands,
  group,
  endpoint: "endGrants",
}) {}
class ReadDeeds extends UiHttpApi.QueryService<ReadDeeds>()("customer/ReadDeeds", {
  ...queries,
  group,
  endpoint: "memberDeeds",
}) {}

const RightsOf = Form.about("RightsOf", ContactId, {
  input: RightsForm,
  command: EditMember,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(RightsForm);

const about = (id: ContactId) => ({ params: { id } });
const RemoveButton = Action.make("RemoveButton", ContactId, {
  command: RemoveContact,
  args: about,
  backTo: () => CustomerRoute.Members.href(),
});
/** The request that the page shows, which is the one that its buttons answer. */
const Shown = Schema.Struct({ id: ContactId, ...AnsweredRequest.fields });
const GrantButton = Action.make("GrantButton", Shown, {
  command: GrantRequest,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});
const DeclineButton = Action.make("DeclineButton", Shown, {
  command: DeclineRequest,
  args: ({ id, ...query }) => ({ params: { id }, query }),
});
const EndButton = Action.make("EndButton", ContactId, { command: EndGrants, args: about });
const InviteButton = Action.make("InviteButton", ContactId, { command: InviteAgain, args: about });

/** What they have done in the account, the latest first. */
const Deeds = Html.component({
  name: "MemberDeeds",
  props: Schema.Struct({ id: ContactId, name: Schema.String, before: Schema.optional(ActivityId) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    deeds: {
      query: ReadDeeds,
      args: ({ props: { before, id } }) => ({ params: { id }, query: before === undefined ? {} : { before } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { before, id, name } = h.props;
      return Part(
        h,
        { title: texts.frame.history },
        Loaded(h, words, h.queries.deeds, (deeds) =>
          h.div.class("stack").children(
            Array.isReadonlyArrayNonEmpty(deeds.entries)
              ? Log(
                  h,
                  Array.map(deeds.entries, ({ activity, createdAt, id: key }) => ({
                    key,
                    when: words.format.instant(createdAt),
                    who: name,
                    what: activityText(words, activity),
                  })),
                )
              : h.p.class("faint").children(words.messages.common.nothing),
            Pager(h, words, before, nextOf(deeds), (search) => CustomerRoute.Member.href({ params: { id }, search })),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(ReadDeeds.layer));

const route = CustomerRoute.subset(["Member"]);

const One = Html.component({
  name: "OneMember",
  props: Schema.Struct({ route, members: Members }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, rights: limits, vocabulary } = messages;
      const { access, members: own } = texts.account;
      const { others, websites } = h.props.members;
      const { params, search } = h.props.route;
      const found = Option.getOrNull(Array.findFirst(others, ({ id }) => id === params.id));
      if (found === null) return Missing(h, {});
      const { email, grants, id, isChangeable, isTwoStep, joinedAt, lastLoginAt, request, rights, state } = found;
      const name = contactName(found);
      const held = visit.session?.permissions ?? [];
      const deeds = Deeds(h, { props: { id, name, before: search.before } });

      return Page(h, {
        props: { title: name },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: name === email ? undefined : email,
              actions: [
                isChangeable &&
                  (state === "invited" || state === "missed") &&
                  InviteButton(h, {
                    key: "invite",
                    props: { subject: id, object: name, label: own.inviteAgain, icon: "send", success: own.invited },
                  }),
                isChangeable &&
                  RemoveButton(h, {
                    key: "remove",
                    props: {
                      subject: id,
                      label: common.remove,
                      doubt: { question: own.question(name), consequence: own.consequence },
                    },
                  }),
              ],
            }),
            Figures(h, [
              [own.state, ContactBadge(h, words, state)],
              [own.joined, joinedAt === null ? null : format.day(format.dayOf(joinedAt))],
              [own.lastLogin, lastLoginAt === null ? null : Moment(h, words, lastLoginAt)],
              [limits.twoStep, joinedAt === null ? null : isTwoStep ? limits.on : limits.off],
              [limits.until, rights.until === null ? null : format.day(rights.until)],
            ]),
            request !== null &&
              Part(
                h,
                { title: access.asked },
                Requested(h, words, access, request),
                isChangeable &&
                  h.div.class("row").children(
                    includesAll(held, request.permissions) &&
                      GrantButton(h, {
                        key: "grant",
                        props: {
                          subject: { id, askedAt: request.askedAt },
                          object: name,
                          label: access.grant,
                          look: "main",
                        },
                      }),
                    DeclineButton(h, {
                      key: "decline",
                      props: { subject: { id, askedAt: request.askedAt }, label: access.decline },
                    }),
                  ),
              ),
            Array.isReadonlyArrayNonEmpty(grants) &&
              Part(
                h,
                {
                  title: access.temporary,
                  more: isChangeable && EndButton(h, { props: { subject: id, label: access.end } }),
                },
                Facts(
                  h,
                  Array.map(
                    grants,
                    ({ permission, until }) =>
                      [vocabulary.contactPermission[permission], limits.untilDay(format.instant(until))] as const,
                  ),
                ),
              ),
            isChangeable
              ? RightsOf(h, {
                  key: id,
                  props: { subject: id, initial: filled(rights), success: common.saved },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.beside(
                      h.div.class("form form-sheet").children(PermissionRows(h, words, fields, form.whole, held)),
                      h.aside
                        .class("stack stack-l")
                        .children(
                          h.div
                            .class("form form-sheet")
                            .children(
                              fields.group(
                                "limits",
                                { label: own.limits },
                                RoleSelect(words, fields, fields.cell("permissions"), held),
                                ...LimitFields(h, words, fields, form.whole, websites),
                              ),
                              fields.save(request === null ? "main" : "side"),
                            ),
                          deeds,
                        ),
                    );
                  },
                })
              : h.div.class("columns columns-l").children(
                  Part(
                    h,
                    { title: limits.permissions },
                    Facts(h, [
                      [limits.role, vocabulary.permissionSet[setOf(rights.permissions)]],
                      [limits.permissions, permissionsIn(words, rights.permissions)],
                      [limits.scope, rights.website ?? limits.whole],
                      [limits.needsSecondStep, rights.needsSecondStep ? limits.on : limits.off],
                    ]),
                  ),
                  deeds,
                ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      EditMember.layer,
      RemoveContact.layer,
      InviteAgain.layer,
      GrantRequest.layer,
      DeclineRequest.layer,
      EndGrants.layer,
    ]),
  );

export const Member = Html.component({
  name: "Member",
  props: Schema.Struct({ route }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { members: { query: GetMembers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(h, h.reads.words, h.queries.members, (members) =>
        One(h, { props: { route: h.props.route, members } }),
      ),
  })
  .pipe(Component.provide(GetMembers.layer));
