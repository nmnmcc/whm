/** The pages. Each has what only it needs in a file of its own, which the browser loads when it gets there. */
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Page } from "#components/Page";
import type { Wording } from "#components/Words";

import { CustomerRoute } from "./routes.ts";

export const pages = {
  Home: Component.lazy("Home", () => import("./pages/home/Home.ts").then((file) => file.Home)),
  Store: Component.lazy("Store", () => import("./pages/store/Store.ts").then((file) => file.Store)),
  ProductGroup: Component.lazy("ProductGroup", () =>
    import("./pages/store/ProductGroup.ts").then((file) => file.ProductGroup),
  ),
  Product: Component.lazy("Product", () => import("./pages/store/Product.ts").then((file) => file.Product)),
  DomainSearch: Component.lazy("DomainSearch", () =>
    import("./pages/store/DomainSearch.ts").then((file) => file.DomainSearch),
  ),
  Cart: Component.lazy("Cart", () => import("./pages/store/Cart.ts").then((file) => file.Cart)),
  Referral: Component.lazy("Referral", () => import("./pages/store/Referral.ts").then((file) => file.Referral)),
  Checkout: Component.lazy("Checkout", () => import("./pages/store/Checkout.ts").then((file) => file.Checkout)),
  SignIn: Component.lazy("SignIn", () => import("./pages/entrance/SignIn.ts").then((file) => file.SignIn)),
  Register: Component.lazy("Register", () => import("./pages/entrance/Register.ts").then((file) => file.Register)),
  ForgotPassword: Component.lazy("ForgotPassword", () =>
    import("./pages/entrance/ForgotPassword.ts").then((file) => file.ForgotPassword),
  ),
  ChoosePassword: Component.lazy("ChoosePassword", () =>
    import("./pages/entrance/ChoosePassword.ts").then((file) => file.ChoosePassword),
  ),
  VerifyEmail: Component.lazy("VerifyEmail", () =>
    import("./pages/entrance/VerifyEmail.ts").then((file) => file.VerifyEmail),
  ),
  Unsubscribe: Component.lazy("Unsubscribe", () =>
    import("./pages/entrance/Unsubscribe.ts").then((file) => file.Unsubscribe),
  ),
  Account: Component.lazy("Account", () => import("./pages/account/Account.ts").then((file) => file.Account)),
  Security: Component.lazy("Security", () => import("./pages/account/Security.ts").then((file) => file.Security)),
  Contacts: Component.lazy("Contacts", () => import("./pages/account/Contacts.ts").then((file) => file.Contacts)),
  Mails: Component.lazy("Mails", () => import("./pages/account/Mails.ts").then((file) => file.Mails)),
  Mail: Component.lazy("Mail", () => import("./pages/account/Mail.ts").then((file) => file.Mail)),
  Services: Component.lazy("Services", () => import("./pages/services/Services.ts").then((file) => file.Services)),
  Service: Component.lazy("Service", () => import("./pages/services/Service.ts").then((file) => file.Service)),
  ServiceUpgrade: Component.lazy("ServiceUpgrade", () =>
    import("./pages/services/ServiceUpgrade.ts").then((file) => file.ServiceUpgrade),
  ),
  Orders: Component.lazy("Orders", () => import("./pages/services/Orders.ts").then((file) => file.Orders)),
  Order: Component.lazy("Order", () => import("./pages/services/Order.ts").then((file) => file.Order)),
  Domains: Component.lazy("Domains", () => import("./pages/domains/Domains.ts").then((file) => file.Domains)),
  Domain: Component.lazy("Domain", () => import("./pages/domains/Domain.ts").then((file) => file.Domain)),
  Invoices: Component.lazy("Invoices", () => import("./pages/billing/Invoices.ts").then((file) => file.Invoices)),
  Invoice: Component.lazy("Invoice", () => import("./pages/billing/Invoice.ts").then((file) => file.Invoice)),
  Credit: Component.lazy("Credit", () => import("./pages/billing/Credit.ts").then((file) => file.Credit)),
  PayMethods: Component.lazy("PayMethods", () =>
    import("./pages/billing/PayMethods.ts").then((file) => file.PayMethods),
  ),
  Quotes: Component.lazy("Quotes", () => import("./pages/billing/Quotes.ts").then((file) => file.Quotes)),
  Quote: Component.lazy("Quote", () => import("./pages/billing/Quote.ts").then((file) => file.Quote)),
  Affiliate: Component.lazy("Affiliate", () => import("./pages/billing/Affiliate.ts").then((file) => file.Affiliate)),
  Tickets: Component.lazy("Tickets", () => import("./pages/support/Tickets.ts").then((file) => file.Tickets)),
  NewTicket: Component.lazy("NewTicket", () => import("./pages/support/NewTicket.ts").then((file) => file.NewTicket)),
  Ticket: Component.lazy("Ticket", () => import("./pages/support/Ticket.ts").then((file) => file.Ticket)),
  Help: Component.lazy("Help", () => import("./pages/content/Help.ts").then((file) => file.Help)),
  HelpCategory: Component.lazy("HelpCategory", () =>
    import("./pages/content/HelpCategory.ts").then((file) => file.HelpCategory),
  ),
  Article: Component.lazy("Article", () => import("./pages/content/Article.ts").then((file) => file.Article)),
  News: Component.lazy("News", () => import("./pages/content/News.ts").then((file) => file.News)),
  Announcement: Component.lazy("Announcement", () =>
    import("./pages/content/Announcement.ts").then((file) => file.Announcement),
  ),
  Status: Component.lazy("Status", () => import("./pages/content/Status.ts").then((file) => file.Status)),
};

/** The page for an address. One with another path is another page, and one with another search is the same. */
export const show = <M>(h: Html.H<M>, { messages: { common } }: Wording, at: CustomerRoute) => {
  const key = CustomerRoute.printPath(at);
  return CustomerRoute.match(at, {
    Home: (route) => pages.Home(h, { key, props: { route } }),
    Store: (route) => pages.Store(h, { key, props: { route } }),
    ProductGroup: (route) => pages.ProductGroup(h, { key, props: { route } }),
    Product: (route) => pages.Product(h, { key, props: { route } }),
    DomainSearch: (route) => pages.DomainSearch(h, { key, props: { route } }),
    Cart: (route) => pages.Cart(h, { key, props: { route } }),
    Referral: (route) => pages.Referral(h, { key, props: { route } }),
    Checkout: (route) => pages.Checkout(h, { key, props: { route } }),
    SignIn: (route) => pages.SignIn(h, { key, props: { route } }),
    Register: (route) => pages.Register(h, { key, props: { route } }),
    ForgotPassword: (route) => pages.ForgotPassword(h, { key, props: { route } }),
    ChoosePassword: (route) => pages.ChoosePassword(h, { key, props: { route } }),
    VerifyEmail: (route) => pages.VerifyEmail(h, { key, props: { route } }),
    Unsubscribe: (route) => pages.Unsubscribe(h, { key, props: { route } }),
    Account: (route) => pages.Account(h, { key, props: { route } }),
    Security: (route) => pages.Security(h, { key, props: { route } }),
    Contacts: (route) => pages.Contacts(h, { key, props: { route } }),
    Mails: (route) => pages.Mails(h, { key, props: { route } }),
    Mail: (route) => pages.Mail(h, { key, props: { route } }),
    Services: (route) => pages.Services(h, { key, props: { route } }),
    Service: (route) => pages.Service(h, { key, props: { route } }),
    ServiceUpgrade: (route) => pages.ServiceUpgrade(h, { key, props: { route } }),
    Orders: (route) => pages.Orders(h, { key, props: { route } }),
    Order: (route) => pages.Order(h, { key, props: { route } }),
    Domains: (route) => pages.Domains(h, { key, props: { route } }),
    Domain: (route) => pages.Domain(h, { key, props: { route } }),
    Invoices: (route) => pages.Invoices(h, { key, props: { route } }),
    Invoice: (route) => pages.Invoice(h, { key, props: { route } }),
    Credit: (route) => pages.Credit(h, { key, props: { route } }),
    PayMethods: (route) => pages.PayMethods(h, { key, props: { route } }),
    Quotes: (route) => pages.Quotes(h, { key, props: { route } }),
    Quote: (route) => pages.Quote(h, { key, props: { route } }),
    Affiliate: (route) => pages.Affiliate(h, { key, props: { route } }),
    Tickets: (route) => pages.Tickets(h, { key, props: { route } }),
    NewTicket: (route) => pages.NewTicket(h, { key, props: { route } }),
    Ticket: (route) => pages.Ticket(h, { key, props: { route } }),
    Help: (route) => pages.Help(h, { key, props: { route } }),
    HelpCategory: (route) => pages.HelpCategory(h, { key, props: { route } }),
    Article: (route) => pages.Article(h, { key, props: { route } }),
    News: (route) => pages.News(h, { key, props: { route } }),
    Announcement: (route) => pages.Announcement(h, { key, props: { route } }),
    Status: (route) => pages.Status(h, { key, props: { route } }),
    NotFound: () =>
      Page(h, {
        key,
        props: { title: common.missingPage.title, isPrivate: true },
        view: (page) => h.section.class("stack").children(page.title(h.h1), h.p(common.missingPage.text)),
      }),
  });
};
