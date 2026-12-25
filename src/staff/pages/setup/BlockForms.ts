/** The forms in front of the block list: who is kept out and from what, and who never is. */
import { Array, Option, pipe, Schema, String } from "effect";
import { IpNetwork, NetAddress } from "effect/net";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { BlockedArea, BlockInput, BlockView, TrustedNetworkInput } from "#domain/Blocks";
import { BlockId } from "#domain/Ids";
import { Network } from "#domain/Network";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "setup";

class AddBlock extends UiHttpApi.CommandService<AddBlock>()("staff/AddBlock", {
  ...commands,
  group,
  endpoint: "addBlock",
}) {}
class EditBlock extends UiHttpApi.CommandService<EditBlock>()("staff/EditBlock", {
  ...commands,
  group,
  endpoint: "editBlock",
}) {}
class TrustNetwork extends UiHttpApi.CommandService<TrustNetwork>()("staff/TrustNetwork", {
  ...commands,
  group,
  endpoint: "addTrustedNetwork",
}) {}
class ListSignedInFrom extends UiHttpApi.QueryService<ListSignedInFrom>()("staff/ListSignedInFrom", {
  ...queries,
  group,
  endpoint: "signedInFrom",
}) {}

const AddForm = Form.make("AddForm", {
  input: BlockInput,
  command: AddBlock,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", BlockId, {
  input: BlockInput,
  command: EditBlock,
  args: (payload, id) => ({ params: { id }, payload }),
});
const TrustForm = Form.make("TrustForm", {
  input: TrustedNetworkInput,
  command: TrustNetwork,
  args: (payload) => ({ payload }),
});

const filled = Form.filled(BlockInput);
type Values = typeof BlockInput.Encoded;

/** Whoever came from a network lately, before something is closed to them. */
const SignedInThere = Html.component({
  name: "SignedInThere",
  props: Schema.Struct({ network: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: ListSignedInFrom,
      args: ({ props, reads: { visit } }) =>
        pipe(
          Schema.decodeOption(Network)(props.network),
          Option.filter(() => visit.may("customers")),
          Option.map((network) => ({ query: { network } })),
          Option.getOrUndefined,
        ),
      debounce: "400 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.blocks;
      return Loaded(h, words, h.queries.found, (found) =>
        h.div.children(
          Array.isReadonlyArrayNonEmpty(found) &&
            Part(
              h,
              { title: own.signIns },
              Rows(h, words, {
                rows: found,
                key: ({ customer }) => customer.id,
                columns: [
                  {
                    name: texts.titles.Customer,
                    cell: ({ customer: { id, name } }) =>
                      h.a.attr("href", StaffRoute.Customer.href({ params: { id } })).children(name),
                  },
                  { name: own.ip, cell: ({ ip }) => ip },
                  { name: own.at, cell: ({ at }) => Moment(h, words, at) },
                ],
              }),
            ),
        ),
      );
    },
  })
  .pipe(Component.provide(ListSignedInFrom.layer));

/** Something like example.com. An address of version 6 has letters too, but colons between them. */
const isDomain = (text: string): boolean => /\p{Letter}/u.test(text) && !String.includes(":")(text);

/** Where programs do harm first. */
const usual: ReadonlyArray<BlockedArea> = ["accounts"];

/** What is typed is a network or a domain, whichever it looks like, and only a network has something closed to it. */
const whom = ({ path, set, value }: Form.Cell<Values["subject"], Values>): Form.Cell<string, Values> => {
  const areas = value._tag === "Network" ? value.areas : usual;
  return {
    path: `${path}.at`,
    value: value.at,
    set: (at) => set(isDomain(at) ? { _tag: "MailDomain", at } : { _tag: "Network", at, areas }),
  };
};

/** From where to where a network goes, unless it is a single address. */
const spanOf = (text: string): readonly [first: string, last: string] | null =>
  pipe(
    Schema.decodeOption(Network)(text),
    Option.filter((network) => IpNetwork.addressCount(network) > 1n),
    Option.map(
      (network) =>
        [
          NetAddress.formatIp(IpNetwork.firstAddress(network)),
          NetAddress.formatIp(IpNetwork.lastAddress(network)),
        ] as const,
    ),
    Option.getOrNull,
  );

const { Blocks: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const BlockForms = Html.component({
  name: "BlockForms",
  props: Schema.Struct({
    blocks: Schema.Array(BlockView),
    route: StaffRoute.subset(["Blocks"]),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup } = texts;
      const own = setup.blocks;
      const { common } = words.messages;
      const { blocks, route } = h.props;
      const { search } = route;
      const back = StaffRoute.Blocks.href();

      const inputs = (form: Fields.Parts<Values>) => {
        const fields = Fields.of(h, words, form);
        const subject = fields.cell("subject");
        const span = subject.value._tag === "Network" ? spanOf(subject.value.at) : null;
        return fields.form(
          fields.text(whom(subject), { label: own.whom, hint: span === null ? own.whomHint : own.span(...span) }),
          subject.value._tag === "Network" &&
            fields.checks(Form.at({ ...subject, value: subject.value }, "areas"), {
              label: own.areas,
              options: Array.map(BlockedArea.literals, (value) => ({ value, label: own.area[value] })),
            }),
          fields.optionalMoment(fields.cell("until"), { label: own.until, hint: own.untilHint }),
          fields.text(fields.cell("reason"), { label: own.reason }),
          subject.value._tag === "Network" && SignedInThere(h, { props: { network: subject.value.at } }),
          fields.finish(common.save, back),
        );
      };
      return h.div.children(
        Editing(h, search.edit, blocks, {
          adding: {
            title: own.add,
            form: () =>
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    subject: { _tag: "Network", at: "", areas: usual },
                    reason: "",
                    until: null,
                  },
                },
                onEmit: { Sent: () => Message.Saved() },
                view: inputs,
              }),
          },
          changing: {
            title: own.edit,
            form: (block) =>
              h.div.class("stack").children(
                Facts(h, [
                  [own.by, block.isAutomatic ? "wsctl" : block.by],
                  [own.hits, words.format.number(block.hits)],
                  [own.lastHit, block.lastHitAt === null ? null : Moment(h, words, block.lastHitAt)],
                ]),
                EditForm(h, {
                  props: { subject: block.id, initial: filled(block) },
                  onEmit: { Sent: () => Message.Saved() },
                  view: inputs,
                }),
              ),
          },
        }),
        Front(h, {
          props: { name: "form", title: search.form === undefined ? null : own.trust },
          slots: {
            form:
              search.form === undefined
                ? null
                : TrustForm(h, {
                    props: { subject: null, initial: { network: search.address ?? "", name: "" } },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.text(fields.cell("network"), { label: own.network, hint: own.networkHint }),
                        fields.text(fields.cell("name"), { label: setup.name }),
                        fields.finish(common.save, back),
                      );
                    },
                  }),
          },
        }),
      );
    },
  })
  .pipe(Component.provide([AddBlock.layer, EditBlock.layer, TrustNetwork.layer]));
