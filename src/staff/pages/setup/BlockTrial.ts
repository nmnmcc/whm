/** What is closed to an address, and by which rule. The address of the page says what was asked, so that it can be sent to a colleague. */
import { Array, Option, Schema } from "effect";
import { IpNetwork } from "effect/net";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Find } from "#components/Find";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { BlockView, TriedAddress } from "#domain/Blocks";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { subjectName } from "./BlockNames.ts";

class TryAddress extends UiHttpApi.QueryService<TryAddress>()("staff/TryAddress", {
  ...queries,
  group: "setup",
  endpoint: "tryAddress",
}) {}

const read = Schema.decodeOption(TriedAddress);

export const BlockTrial = Html.component({
  name: "BlockTrial",
  props: Schema.Struct({ address: Schema.String, blocks: Schema.Array(BlockView) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    trial: {
      query: TryAddress,
      args: ({ props }) =>
        Option.match(read(props.address), {
          onNone: () => undefined,
          onSome: (address) => ({ query: { address } }),
        }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.blocks;
      const { address, blocks } = h.props;
      const known = read(address);
      return Part(
        h,
        { title: own.test },
        Find(h, words, {
          address: StaffRoute.Blocks.href(),
          label: own.address,
          name: "address",
          sought: address,
          action: own.test,
          look: "side",
        }),
        address !== "" && Option.isNone(known) && h.p.class("notice notice-warn").children(own.unreadable),
        Option.isSome(known) &&
          Loaded(h, words, h.queries.trial, ({ areas, isTrusted }) =>
            h.div.class("stack").children(
              isTrusted && h.p.class("notice").children(own.trusted),
              Rows(h, words, {
                rows: areas,
                key: ({ area }) => area,
                columns: [
                  { name: own.areas, cell: ({ area }) => own.area[area] },
                  {
                    name: own.rule,
                    cell: ({ by }) => {
                      if (by === null) return "–";
                      if (by._tag === "Elsewhere") return own.elsewhere;
                      const block = Array.findFirst(blocks, ({ id }) => id === by.id);
                      return Option.match(block, {
                        onNone: () => "–",
                        onSome: (rule) =>
                          h.a
                            .attr("href", StaffRoute.Blocks.href({ search: { address, edit: rule.id } }))
                            .children(subjectName(words, rule.subject)),
                      });
                    },
                  },
                  {
                    name: own.until,
                    cell: ({ by }) => {
                      const until = Option.map(
                        Array.findFirst(blocks, ({ id }) => by?._tag === "Block" && id === by.id),
                        (block) => block.until,
                      );
                      return Option.match(until, {
                        onNone: () => "–",
                        onSome: (ends) => (ends === null ? own.always : Moment(h, words, ends)),
                      });
                    },
                  },
                  {
                    name: own.result,
                    cell: ({ by }) => (by === null ? Status(h, "good", own.allowed) : Status(h, "bad", own.blocked)),
                  },
                ],
              }),
              !isTrusted &&
                IpNetwork.isIpNetwork(known.value) &&
                h.p(
                  h.a.attr("href", StaffRoute.Blocks.href({ search: { address, edit: "trust" } })).children(own.trust),
                ),
            ),
          ),
      );
    },
  })
  .pipe(Component.provide(TryAddress.layer));
