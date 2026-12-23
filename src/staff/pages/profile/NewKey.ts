/** A new key for a program of an administrator. It is shown once, with a call that tries it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Redacted, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";
import { ApiKeyInput, ApiKeySecret } from "#domain/Staff";

import { addresses, commands } from "../../Client.ts";
import { permissionFields } from "../../Permissions.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class AddKey extends UiHttpApi.CommandService<AddKey>()("staff/AddKey", {
  ...commands,
  group: "staffSignIn",
  endpoint: "addKey",
}) {}

const AddForm = Form.make("AddForm", {
  input: ApiKeyInput,
  command: AddKey,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Added: { secret: ApiKeySecret } });

/** For how long a key can be made, by the texts that stand for it in the markup. */
const lifetimes = { "30": 30, "90": 90, "365": 365, null: null } as const;

/** A key that nobody thinks of any more ends by itself, unless whoever makes it wants something else. */
const blank = { description: "", permissions: [], networks: [], days: 90 } as const;

export const NewKey = Html.component({
  name: "NewKey",
  props: Schema.Struct({ route: StaffRoute.subset(["NewKey"]) }),
  /** The new key is a secret, which keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ fresh: Schema.NullOr(ApiKeySecret) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => ({ fresh: null }),
    update: { Added: (_, { secret }) => ({ fresh: secret }) },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { profile, titles } = texts;
      const { keys: own } = profile;

      const told = (key: string) => {
        const self = addressIn(visit.site, addresses.staffSelf.get());
        return h.section
          .class("notice notice-good stack")
          .attr("role", "status")
          .children(
            h.h2(own.fresh),
            h.p(own.freshHint),
            h.p(h.code(Copyable(h, { key: "key", props: { text: key } }))),
            h.p(own.trial),
            h.p(
              h.code(
                Copyable(h, { key: "call", props: { text: `curl --header "Authorization: Bearer ${key}" ${self}` } }),
              ),
            ),
            h.div(LinkButton(h, { label: own.kept, href: StaffRoute.OwnKeys.href() })),
          );
      };

      return Page(h, {
        props: { title: titles.NewKey },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            fresh === null
              ? AddForm(h, {
                  props: { success: null, subject: null, initial: blank },
                  onEmit: { Sent: ({ result }) => Message.Added({ secret: result }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const days = fields.cell("days");
                    const networks = fields.cell("networks");
                    return fields.sheet(
                      h.div.class("columns").children(
                        fields.text(fields.cell("description"), { label: own.description, hint: own.descriptionHint }),
                        fields.select(
                          { ...days, value: `${days.value}`, set: (chosen) => days.set(lifetimes[chosen]) },
                          {
                            label: own.days,
                            options: Array.map(Struct.keys(lifetimes), (value) => ({
                              value,
                              label: value === "null" ? own.forever : own.forDays(value),
                            })),
                          },
                        ),
                      ),
                      h.div.children(
                        permissionFields(h, words, fields, texts, fields.cell("permissions"), {
                          label: own.permissions,
                          may: visit.may,
                          everything: { label: own.asOwn, hint: own.asOwnHint },
                        }),
                      ),
                      Unfold(
                        h,
                        `${own.networks} · ${Array.isReadonlyArrayEmpty(networks.value) ? own.anywhere : words.format.list(networks.value)}`,
                        fields.lines(networks, { label: own.networks, hint: own.networksHint }),
                      ),
                      fields.finish(own.create, StaffRoute.OwnKeys.href()),
                    );
                  },
                })
              : told(Redacted.value(fresh.key)),
          ),
      });
    },
  })
  .pipe(Component.provide(AddKey.layer));
