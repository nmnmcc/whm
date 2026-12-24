/** What a service consists of and what each part costs: the product with what was chosen for it, and its add-ons. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { ServiceCourse } from "#domain/ServiceCourse";
import type { ChosenOption, ServiceEntry, StaffServiceView } from "#domain/Services";
import { isOpenService } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { counted } from "#localization/Counted";

import { type Reader, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: Reader;
}

type Row = Pick<ServiceEntry, "cycle" | "id" | "product" | "quantity" | "recurring" | "status"> & {
  readonly options: ReadonlyArray<typeof ChosenOption.Type>;
};

/** What was chosen, with the name of the option before it, as "yes" alone would say nothing. */
const optionsText = ({ format, messages: { common }, translate }: Wording, options: Row["options"]): string =>
  format.list(
    Array.map(options, ({ kind, name, quantity, value }) =>
      common.about(translate(name), kind === "quantity" ? format.number(quantity) : translate(value)),
    ),
  );

export const ServiceContents = <M>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  { addons, customer, cycle, id, options, parent, product, quantity, recurring, status }: StaffServiceView,
  cost: ServiceCourse["cost"],
) => {
  const { sales, titles } = texts;
  const own = sales.service;
  const { format, messages, translate } = words;
  const { vocabulary } = messages;
  const itself: Row = { id, product, quantity, recurring, cycle, status, options };
  const rows: Array.NonEmptyReadonlyArray<Row> = [
    itself,
    ...Array.map(addons, (addon): Row => ({ ...addon, options: [] })),
  ];
  const hasOptions = Array.isReadonlyArrayNonEmpty(options);
  return Part(
    h,
    {
      title: own.contents,
      more:
        parent === null &&
        isOpenService(status) &&
        visit.sees("NewService") &&
        h.a
          .attr("href", StaffRoute.NewService.href({ params: { id: customer.id }, search: { parent: id } }))
          .children(titles.NewAddon),
    },
    Table(h, words, {
      rows,
      key: (row) => row.id,
      columns: [
        {
          name: titles.Service,
          cell: (row) =>
            row.id === id
              ? counted(words, translate(row.product), row.quantity)
              : ServiceLink(h, words, visit, { ...row, domain: null }),
        },
        ...(hasOptions ? [{ name: own.options, cell: (row: Row) => optionsText(words, row.options) }] : []),
        { name: sales.state, isShort: true, cell: (row) => ServiceBadge(h, words, row.status) },
        {
          name: vocabulary.cycle[cycle],
          isNumber: true,
          // An add-on may be billed as often as it likes.
          cell: (row) =>
            row.cycle === cycle
              ? format.money(row.recurring)
              : h.div(format.money(row.recurring), h.div.class("faint small").children(vocabulary.cycle[row.cycle])),
        },
      ],
      sums:
        cost === null
          ? []
          : [
              {
                label: cost.taxes.amount === 0 ? messages.document.total : own.totalWithTaxes(format.money(cost.taxes)),
                value: format.money(cost.total),
                isTotal: true,
              },
            ],
    }),
  );
};
