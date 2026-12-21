/** Search engines, the service that counts visits, and the script of another maker. */
import { Array, Match } from "effect";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { nameOfStatistics, StatisticsService } from "#domain/Others";
import type { SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Values = typeof SettingsForm.Encoded;
type Statistics = NonNullable<Values["statistics"]>;
type Script = NonNullable<Values["ownScript"]>;
type Texts = StaffTexts["setup"]["settings"]["others"];

const blank: { readonly [K in StatisticsService]: Extract<Statistics, { readonly _tag: K }> } = {
  Google: { _tag: "Google", measurementId: "" },
  Matomo: { _tag: "Matomo", url: "", site: 1 },
  Plausible: { _tag: "Plausible", url: "https://plausible.io", domain: "" },
};

const blankScript: Script = { name: "", code: "", hosts: [], asks: true, styles: false, identifies: false };

const statisticsFields = <M>(
  fields: Fields.Fields<M, Values>,
  own: Texts,
  { path, set, value }: Form.Cell<Statistics, Values>,
) => {
  const narrowed = <A extends Statistics>(variant: A): Form.Cell<A, Values> => ({ path, set, value: variant });
  const address = { label: own.url, hint: own.urlHint, type: "url" } as const;
  return Match.valueTags(value, {
    Google: (google) => [fields.text(Form.at(narrowed(google), "measurementId"), { label: own.measurementId })],
    Matomo: (matomo) => [
      fields.text(Form.at(narrowed(matomo), "url"), address),
      fields.integer(Form.at(narrowed(matomo), "site"), { label: own.site }),
    ],
    Plausible: (plausible) => [
      fields.text(Form.at(narrowed(plausible), "url"), address),
      fields.text(Form.at(narrowed(plausible), "domain"), { label: own.domain }),
    ],
  });
};

const scriptFields = <M>(fields: Fields.Fields<M, Values>, own: Texts, cell: Form.Cell<Script, Values>) => [
  fields.text(Form.at(cell, "name"), { label: own.scriptName, hint: own.scriptNameHint }),
  fields.area(Form.at(cell, "code"), { label: own.code, hint: own.codeHint, rows: 8 }),
  fields.lines(Form.at(cell, "hosts"), { label: own.hosts, hint: own.hostsHint, rows: 3 }),
  fields.checkbox(Form.at(cell, "asks"), { label: own.asks }),
  fields.checkbox(Form.at(cell, "styles"), { label: own.styles, hint: own.stylesHint }),
  fields.checkbox(Form.at(cell, "identifies"), { label: own.identifies, hint: own.identifiesHint }),
];

export const webFields = <M>(
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  said: (name: keyof Values) => Fields.Labelled,
) => {
  const { groups, others: own } = texts.setup.settings;
  const { cell } = fields;
  const statistics = cell("statistics");
  const script = cell("ownScript");
  return [
    fields.group("found", { label: groups.found }, fields.checkbox(cell("indexed"), said("indexed"))),
    fields.group(
      "others",
      { label: groups.others },
      fields.select(
        {
          path: "statistics._tag",
          value: statistics.value?._tag ?? "none",
          set: (kind) => statistics.set(kind === "none" ? null : blank[kind]),
        },
        {
          ...said("statistics"),
          options: [
            { value: "none", label: own.none },
            ...Array.map(StatisticsService.literals, (value) => ({ value, label: nameOfStatistics[value] })),
          ],
        },
      ),
      ...(statistics.value === null
        ? []
        : [
            ...statisticsFields(fields, own, { ...statistics, value: statistics.value }),
            fields.checkbox(cell("statisticsAsks"), said("statisticsAsks")),
          ]),
      fields.checkbox(
        { path: "ownScript", value: script.value !== null, set: (isOn) => script.set(isOn ? blankScript : null) },
        said("ownScript"),
      ),
      ...(script.value === null ? [] : scriptFields(fields, own, { ...script, value: script.value })),
    ),
    fields.group(
      "websites",
      { label: groups.websites },
      fields.lines(cell("websites"), { ...said("websites"), rows: 2 }),
    ),
  ];
};
