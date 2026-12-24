/** Of what of the network somebody hears by mail, and where programs ask for it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { contactName } from "#domain/Accounts";
import { FollowerInput, FollowingInput, NetworkNews } from "#domain/Following";
import { addressIn, type SiteView } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetFollowing extends UiHttpApi.QueryService<GetFollowing>()("customer/GetFollowing", {
  ...queries,
  group: "following",
  endpoint: "get",
}) {}
class ChooseFollowing extends UiHttpApi.CommandService<ChooseFollowing>()("customer/ChooseFollowing", {
  ...commands,
  group: "following",
  endpoint: "choose",
}) {}
class InviteFollower extends UiHttpApi.CommandService<InviteFollower>()("customer/InviteFollower", {
  ...commands,
  group: "news",
  endpoint: "follow",
}) {}

const FollowingForm = Form.make("FollowingForm", {
  input: FollowingInput,
  command: ChooseFollowing,
  args: (payload) => ({ payload }),
});
const FollowerForm = Form.make("FollowerForm", {
  input: FollowerInput,
  command: InviteFollower,
  args: (payload) => ({ payload }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Saved: {} });

/** Where calendars and feed readers ask by themselves. They are signed in nowhere, so everyone has to be let in. */
const Programs = <M>(h: Html.H<M>, texts: CustomerTexts, { language }: Wording, site: SiteView) => {
  const { follow: own } = texts.content.status;
  const query = { language };
  return (
    site.networkReaders === "everyone" &&
    h.section.class("stack").children(
      h.h3.class("field-label").children(own.addresses),
      Lines(h, own.addresses, [
        {
          key: "calendar",
          icon: "calendar",
          name: own.calendar,
          end: Copyable(h, {
            key: "calendar",
            props: { text: addressIn(site, addresses.content.maintenanceCalendar({ query })), isAlone: true },
          }),
        },
        {
          key: "feed",
          icon: "announce",
          name: own.feed,
          end: Copyable(h, {
            key: "feed",
            props: { text: addressIn(site, addresses.content.networkFeed({ query })), isAlone: true },
          }),
        },
      ]),
    )
  );
};

/** What the account hears of, and who of it. */
const Choices = Html.component({
  name: "FollowingChoices",
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { following: { query: GetFollowing, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Saved()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { status: own } = texts.content;
      const names: Readonly<Record<NetworkNews, string>> = {
        outage: vocabulary.issueKind.outage,
        maintenance: vocabulary.issueKind.maintenance,
        summary: own.summary,
      };
      return Loaded(h, words, h.queries.following, ({ news, people, servers }) =>
        FollowingForm(h, {
          props: {
            subject: null,
            initial: {
              servers: Array.flatMap(servers, ({ id, isFollowed }) => (isFollowed ? [id] : [])),
              news,
              readers: Array.flatMap(people, ({ id, isReader }) => (isReader ? [id] : [])),
            },
          },
          onEmit: { Sent: () => Message.Sent() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              Array.isReadonlyArrayNonEmpty(servers) &&
                fields.group(
                  "servers",
                  { label: own.servers },
                  ...Array.map(servers, ({ id, name }) => fields.member(fields.cell("servers"), id, { label: name })),
                ),
              fields.group(
                "news",
                { label: own.follow.news },
                ...Array.map(NetworkNews.literals, (one) =>
                  fields.member(fields.cell("news"), one, { label: names[one], isSwitch: true }),
                ),
              ),
              fields.group(
                "readers",
                { label: own.follow.readers },
                ...Array.map(people, (person) =>
                  fields.member(fields.cell("readers"), person.id, {
                    label: contactName(person),
                    about: person.name === null ? undefined : person.email,
                    isOff: person.isFixed,
                  }),
                ),
              ),
              Programs(h, texts, words, visit.site),
              fields.finish(common.save, CustomerRoute.Status.href()),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetFollowing.layer, ChooseFollowing.layer]));

export const Follow = Html.component({
  name: "Follow",
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Saved()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { language, messages } = words;
      const { follow: own } = texts.content.status;
      const { session, site } = visit;
      if (session !== null && mayAccess(session, "owner")) {
        return Choices(h, { onEmit: { Saved: () => Message.Sent() } });
      }
      return h.div.class("stack stack-l").children(
        session === null &&
          FollowerForm(h, {
            props: { success: null, subject: null, initial: { email: "", language } },
            view: (form) => {
              // It stays, as people read it again while they wait for the mail.
              if (form.submission._tag === "Done") {
                return h.p.class("notice notice-good").attr("role", "status").children(own.sent);
              }
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("email"), {
                  label: messages.entrance.signIn.email,
                  type: "email",
                  autocomplete: "email",
                }),
                fields.submit(own.subscribe),
              );
            },
          }),
        Programs(h, texts, words, site),
      );
    },
  })
  .pipe(Component.provide(InviteFollower.layer));
