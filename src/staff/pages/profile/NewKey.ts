/** A new key for a program of an administrator. It is shown once, with a call that tries it. */
import { Array, pipe, Schema, String, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { Permission } from "#domain/Permission";
import { ApiKeyInput, ApiKeySecret } from "#domain/Staff";

import { commands } from "../../Client.ts";
import { permissionFields } from "../../Permissions.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { FreshKey } from "./FreshKey.ts";
import { group } from "./Keys.ts";

class AddKey extends UiHttpApi.CommandService<AddKey>()("staff/AddKey", { ...commands, group, endpoint: "addKey" }) {}

const AddForm = Form.make("AddForm", {
  input: ApiKeyInput,
  command: AddKey,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

const { OwnKey: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { secret: ApiKeySecret }, Kept: {} });

/** For how long a key can be made, by the texts that stand for it in the markup. */
const lifetimes = { "30": 30, "90": 90, "365": 365, null: null } as const;

/** A key that nobody thinks of any more ends by itself, unless whoever makes it wants something else. */
const blank = { description: "", permissions: [], networks: [], days: 90 } as const;

const reports = Array.filter(Permission.literals, String.startsWith("reports."));

/** What programs need for what keys are often made for. None of them changes anything. */
const templates = {
  accounting: ["customers", "billing", "catalog", ...reports],
  prices: ["catalog"],
  monitoring: ["services", "settings", "logs"],
  tickets: ["support"],
} as const satisfies Record<string, ReadonlyArray<Permission>>;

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
    update: {
      Added: (_, { secret }) => ({ fresh: secret }),
      Kept: ($) =>
        $.model.fresh === null
          ? $.model
          : $.run(address.push({ params: { id: $.model.fresh.id } }).pipe(Command.asNoop)),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { profile, titles } = texts;
      const { keys: own } = profile;

      const form = AddForm(h, {
        props: { success: null, subject: null, initial: blank },
        onEmit: { Sent: ({ result }) => Message.Added({ secret: result }) },
        view: (sent) => {
          const fields = Fields.of(h, words, sent);
          const days = fields.cell("days");
          return fields.sheet(
            h.div.class("columns columns-l").children(
              h.div.class("stack").children(
                fields.text(fields.cell("description"), { label: own.description }),
                fields.select(
                  { ...days, value: `${days.value}`, set: (chosen) => days.set(lifetimes[chosen]) },
                  {
                    label: own.days,
                    options: Array.map(Struct.keys(lifetimes), (value) => ({
                      value,
                      label: value === "null" ? own.endless : own.forDays(value),
                    })),
                  },
                ),
              ),
              fields.lines(fields.cell("networks"), { label: own.networks, hint: own.networksHint }),
            ),
            h.div.children(
              permissionFields(h, words, fields, texts, fields.cell("permissions"), {
                label: own.permissions,
                may: visit.may,
                everything: own.asOwner,
                templates: pipe(
                  Struct.keys(templates),
                  Array.map((name) => ({ label: own.templates[name], grants: templates[name] })),
                ),
              }),
            ),
            fields.finish(own.create, StaffRoute.OwnKeys.href()),
          );
        },
      });

      return Page(h, {
        props: { title: titles.NewKey },
        view: (page) =>
          h.section
            .class("stack stack-l")
            .children(
              Head(h, { title: page.title(h.h1) }),
              fresh === null
                ? form
                : FreshKey(h, { props: { secret: fresh, isInFront: false }, onEmit: { Kept: () => Message.Kept() } }),
            ),
      });
    },
  })
  .pipe(Component.provide(AddKey.layer));
