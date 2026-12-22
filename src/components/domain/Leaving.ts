/** How a domain goes away for good: to another registrar of the United Kingdom, or altogether. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainAction } from "#domain/Activity";
import { DomainId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { RegistryTag } from "#domain/Zone";

import * as Action from "../Action.ts";
import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { told } from "../RegistrarClient.ts";
import { Words } from "../Words.ts";

class Release extends UiHttpApi.CommandService<Release>()("registrar/Release", { ...told, endpoint: "release" }) {}
class Remove extends UiHttpApi.CommandService<Remove>()("registrar/Remove", { ...told, endpoint: "remove" }) {}

const ReleaseForm = Form.about("ReleaseForm", DomainId, {
  input: Schema.Struct({ tag: RegistryTag }),
  command: Release,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});
const RemoveButton = Action.make("RemoveDomainButton", DomainId, {
  command: Remove,
  needs: "services.commands",
  args: (id) => ({ params: { id } }),
});

export const Leaving = Html.component({
  name: "DomainLeaving",
  props: Schema.Struct({ id: DomainId, name: HostName, actions: Schema.Array(DomainAction) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { actions, id, name } = h.props;
      const { release, removal } = words.messages.registry;
      const host = words.format.host(name);
      return h.div.class("stack stack-l").children(
        Array.contains(actions, "release") &&
          h.section.class("stack").children(
            h.h2(release.title),
            ReleaseForm(h, {
              props: { subject: id, initial: { tag: "" } },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  h.p(release.hint),
                  fields.text(fields.cell("tag"), { label: release.tag, hint: release.tagHint }),
                  fields.submit(release.send(host)),
                );
              },
            }),
          ),
        Array.contains(actions, "removal") &&
          h.section.class("stack").children(
            h.h2(removal.title),
            h.p(removal.hint),
            RemoveButton(h, {
              props: {
                subject: id,
                label: removal.remove,
                look: "bad",
                doubt: { question: removal.question(host), consequence: removal.consequence },
              },
            }),
          ),
      );
    },
  })
  .pipe(Component.provide([Release.layer, Remove.layer]));
