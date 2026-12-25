/** What has to happen before something that was ordered is there, and who does that. */
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Stages } from "#components/Stages";
import { InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { OrderView } from "#domain/Orders";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** An order as it stands, as far as whoever looks may see it. */
type Placed = Pick<OrderView, "invoice" | "number" | "status" | "total"> | null;

export const stageOf = (order: Placed): "payment" | "review" | "setup" =>
  order === null || order.status !== "pending" ? "setup" : order.invoice?.status === "unpaid" ? "payment" : "review";

export const Progress = <M>(
  h: Html.H<M>,
  words: Wording,
  { progress: own, services: { list } }: CustomerTexts,
  {
    last,
    missing = null,
    operator,
    order,
    what,
  }: {
    readonly order: Placed;
    /** Who does all but the payment. */
    readonly operator: string;
    /** The step after which it is there, in short. */
    readonly last: string;
    /** The same as a task. */
    readonly what: string;
    /** What the customer still has to say for it. */
    readonly missing?: string | null;
  },
) => {
  const { format, messages } = words;
  const stage = stageOf(order);
  const invoice = order?.invoice ?? null;
  const waiting = () => Status(h, "quiet", own.waiting);
  const underWay = () => Status(h, "warn", own.underWay);
  const done = () => Status(h, "good", own.done);
  const tasks = [
    ...(order === null || invoice === null
      ? []
      : [
          {
            key: "payment",
            what: own.payment(format.money(order.total)),
            by: messages.vocabulary.actorKind.customer,
            state: () => InvoiceBadge(h, words, invoice.status),
          },
        ]),
    ...(order === null
      ? []
      : [
          {
            key: "review",
            what: own.review(order.number),
            by: operator,
            state: stage === "payment" ? waiting : stage === "review" ? underWay : done,
          },
        ]),
    ...(missing === null
      ? []
      : [
          {
            key: "missing",
            what: missing,
            by: messages.vocabulary.actorKind.customer,
            state: () => Status(h, "warn", own.missing),
          },
        ]),
    { key: "setup", what, by: operator, state: stage === "setup" && missing === null ? underWay : waiting },
  ];
  return h.div.class("as-is").children(
    order !== null &&
      Stages(
        h,
        [
          { key: "payment", label: own.steps.payment },
          { key: "review", label: own.steps.review },
          { key: "setup", label: last },
          { key: "done", label: own.steps.done },
        ],
        stage,
      ),
    Part(
      h,
      { title: own.title },
      Table(h, words, {
        rows: tasks,
        key: ({ key }) => key,
        empty: { add: null },
        columns: [
          { name: own.task, cell: (task) => task.what },
          { name: own.by, cell: ({ by }) => by },
          { name: list.status, cell: ({ state }) => state() },
        ],
      }),
    ),
  );
};
