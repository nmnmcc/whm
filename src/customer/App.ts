/** The pages for customers and visitors. */
import { Schema } from "effect";
import { Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { within } from "#components/Leave";
import { Page } from "#components/Page";
import { catalog, Words } from "#components/Words";
import { CustomerVisit } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";

import { CustomerRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

/** The pages, each with what only it needs in a file of its own that the browser loads when it gets there. */
export const pages = {
  SignIn: Component.lazy("SignIn", () => import("#entrance/SignIn").then(({ SignIn }) => SignIn)),
};

const Message = UiSchema.TaggedEnum({ ChangedRoute: { route: CustomerRoute } });

const Frame = Html.component({
  name: "App",
  props: Schema.Struct({
    route: CustomerRoute,
    visit: CustomerVisit,
    shared: catalog<SharedMessages>(),
    texts: catalog<CustomerTexts>(),
  }),
  model: Schema.Struct({ route: CustomerRoute }),
  message: Message,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(CustomerRoute, model.route, (route) => Message.ChangedRoute({ route })),
  ],
  head: ({ props: { visit } }) => [
    Head.titleTemplate((title) => `${title} · ${visit.site.companyName}`),
    HtmlHead.lang(visit.reading.language),
  ],
  view: (h, { route }) => {
    const { shared, visit } = h.props;
    const key = CustomerRoute.printPath(route);
    return h.div.class("app").children(
      h.a.class("skip").attr("href", "#content").children(shared.common.skip),
      h.header
        .class("top")
        .children(
          h.a.class("brand").attr("href", CustomerRoute.Home.href()).children(visit.site.companyName),
          visit.session === null
            ? h.a.attr("href", CustomerRoute.SignIn.href()).children(shared.common.signIn)
            : h.span(visit.session.name),
        ),
      h.main.id("content").children(
        route._tag === "SignIn"
          ? pages.SignIn(h, {
              key,
              props: {
                realm: "customer",
                next: within(route.search.next, CustomerRoute.Services.href()),
                forgotten: CustomerRoute.ForgotPassword.href(),
              },
            })
          : Page(h, {
              key,
              props: { ...shared.common.missingPage, isPrivate: true },
              view: (page) => h.section(page.title(h.h1), h.p(shared.common.missingPage.text)),
            }),
      ),
    );
  },
});

export const App = Component.provide(Frame, [
  {
    provider: Words,
    props: ({ shared, visit: { reading, site } }) => ({ messages: shared, reading, site }),
  },
  { provider: Texts, props: ({ texts }) => ({ texts }) },
  { provider: Visit, props: ({ visit }) => visit },
]);
