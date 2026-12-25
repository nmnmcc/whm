/** The ways to pay in the order in which customers see them, with what each is for. */
import { Array, Schema, Struct } from "effect";

import { BareCheck } from "#components/Control";
import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { GatewayName, GatewayView } from "#domain/Modules";
import { WayView } from "#domain/Payments";

import * as ArrangedTable from "../../ArrangedTable.ts";
import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { ArrangeWays, SaveWay } from "./Parts.ts";

/** A provider that is set up, with how customers see it. */
export const WayRow = Schema.Struct({ id: GatewayName, gateway: GatewayView, way: WayView });
export type WayRow = typeof WayRow.Type;

/** As customers read it, or else as the provider calls itself. */
export const wayName = ({ translate }: Wording, { gateway, way }: Omit<WayRow, "id">): string =>
  translate(way.name) || translate(gateway.label);

export const WayTable = ArrangedTable.make("WayTable", WayRow, {
  nameOf: wayName,
  arrange: (rows) => ArrangeWays.make({ payload: Array.map(rows, Struct.get("id")) }),
  edit: ({ id, way }) => SaveWay.make({ params: { gateway: id }, payload: Struct.omit(way, ["gateway"]) }),
  columns: (h, { texts: { setup, titles }, words }, change) => {
    const { format, messages, translate } = words;
    const own = setup.ways;
    const box = (name: string, key: "atInvoice" | "atOrder" | "atRenewal", isFor: (row: WayRow) => boolean) => ({
      name,
      isBox: true,
      cell: (row: WayRow) =>
        isFor(row)
          ? BareCheck(h, {
              label: messages.common.about(wayName(words, row), name),
              isChecked: row.way[key],
              isOff: change.isOff,
              onToggle: (isOn) => change.to({ ...row, way: { ...row.way, [key]: isOn } }),
            })
          : null,
    });
    return [
      {
        name: setup.name,
        cell: (row) =>
          h.a.attr("href", StaffRoute.Ways.href({ search: { edit: row.id } })).children(wayName(words, row)),
      },
      {
        name: own.connection,
        cell: ({ gateway: { enabled, label, name } }) =>
          h.div
            .class("row")
            .children(
              h.a.attr("href", modulePlace.gateway(name).href).children(translate(label)),
              !enabled && Status(h, "quiet", setup.isOff),
            ),
      },
      {
        name: own.currency,
        cell: ({ gateway, way: { convertsTo, currencies } }) => {
          const some = Array.isReadonlyArrayEmpty(currencies) ? (gateway.currencies ?? []) : currencies;
          return convertsTo ?? (Array.isReadonlyArrayEmpty(some) ? own.ownCurrency : format.list(some));
        },
      },
      box(titles.Orders, "atOrder", () => true),
      box(titles.Invoices, "atInvoice", () => true),
      // Nothing is charged by itself where nothing can be kept.
      box(titles.Renewals, "atRenewal", ({ gateway }) => gateway.keeps),
    ];
  },
});
