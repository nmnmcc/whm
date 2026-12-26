/** Who is kept out, by where they come from or where they get their mail, from what, and how often that has happened. */
import { Array, Predicate, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Breaking, Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { BlockView } from "#domain/Blocks";
import { BlockId, TrustedNetworkId } from "#domain/Ids";
import { writtenAs } from "#domain/Network";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { BlockForms } from "./BlockForms.ts";
import { subjectName } from "./BlockNames.ts";
import { BlockTrial } from "./BlockTrial.ts";
import { GetSettings } from "./Parts.ts";
import { saying } from "./SectionForm.ts";

const group = "setup";

class ListBlocks extends UiHttpApi.QueryService<ListBlocks>()("staff/ListBlocks", {
  ...queries,
  group,
  endpoint: "blocks",
}) {}
class ListTrusted extends UiHttpApi.QueryService<ListTrusted>()("staff/ListTrustedNetworks", {
  ...queries,
  group,
  endpoint: "trustedNetworks",
}) {}
class RemoveBlock extends UiHttpApi.CommandService<RemoveBlock>()("staff/RemoveBlock", {
  ...commands,
  group,
  endpoint: "removeBlock",
}) {}
class DistrustNetwork extends UiHttpApi.CommandService<DistrustNetwork>()("staff/DistrustNetwork", {
  ...commands,
  group,
  endpoint: "removeTrustedNetwork",
}) {}

const Menu = More.make("Menu", BlockId, {
  remove: More.doing({ command: RemoveBlock, needs: "settings.delete", args: (id: BlockId) => ({ params: { id } }) }),
});
const DistrustButton = Action.make("DistrustButton", TrustedNetworkId, {
  command: DistrustNetwork,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

export const Blocks = Html.component({
  name: "Blocks",
  props: Schema.Struct({ route: StaffRoute.subset(["Blocks"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    blocks: { query: ListBlocks, args: () => ({}) },
    trusted: { query: ListTrusted, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.blocks;
      const { format, messages } = words;
      const { common } = messages;
      const said = saying(texts);
      const { search } = h.props.route;
      const add = { label: own.add, href: StaffRoute.Blocks.href({ search: { edit: "new" } }) };

      const list = (blocks: ReadonlyArray<BlockView>) => {
        const ofKind = (kind: BlockView["subject"]["_tag"]) =>
          Array.filter(blocks, ({ subject }) => subject._tag === kind);
        const shown = search.of === undefined ? blocks : ofKind(search.of);
        const view = (label: string, of: typeof search.of, some: ReadonlyArray<BlockView>) => ({
          label,
          count: format.number(some.length),
          href: StaffRoute.Blocks.href({ search: Predicate.isUndefined(of) ? {} : { of } }),
          isCurrent: search.of === of,
        });
        return h.div.class("stack").children(
          Views(h, titles.Blocks, [
            view(common.all, undefined, blocks),
            view(own.networks, "Network", ofKind("Network")),
            view(own.mailDomains, "MailDomain", ofKind("MailDomain")),
          ]),
          Table(h, words, {
            rows: shown,
            key: ({ id }) => id,
            empty: { add },
            columns: [
              {
                name: own.whom,
                cell: ({ id, subject }) =>
                  h.a
                    .attr("href", StaffRoute.Blocks.href({ search: { ...search, edit: id } }))
                    .children(Breaking(h, subjectName(words, subject))),
              },
              {
                name: own.areas,
                cell: ({ isAutomatic, subject }) =>
                  isAutomatic
                    ? own.withPassword
                    : subject._tag === "Network"
                      ? format.list(Array.map(subject.areas, (area) => own.area[area]))
                      : own.area.accounts,
              },
              {
                name: own.reason,
                cell: ({ by, isAutomatic, reason }) =>
                  h.div.children(
                    isAutomatic ? own.automatic : reason,
                    h.div.class("small").children(isAutomatic ? "wsctl" : by),
                  ),
              },
              {
                name: own.until,
                isShort: true,
                cell: ({ until }) => (until === null ? own.always : Moment(h, words, until)),
              },
              { name: own.hits, isNumber: true, cell: ({ hits }) => format.number(hits) },
              {
                name: null,
                cell: ({ id, subject }) =>
                  Menu(h, {
                    key: id,
                    props: {
                      subject: id,
                      label: subjectName(words, subject),
                      entries: [{ name: "remove", label: common.remove, icon: "delete", isBad: true }],
                    },
                  }),
              },
            ],
          }),
        );
      };

      return Page(h, {
        props: { title: titles.Blocks },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.blocks, (blocks) =>
              h.div
                .class("stack stack-l")
                .children(
                  BlockForms(h, { props: { blocks, route: h.props.route } }),
                  BlockTrial(h, { props: { address: search.address ?? "", blocks } }),
                  list(blocks),
                ),
            ),
            h.div.class("columns columns-l").children(
              Part(
                h,
                {
                  title: own.pauses,
                  more: h.a
                    .attr("href", StaffRoute.Settings.href({ params: { section: "security" } }))
                    .children(titles.Settings),
                },
                Loaded(h, words, h.queries.settings, ({ blockStaffAfter, blockStaffFor }) =>
                  Facts(h, [
                    [
                      said("blockStaffAfter").label,
                      blockStaffAfter === null ? setup.never : format.number(blockStaffAfter),
                    ],
                    [said("blockStaffFor").label, blockStaffAfter === null ? null : format.number(blockStaffFor)],
                  ]),
                ),
              ),
              Part(
                h,
                {
                  title: own.allowList,
                  more: Opening(h, {
                    key: "trust",
                    props: {
                      label: own.trust,
                      href: StaffRoute.Blocks.href({ search: { edit: "trust" } }),
                      look: "side",
                      icon: "add",
                    },
                  }),
                },
                Loaded(h, words, h.queries.trusted, (trusted) =>
                  Table(h, words, {
                    rows: trusted,
                    key: ({ id }) => id,
                    empty: { add: null },
                    columns: [
                      { name: own.network, cell: ({ network }) => writtenAs(network) },
                      { name: setup.name, cell: ({ name }) => name },
                      {
                        name: null,
                        cell: ({ id }) =>
                          DistrustButton(h, { key: id, props: { subject: id, label: common.remove, look: "text" } }),
                      },
                    ],
                  }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListBlocks.layer,
      ListTrusted.layer,
      GetSettings.layer,
      RemoveBlock.layer,
      DistrustNetwork.layer,
    ]),
  );
