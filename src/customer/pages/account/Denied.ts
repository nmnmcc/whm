/** A page that a member may not see: what they may do in the account, whose it is, and how they ask for more. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { missingFor, PermissionRequest, setOf } from "#domain/ContactRights";
import { ContactPermission, PermissionTime } from "#domain/Vocabulary";
import { permissionsIn } from "#localization/Allowed";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Requested } from "./Requested.ts";

const group = "account";

class GetRights extends UiHttpApi.QueryService<GetRights>()("customer/GetRights", {
  ...queries,
  group,
  endpoint: "rights",
}) {}
class RequestPermissions extends UiHttpApi.CommandService<RequestPermissions>()("customer/RequestPermissions", {
  ...commands,
  group,
  endpoint: "requestPermissions",
}) {}

const Asking = Form.about("Asking", ContactPermission, {
  input: PermissionRequest,
  command: RequestPermissions,
  args: (payload) => ({ payload }),
});

export const Denied = Html.component({
  name: "Denied",
  props: Schema.Struct({
    /** Of the page of the menu to which it belongs. */
    title: Schema.String,
    needed: ContactPermission,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { rights: { query: GetRights, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { rights: limits, vocabulary } = words.messages;
      const { access: own } = texts.account;
      const { session } = visit;
      const { needed, title } = h.props;
      return LoadedPage(h, words, h.queries.rights, ({ owner, request, rights }) => {
        const missing = session === null ? [] : missingFor(session);
        const isAsked = request !== null && Array.contains(request.permissions, needed);
        return Page(h, {
          props: { title },
          view: (page) =>
            h.section.class("stack").children(
              Head(h, { title: page.title(h.h1), state: Status(h, "bad", own.denied) }),
              Figures(h, [
                [own.account, session?.name ?? null],
                [limits.role, rights === null ? limits.owner : vocabulary.permissionSet[setOf(rights.permissions)]],
                [limits.scope, rights?.website ?? null],
                [limits.permissions, permissionsIn(words, session?.permissions ?? [])],
                [limits.owner, owner],
              ]),
              request !== null &&
                Part(h, { title: own.asked, more: Status(h, "warn", own.waits) }, Requested(h, words, own, request)),
              Array.contains(missing, needed) &&
                !isAsked &&
                Asking(h, {
                  key: needed,
                  props: {
                    subject: needed,
                    initial: { permissions: [needed], time: "day", note: "" },
                    success: own.waits,
                  },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const wanted = fields.cell("permissions");
                    return fields.form(
                      fields.group(
                        "request",
                        { label: own.request },
                        h.div.class("form-pairs").children(
                          h.div.class("stack").children(
                            fields.select<ContactPermission>(
                              {
                                path: wanted.path,
                                value: wanted.value[0] ?? needed,
                                set: (permission) => wanted.set([permission]),
                              },
                              {
                                label: limits.permissions,
                                options: Array.map(missing, (value) => ({
                                  value,
                                  label: vocabulary.contactPermission[value],
                                })),
                              },
                            ),
                            fields.select(fields.cell("time"), {
                              label: own.time,
                              options: Array.map(PermissionTime.literals, (value) => ({
                                value,
                                label: vocabulary.permissionTime[value],
                              })),
                            }),
                          ),
                        ),
                        fields.area(fields.cell("note"), { label: own.note, rows: 2 }),
                        fields.submit(own.ask),
                      ),
                    );
                  },
                }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetRights.layer, RequestPermissions.layer]));
