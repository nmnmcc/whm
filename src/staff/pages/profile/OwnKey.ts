/** A key of an administrator, and the form that puts another one into its place. */
import { Array, DateTime, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ApiKeyId } from "#domain/Ids";
import { ApiKeySecret, KeyReplacement } from "#domain/Staff";

import { commands } from "../../Client.ts";
import { keyIn, KeyRecord, usesOf } from "../../Keys.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { FreshKey } from "./FreshKey.ts";
import { group, ListOwnKeys } from "./Keys.ts";

class RemoveKey extends UiHttpApi.CommandService<RemoveKey>()("staff/RemoveOwnKey", {
  ...commands,
  group,
  endpoint: "removeKey",
}) {}
class ReplaceKey extends UiHttpApi.CommandService<ReplaceKey>()("staff/ReplaceKey", {
  ...commands,
  group,
  endpoint: "replaceKey",
}) {}

const Menu = More.make("KeyMenu", ApiKeyId, {
  remove: More.doing({
    command: RemoveKey,
    args: (id: ApiKeyId) => ({ params: { id } }),
    backTo: () => StaffRoute.OwnKeys.href(),
  }),
});

/** The days as the form has them, which stand for them in the markup. */
const spans = { "7": 7, "30": 30, "1": 1, "0": 0 } as const;

const ReplaceForm = Form.about("ReplaceForm", ApiKeyId, {
  input: KeyReplacement,
  command: ReplaceKey,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

const { OwnKey: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Replaced: { secret: ApiKeySecret }, Kept: {} });

export const OwnKey = Html.component({
  name: "OwnKey",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnKey"]) }),
  /** The new key is a secret, which keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ fresh: Schema.NullOr(ApiKeySecret) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { keys: { query: ListOwnKeys, args: () => ({}) } },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Replaced: (_, { secret }) => ({ fresh: secret }),
      Kept: ($) =>
        $.model.fresh === null
          ? $.model
          : $.set({ fresh: null }).run(address.push({ params: { id: $.model.fresh.id } }).pipe(Command.asNoop)),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { keys: own } = texts.profile;
      const { format, messages } = words;
      const { params, search } = h.props.route;
      const { id } = params;

      return LoadedPage(h, words, keyIn(h.queries.keys, id), (key) => {
        const { description, expiresAt, isReplaced } = key;

        const replacing = ReplaceForm(h, {
          props: { subject: id, initial: { days: 7 }, success: null },
          onEmit: { Sent: ({ result }) => Message.Replaced({ secret: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const days = fields.cell("days");
            /** Until when it works on, which is never longer than it would have. */
            const until = (some: number) => {
              const end = DateTime.add(words.openedAt, { days: some });
              return format.day(format.dayOf(expiresAt === null ? end : DateTime.min(end, expiresAt)));
            };
            return fields.form(
              fields.select(
                { ...days, value: `${days.value}`, set: (chosen) => days.set(spans[chosen]) },
                {
                  label: own.former,
                  options: Array.map(["7", "30", "1", "0"] as const, (value) => ({
                    value,
                    label: value === "0" ? own.atOnce : own.lasts(format.days(spans[value]), until(spans[value])),
                  })),
                },
              ),
              fields.finish(own.replace, StaffRoute.OwnKey.href({ params })),
            );
          },
        });

        return Page(h, {
          props: { title: description },
          view: (page) =>
            h.div.children(
              KeyRecord(h, words, texts, key, {
                title: page.title(h.h1),
                hasOwner: false,
                actions: [
                  !isReplaced &&
                    Opening(h, {
                      props: {
                        label: own.replace,
                        href: StaffRoute.OwnKey.href({ params, search: { form: "replace" } }),
                        look: "side",
                      },
                    }),
                  Menu(h, {
                    props: {
                      subject: id,
                      entries: More.possible([
                        visit.sees("Activities") && { label: own.uses, icon: "schedule", href: usesOf(key) },
                        {
                          name: "remove",
                          label: messages.common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: own.question(description), consequence: own.consequence },
                        },
                      ]),
                    },
                  }),
                ],
              }),
              Front(h, {
                props: { title: search.form === undefined ? null : own.replacing(description), name: "form" },
                slots: {
                  form:
                    search.form === undefined
                      ? null
                      : fresh === null
                        ? replacing
                        : FreshKey(h, {
                            props: { secret: fresh, isInFront: true },
                            onEmit: { Kept: () => Message.Kept() },
                          }),
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ListOwnKeys.layer, RemoveKey.layer, ReplaceKey.layer]));
