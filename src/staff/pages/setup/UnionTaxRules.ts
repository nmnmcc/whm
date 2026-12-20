/** Adds the rules for the member states of the European Union, with the rates that they publish, in one go. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { UnionRules } from "#domain/TaxRules";
import { countries } from "#localization/Names";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetUnionRules } from "./Parts.ts";

class AddUnion extends UiHttpApi.CommandService<AddUnion>()("staff/AddUnionTaxRules", {
  ...commands,
  group: "setup",
  endpoint: "addUnionTaxRules",
}) {}

const AddForm = Form.make("AddForm", { input: UnionRules, command: AddUnion, args: (payload) => ({ payload }) });

const { TaxRules: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: {} });

export const UnionTaxRules = Html.component({
  name: "UnionTaxRules",
  props: Schema.Struct({ route: StaffRoute.subset(["UnionTaxRules"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { proposal: { query: GetUnionRules, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const { format } = words;
      const own = setup.taxRules;
      return Page(h, {
        props: { title: titles.UnionTaxRules },
        view: (page) =>
          h.section.class("stack stack-l narrow").children(
            Head(h, { title: page.title(h.h1) }),
            h.p(own.unionIntro),
            h.p(own.unionAreas),
            Loaded(h, words, h.queries.proposal, ({ countries: missing, name }) =>
              Array.isReadonlyArrayNonEmpty(missing)
                ? h.div.class("stack").children(
                    h.p(own.unionMissing(format.list(Array.map(countries(format, missing), Struct.get("label"))))),
                    AddForm(h, {
                      props: { subject: null, initial: { name } },
                      onEmit: { Sent: () => Message.Added() },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(
                          fields.translated(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
                          fields.finish(own.unionAdd, StaffRoute.TaxRules.href()),
                        );
                      },
                    }),
                  )
                : h.p.class("notice notice-good").children(Icon(h, "check_circle"), h.span(own.unionComplete)),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetUnionRules.layer, AddUnion.layer]));
