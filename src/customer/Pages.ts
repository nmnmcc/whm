/** The pages. Each has what only it needs in a file of its own, which the browser loads when it gets there. */
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { arriving } from "#components/Loaded";
import { Missing } from "#components/Missing";
import type { Wording } from "#components/Words";
import type { ContactPermission } from "#domain/Vocabulary";

import { CustomerRoute } from "./routes.ts";

export const pages = {
  /** What a member sees in place of a page that needs more than they may do. */
  Denied: Component.lazy("Denied", () => import("./pages/account/Denied.ts").then((file) => file.Denied)),
  Home: Component.lazy("Home", () => import("./pages/home/Home.ts").then((file) => file.Home)),
  Store: Component.lazy("Store", () => import("./pages/store/Store.ts").then((file) => file.Store)),
  ProductGroup: Component.lazy("ProductGroup", () =>
    import("./pages/store/ProductGroup.ts").then((file) => file.ProductGroup),
  ),
  Product: Component.lazy("Product", () => import("./pages/store/Product.ts").then((file) => file.Product)),
  DomainSearch: Component.lazy("DomainSearch", () =>
    import("./pages/store/DomainSearch.ts").then((file) => file.DomainSearch),
  ),
  Whois: Component.lazy("Whois", () => import("./pages/store/Whois.ts").then((file) => file.Whois)),
  Referral: Component.lazy("Referral", () => import("./pages/store/Referral.ts").then((file) => file.Referral)),
  Checkout: Component.lazy("Checkout", () => import("./pages/store/Checkout.ts").then((file) => file.Checkout)),
  SignIn: Component.lazy("SignIn", () => import("./pages/entrance/SignIn.ts").then((file) => file.SignIn)),
  Register: Component.lazy("Register", () => import("./pages/entrance/Register.ts").then((file) => file.Register)),
  SignInWith: Component.lazy("SignInWith", () =>
    import("./pages/entrance/SignInWith.ts").then((file) => file.SignInWith),
  ),
  SignInCode: Component.lazy("SignInCode", () =>
    import("./pages/entrance/SignInCode.ts").then((file) => file.SignInCode),
  ),
  Recover: Component.lazy("Recover", () => import("./pages/entrance/Recover.ts").then((file) => file.Recover)),
  KeepSecondStep: Component.lazy("KeepSecondStep", () =>
    import("./pages/entrance/KeepSecondStep.ts").then((file) => file.KeepSecondStep),
  ),
  RestoreEmail: Component.lazy("RestoreEmail", () =>
    import("./pages/entrance/RestoreEmail.ts").then((file) => file.RestoreEmail),
  ),
  ChoosePassword: Component.lazy("ChoosePassword", () =>
    import("./pages/entrance/ChoosePassword.ts").then((file) => file.ChoosePassword),
  ),
  VerifyEmail: Component.lazy("VerifyEmail", () =>
    import("./pages/entrance/VerifyEmail.ts").then((file) => file.VerifyEmail),
  ),
  ForwardConsent: Component.lazy("ForwardConsent", () =>
    import("./pages/entrance/ForwardConsent.ts").then((file) => file.ForwardConsent),
  ),
  GuestPanel: Component.lazy("GuestPanel", () =>
    import("./pages/entrance/GuestPanel.ts").then((file) => file.GuestPanel),
  ),
  ServicePassword: Component.lazy("ServicePassword", () =>
    import("./pages/entrance/ServicePassword.ts").then((file) => file.ServicePassword),
  ),
  Invitation: Component.lazy("Invitation", () =>
    import("./pages/entrance/Invitation.ts").then((file) => file.Invitation),
  ),
  Enter: Component.lazy("Enter", () => import("./pages/entrance/Enter.ts").then((file) => file.Enter)),
  Accounts: Component.lazy("Accounts", () => import("./pages/account/Accounts.ts").then((file) => file.Accounts)),
  Unsubscribe: Component.lazy("Unsubscribe", () =>
    import("./pages/entrance/Unsubscribe.ts").then((file) => file.Unsubscribe),
  ),
  Account: Component.lazy("Account", () => import("./pages/account/Account.ts").then((file) => file.Account)),
  Security: Component.lazy("Security", () => import("./pages/account/Security.ts").then((file) => file.Security)),
  Consent: Component.lazy("Consent", () => import("./pages/account/Consent.ts").then((file) => file.Consent)),
  Members: Component.lazy("Members", () => import("./pages/account/Members.ts").then((file) => file.Members)),
  Member: Component.lazy("Member", () => import("./pages/account/Member.ts").then((file) => file.Member)),
  Contacts: Component.lazy("Contacts", () => import("./pages/account/Contacts.ts").then((file) => file.Contacts)),
  Files: Component.lazy("Files", () => import("./pages/account/Files.ts").then((file) => file.Files)),
  Mails: Component.lazy("Mails", () => import("./pages/account/Mails.ts").then((file) => file.Mails)),
  Products: Component.lazy("Products", () => import("./pages/products/Products.ts").then((file) => file.Products)),
  Service: Component.lazy("Service", () => import("./pages/services/Service.ts").then((file) => file.Service)),
  Orders: Component.lazy("Orders", () => import("./pages/orders/Orders.ts").then((file) => file.Orders)),
  Order: Component.lazy("Order", () => import("./pages/orders/Order.ts").then((file) => file.Order)),
  Projects: Component.lazy("Projects", () => import("./pages/services/Projects.ts").then((file) => file.Projects)),
  Project: Component.lazy("Project", () => import("./pages/services/Project.ts").then((file) => file.Project)),
  Domain: Component.lazy("Domain", () => import("./pages/domains/Domain.ts").then((file) => file.Domain)),
  Renewals: Component.lazy("Renewals", () => import("./pages/renewals/Renewals.ts").then((file) => file.Renewals)),
  Invoices: Component.lazy("Invoices", () => import("./pages/billing/Invoices.ts").then((file) => file.Invoices)),
  Invoice: Component.lazy("Invoice", () => import("./pages/billing/Invoice.ts").then((file) => file.Invoice)),
  Corrections: Component.lazy("Corrections", () =>
    import("./pages/billing/Corrections.ts").then((file) => file.Corrections),
  ),
  Correction: Component.lazy("Correction", () =>
    import("./pages/billing/Correction.ts").then((file) => file.Correction),
  ),
  BankTransfer: Component.lazy("BankTransfer", () =>
    import("./pages/billing/BankTransfer.ts").then((file) => file.BankTransfer),
  ),
  SharedPayment: Component.lazy("SharedPayment", () =>
    import("./pages/billing/SharedPayment.ts").then((file) => file.SharedPayment),
  ),
  SharedTransfer: Component.lazy("SharedTransfer", () =>
    import("./pages/billing/SharedTransfer.ts").then((file) => file.SharedTransfer),
  ),
  MethodLink: Component.lazy("MethodLink", () =>
    import("./pages/billing/MethodLink.ts").then((file) => file.MethodLink),
  ),
  JointPayment: Component.lazy("JointPayment", () =>
    import("./pages/billing/JointPayment.ts").then((file) => file.JointPayment),
  ),
  Credit: Component.lazy("Credit", () => import("./pages/billing/Credit.ts").then((file) => file.Credit)),
  Statement: Component.lazy("Statement", () => import("./pages/billing/Statement.ts").then((file) => file.Statement)),
  PayMethods: Component.lazy("PayMethods", () =>
    import("./pages/billing/PayMethods.ts").then((file) => file.PayMethods),
  ),
  Quotes: Component.lazy("Quotes", () => import("./pages/billing/Quotes.ts").then((file) => file.Quotes)),
  Quote: Component.lazy("Quote", () => import("./pages/billing/Quote.ts").then((file) => file.Quote)),
  Affiliate: Component.lazy("Affiliate", () => import("./pages/billing/Affiliate.ts").then((file) => file.Affiliate)),
  Tickets: Component.lazy("Tickets", () => import("./pages/support/Tickets.ts").then((file) => file.Tickets)),
  NewSiteDomain: Component.lazy("NewSiteDomain", () =>
    import("./pages/services/NewSiteDomain.ts").then((file) => file.NewSiteDomain),
  ),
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
  ConfirmFollowing: Component.lazy("ConfirmFollowing", () =>
    import("./pages/content/ConfirmFollowing.ts").then((file) => file.ConfirmFollowing),
  ),
  ConfirmWait: Component.lazy("ConfirmWait", () =>
    import("./pages/store/ConfirmWait.ts").then((file) => file.ConfirmWait),
  ),
  NetworkIssue: Component.lazy("NetworkIssue", () =>
    import("./pages/content/NetworkIssue.ts").then((file) => file.NetworkIssue),
  ),
};

/** What is in place of a page that a member may not see. */
export const deny = <M>(
  h: Html.H<M>,
  words: Wording,
  at: CustomerRoute,
  props: { readonly title: string; readonly needed: ContactPermission },
) =>
  pages.Denied(h, {
    key: CustomerRoute.printPath(at),
    props,
    fallback: arriving(h, words, CustomerRoute.print(at)),
  });

/** The page for an address. One with another path is another page, and one with another search is the same. */
export const show = <M>(h: Html.H<M>, words: Wording, at: CustomerRoute) => {
  const key = CustomerRoute.printPath(at);
  const fallback = arriving(h, words, CustomerRoute.print(at));
  const of = <R extends CustomerRoute>(route: R) => ({ key, props: { route }, fallback });
  return CustomerRoute.match(at, {
    Home: (route) => pages.Home(h, of(route)),
    Store: (route) => pages.Store(h, of(route)),
    ProductGroup: (route) => pages.ProductGroup(h, of(route)),
    Product: (route) => pages.Product(h, of(route)),
    DomainSearch: (route) => pages.DomainSearch(h, of(route)),
    Whois: (route) => pages.Whois(h, of(route)),
    Referral: (route) => pages.Referral(h, of(route)),
    Checkout: (route) => pages.Checkout(h, of(route)),
    SignIn: (route) => pages.SignIn(h, of(route)),
    Register: (route) => pages.Register(h, of(route)),
    SignInWith: (route) => pages.SignInWith(h, of(route)),
    SignInCode: (route) => pages.SignInCode(h, of(route)),
    Recover: (route) => pages.Recover(h, of(route)),
    KeepSecondStep: (route) => pages.KeepSecondStep(h, of(route)),
    RestoreEmail: (route) => pages.RestoreEmail(h, of(route)),
    ChoosePassword: (route) => pages.ChoosePassword(h, of(route)),
    VerifyEmail: (route) => pages.VerifyEmail(h, of(route)),
    ForwardConsent: (route) => pages.ForwardConsent(h, of(route)),
    GuestPanel: (route) => pages.GuestPanel(h, of(route)),
    ServicePassword: (route) => pages.ServicePassword(h, of(route)),
    Invitation: (route) => pages.Invitation(h, of(route)),
    Enter: (route) => pages.Enter(h, of(route)),
    Accounts: (route) => pages.Accounts(h, of(route)),
    Unsubscribe: (route) => pages.Unsubscribe(h, of(route)),
    Account: (route) => pages.Account(h, of(route)),
    Security: (route) => pages.Security(h, of(route)),
    Consent: (route) => pages.Consent(h, of(route)),
    Members: (route) => pages.Members(h, of(route)),
    Member: (route) => pages.Member(h, of(route)),
    Contacts: (route) => pages.Contacts(h, of(route)),
    Files: (route) => pages.Files(h, of(route)),
    Mails: (route) => pages.Mails(h, of(route)),
    Products: (route) => pages.Products(h, of(route)),
    Sites: (route) => pages.Products(h, of(route)),
    Services: (route) => pages.Products(h, of(route)),
    Site: (route) => pages.Service(h, of(route)),
    SitePart: (route) => pages.Service(h, of(route)),
    NewSiteDomain: (route) => pages.NewSiteDomain(h, of(route)),
    Service: (route) => pages.Service(h, of(route)),
    ServicePart: (route) => pages.Service(h, of(route)),
    Orders: (route) => pages.Orders(h, of(route)),
    Order: (route) => pages.Order(h, of(route)),
    Projects: (route) => pages.Projects(h, of(route)),
    Project: (route) => pages.Project(h, of(route)),
    Domains: (route) => pages.Products(h, of(route)),
    Domain: (route) => pages.Domain(h, of(route)),
    Renewals: (route) => pages.Renewals(h, of(route)),
    DomainPart: (route) => pages.Domain(h, of(route)),
    DomainServers: (route) => pages.Domain(h, of(route)),
    DomainHosts: (route) => pages.Domain(h, of(route)),
    Invoices: (route) => pages.Invoices(h, of(route)),
    Invoice: (route) => pages.Invoice(h, of(route)),
    Corrections: (route) => pages.Corrections(h, of(route)),
    Correction: (route) => pages.Correction(h, of(route)),
    JointPayment: (route) => pages.JointPayment(h, of(route)),
    BankTransfer: (route) => pages.BankTransfer(h, of(route)),
    SharedPayment: (route) => pages.SharedPayment(h, of(route)),
    SharedTransfer: (route) => pages.SharedTransfer(h, of(route)),
    MethodLink: (route) => pages.MethodLink(h, of(route)),
    Credit: (route) => pages.Credit(h, of(route)),
    Statement: (route) => pages.Statement(h, of(route)),
    PayMethods: (route) => pages.PayMethods(h, of(route)),
    Quotes: (route) => pages.Quotes(h, of(route)),
    Quote: (route) => pages.Quote(h, of(route)),
    Affiliate: (route) => pages.Affiliate(h, of(route)),
    Tickets: (route) => pages.Tickets(h, of(route)),
    NewTicket: (route) => pages.NewTicket(h, of(route)),
    Ticket: (route) => pages.Ticket(h, of(route)),
    Help: (route) => pages.Help(h, of(route)),
    HelpCategory: (route) => pages.HelpCategory(h, of(route)),
    Article: (route) => pages.Article(h, of(route)),
    News: (route) => pages.News(h, of(route)),
    Announcement: (route) => pages.Announcement(h, of(route)),
    Status: (route) => pages.Status(h, of(route)),
    ConfirmFollowing: (route) => pages.ConfirmFollowing(h, of(route)),
    ConfirmWait: (route) => pages.ConfirmWait(h, of(route)),
    NetworkIssue: (route) => pages.NetworkIssue(h, of(route)),
    NotFound: () => Missing(h, { key }),
  });
};
