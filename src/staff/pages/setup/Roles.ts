/** What each role may do, side by side. A role has a page of its own, where that is changed. */
import { Array, Option, pipe, Schema, String } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { PatchAddress } from "#components/Searching";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { grants, Permission, PermissionArea } from "#domain/Permission";
import type { RoleView } from "#domain/Staff";

import { amountOf, type AreaRights, areasOf, heldOf, nameOf, steps } from "../../Permissions.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListRoles } from "./Parts.ts";

/** A row is about an area, or about one of the permissions that go beyond its steps. */
type Row = { readonly rights: AreaRights; readonly single: Permission | null };

const rows: ReadonlyArray<Row> = pipe(
  areasOf(Array.filter(Permission.literals, (each) => each !== "all")),
  Array.flatMap((rights): ReadonlyArray<Row> => [
    { rights, single: null },
    // Each report would have a row, and their number says enough.
    ...(rights.area === "reports" ? [] : Array.map(rights.single, (single) => ({ rights, single }))),
  ]),
);

export const Roles = Html.component({
  name: "Roles",
  props: Schema.Struct({ route: StaffRoute.subset(["Roles"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { roles: { query: ListRoles, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { permissions, setup, titles } = texts;
      const own = setup.roles;
      const { common } = words.messages;
      const { area, role: only, search = "" } = h.props.route.search;
      const { areas, off, on, verbs } = permissions;

      const named = ({ rights, single }: Row) => (single === null ? areas[rights.area] : nameOf(texts, single));
      const sought = String.toLowerCase(String.trim(search));
      const shown = Array.filter(
        rows,
        (row) =>
          (area === undefined || row.rights.area === area) &&
          (String.includes(sought)(String.toLowerCase(named(row))) ||
            // What belongs to an area is found by its name as well.
            String.includes(sought)(String.toLowerCase(areas[row.rights.area]))),
      );

      const reached = ({ permissions: held }: RoleView, { rights, single }: Row) => {
        if (single !== null) {
          return grants(held, single)
            ? h.span.attrs({ role: "img", "aria-label": on }).children(Icon(h, "check"))
            : h.span.class("faint").attrs({ role: "img", "aria-label": off }).children("–");
        }
        const there = Array.filter(steps, (step) => Array.isReadonlyArrayNonEmpty(rights[step]));
        const taken = Array.filter(there, (step) => Array.isReadonlyArrayNonEmpty(heldOf(held, rights[step])));
        const furthest = Option.getOrElse(Array.last(taken), () => "none" as const);
        return h.span.class("steps", furthest === "none" && "faint").children(
          h.span
            .class("steps-squares")
            .attr("aria-hidden", "true")
            .children(
              ...Array.map(there, (step) => h.span.key(step).class(Array.contains(taken, step) && "is-reached")),
            ),
          rights.area === "reports" && furthest !== "none"
            ? amountOf(words, heldOf(held, rights.look).length, rights.look.length)
            : verbs[furthest],
        );
      };

      return Page(h, {
        props: { title: titles.Roles },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), { label: own.add, href: StaffRoute.NewRole.href(), isSide: true }),
            Loaded(h, words, h.queries.roles, (roles) => {
              const compared = Array.filter(roles, ({ id }) => only === undefined || id === only);
              return h.div.class("stack stack-l").children(
                Filter(
                  h,
                  FilterText({ label: permissions.name, name: "search", value: h.props.route.search.search }),
                  FilterChoice({
                    label: own.role,
                    name: "role",
                    value: only,
                    options: Array.map(roles, ({ id, name }) => ({ value: id, label: name })),
                  }),
                  FilterChoice({
                    label: permissions.area,
                    name: "area",
                    value: area,
                    options: Array.map(PermissionArea.literals, (value) => ({ value, label: areas[value] })),
                  }),
                ),
                Array.isReadonlyArrayEmpty(shown)
                  ? Empty(h, { text: common.nothing })
                  : h.div.class("scroll").children(
                      h.table.class("list list-fixed matrix").children(
                        h.thead(
                          h.tr(
                            h.th.attr("scope", "col").children(permissions.name),
                            ...Array.map(compared, ({ admins, id, name }) =>
                              h.th
                                .key(id)
                                .attr("scope", "col")
                                .children(
                                  h.div
                                    .class("faint small")
                                    .children(
                                      Array.isReadonlyArrayEmpty(admins)
                                        ? "–"
                                        : words.format.list(Array.map(admins, (admin) => admin.name)),
                                    ),
                                  h.a.attr("href", StaffRoute.Role.href({ params: { id } })).children(name),
                                ),
                            ),
                          ),
                        ),
                        h.tbody(
                          ...Array.map(shown, (row) =>
                            h.tr
                              .key(row.single ?? row.rights.area)
                              .class(row.single !== null && "matrix-single")
                              .children(
                                h.th.attr("scope", "row").children(named(row)),
                                ...Array.map(compared, (role) => h.td.key(role.id).children(reached(role, row))),
                              ),
                          ),
                        ),
                      ),
                    ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListRoles.layer, PatchAddress.layer]));
