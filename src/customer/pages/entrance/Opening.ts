/** What is filled in for a new account, whether or not its owner has signed in here before. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { blankAddress, CountryField, PartFields, wholly } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import type { Fields } from "#components/Fields";
import { at, type Cell } from "#components/Form";
import { Icon } from "#components/Icon";
import { dialled } from "#components/Phone";
import { currencies } from "#components/Profile";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import { AccountOpening } from "#domain/Accounts";
import { givenTo } from "#domain/CustomFields";
import { reachable } from "#domain/Phone";
import { withAnswers, withQuestions } from "#domain/Questions";
import type { CustomerVisit, SiteView } from "#domain/Site";
import * as TaxId from "#domain/TaxId";
import type { TaxIdState } from "#domain/TaxId";
import { Line } from "#domain/Text";
import type { ProfileField } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** What a form asks for an account. Only whoever says that it is for a company is asked for its name. */
export const OpeningInput = reachable(
  Schema.Struct({ ...withQuestions(AccountOpening.to.fields).fields, company: Schema.NullOr(Line) }),
);
export type OpeningWritten = typeof OpeningInput.Encoded;

/** What such a form sends. */
export const openingOf = (values: typeof OpeningInput.Type) => ({
  ...withAnswers(values),
  company: values.company ?? "",
});

/** Whether the operator has to know something of every customer. */
export const demands = ({ requiredFields }: SiteView, field: ProfileField): boolean =>
  Array.contains(requiredFields, field);

/** The same visit for an account of which more has to be known than the operator asks of everyone. */
export const demanding = (visit: CustomerVisit, fields: ReadonlyArray<ProfileField>): CustomerVisit => ({
  ...visit,
  site: { ...visit.site, requiredFields: Array.union(visit.site.requiredFields, fields) },
});

/** What such a form begins with, with the currency of the place if none was chosen, and what the address of the page gives. */
export const beginningOf = (
  visit: CustomerVisit,
  name: string,
  {
    given = [],
    local = {},
  }: {
    readonly given?: ReadonlyArray<string>;
    /** What one pays with in each country. */
    readonly local?: Readonly<Record<string, string>>;
  } = {},
): OpeningWritten => {
  const { reading, site } = visit;
  const { region } = reading;
  const offered = (code: string | null | undefined) =>
    Array.findFirst(site.currencies, (currency) => currency.code === code);
  return {
    name,
    company: demands(site, "company") ? "" : null,
    // No country is proposed that the browser does not tell, as people may not notice that it is wrong.
    address: demands(site, "address") ? blankAddress(region) : { country: region ?? "", area: "" },
    phone: null,
    taxId: "",
    language: reading.language,
    timeZone: null,
    // Only what somebody ticks themselves is consent.
    marketing: "none",
    currency: pipe(
      offered(reading.currency),
      Option.orElse(() => offered(region === null ? null : local[region])),
      Option.orElse(() => Array.head(site.currencies)),
      Option.match({ onNone: () => "", onSome: ({ code }) => code }),
    ),
    questions: givenTo(site.signUpFields, given),
  };
};

/** Where whoever has the account is. */
export const PlaceFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { entrance: { register } }: CustomerTexts,
  { site }: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Cell<OpeningWritten, Whole>,
  /** Whether it is settled already with what one pays, as it is by the prices of an order. */
  isPriced = false,
) => {
  const { address, currency } = account.value;
  const choosesCurrency = !isPriced && site.currencies.length > 1;
  const isOffered = (code: string) => Array.some(site.currencies, (offered) => offered.code === code);
  return h.div.class("stack").children(
    h.div.class("columns").children(
      CountryField(h, words, fields, {
        path: `${account.path}.address.country`,
        value: address.country,
        set: (country, local = "") =>
          account.set({
            ...account.value,
            // The areas of another country have other codes.
            address: { ...address, country, area: "" },
            currency: choosesCurrency && isOffered(local) ? local : currency,
          }),
      }),
      choosesCurrency &&
        fields.select(at(account, "currency"), {
          label: register.currency,
          hint: register.currencyHint,
          options: currencies(words, site.currencies),
        }),
    ),
    demands(site, "address") && PartFields(h, words, fields, wholly(at(account, "address"))),
  );
};

/** Who has the account, with where they are unless that is asked elsewhere. */
export const PersonFields = <M, Whole extends object, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  { account: { profile } }: CustomerTexts,
  { site }: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Cell<OpeningWritten, Whole>,
  place: C,
) => {
  const { address, phone } = account.value;
  return h.div.class("stack").children(
    fields.text(at(account, "name"), { label: profile.name, autocomplete: "name" }),
    place,
    demands(site, "phone") &&
      fields.optionalText(at(account, "phone"), {
        label: profile.phone,
        ...dialled(words, phone, address),
        autocomplete: "tel",
        isDemanded: true,
      }),
    ...QuestionFields(h, words, fields, at(account, "questions"), site.signUpFields),
  );
};

/** What the company is called that the account is for, or that it is for none. */
export const companyIn = <Whole extends object>(
  { site }: CustomerVisit,
  account: Cell<OpeningWritten, Whole>,
): Cell<string | null, Whole> => ({
  path: `${account.path}.company`,
  value: account.value.company,
  set: (company) =>
    account.set({
      ...account.value,
      company,
      // Only that of a company is asked for besides, and what is out of sight is not sent.
      taxId: company === null && !demands(site, "taxId") ? "" : account.value.taxId,
    }),
});

/** The company if the account is for one, and the tax ID where one is asked for, which can tell what the company is. */
export const CompanyFields = <M, Whole extends object>(
  h: Html.H<M>,
  { account: { profile }, entrance: { register } }: CustomerTexts,
  visit: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Cell<OpeningWritten, Whole>,
  /** What is known of the number, where somebody is asked about it at once. */
  known: TaxIdState | null = null,
) => {
  const company = companyIn(visit, account);
  const isDemanded = demands(visit.site, "taxId");
  const { address, taxId } = account.value;
  return h.div.class("stack").children(
    (company.value !== null || isDemanded) &&
      fields.text(
        {
          path: `${account.path}.taxId`,
          value: taxId,
          set: (written) =>
            account.set({
              ...account.value,
              taxId: written,
              address:
                address.country === ""
                  ? {
                      ...address,
                      country: Option.match(TaxId.read(written), { onNone: () => "", onSome: Struct.get("country") }),
                    }
                  : address,
            }),
        },
        {
          label: profile.taxId,
          hint: known === null ? profile.taxIdHint : profile.taxIdState[known],
          isDemanded,
        },
      ),
    company.value !== null &&
      fields.text({ ...company, value: company.value }, { label: register.companyName, autocomplete: "organization" }),
  );
};

/** Whom the account is for. What else belongs to it, such as how they sign in, stands around these. */
export const AccountFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  visit: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Cell<OpeningWritten, Whole>,
) => {
  const inquiry = CompanyFields(h, texts, visit, fields, account);
  const company = companyIn(visit, account);
  return h.div.class("stack").children(
    PersonFields(h, words, texts, visit, fields, account, PlaceFields(h, words, texts, visit, fields, account)),
    // Where there has to be one, nobody is asked whether.
    !demands(visit.site, "company") &&
      fields.switched(company, { label: texts.entrance.register.company, start: "", isSwitch: true }, () => inquiry),
    (company.value === null || demands(visit.site, "company")) && inquiry,
  );
};

/** The address that is known to be theirs. */
export const Confirmed = <M>(
  h: Html.H<M>,
  { messages }: Pick<Wording, "messages">,
  texts: CustomerTexts,
  email: string,
) =>
  Facts(h, [
    [
      messages.entrance.signIn.email,
      h.span
        .class("row")
        .children(
          h.span(email),
          h.span.class("with-icon").children(Icon(h, "check"), h.span(texts.entrance.register.confirmed)),
        ),
    ],
  ]);

/** Whether they want news and offers, if the operator asks for that. How many of them, each mail with some lets them choose. */
export const ConsentField = <M, Whole extends object>(
  { account: { profile } }: CustomerTexts,
  words: Wording,
  { site: { consent } }: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Cell<OpeningWritten, Whole>,
) => {
  const { path, set, value } = at(account, "marketing");
  return (
    consent.isAsked &&
    fields.checkbox(
      { path, value: value !== "none", set: (isWanted) => set(isWanted ? "all" : "none") },
      { label: words.translate(consent.text) || profile.marketing },
    )
  );
};
