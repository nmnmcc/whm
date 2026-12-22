/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  authorities: { vies: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "VIES",
    about:
      "Knows the numbers of all member states of the European Union, and those of Northern Ireland, which begin with XI. You need no account. If your own VAT number is in the settings, each answer comes with a reference that proves your question.",
    settings: {},
  }),
  "zh-Hans": words({
    label: "VIES",
    about:
      "掌握欧盟所有成员国的税号，以及以 XI 开头的北爱尔兰税号。无需账户。如果设置中填有您自己的增值税号，每次答复都会附带可证明查询的编号。",
    settings: {},
  }),
  "zh-Hant": words({
    label: "VIES",
    about:
      "掌握歐盟所有成員國的稅號，以及以 XI 開頭的北愛爾蘭稅號。無需帳戶。如果設定中填有您自己的增值稅號，每次答覆都會附帶可證明查詢的編號。",
    settings: {},
  }),
  ja: words({
    label: "VIES",
    about:
      "EU 全加盟国の番号と、XI で始まる北アイルランドの番号を扱います。アカウントは不要です。設定に自社の VAT 番号があれば、照会を証明する参照番号が回答に付きます。",
    settings: {},
  }),
  de: words({
    label: "VIES",
    about:
      "Kennt die Nummern aller Mitgliedstaaten der Europäischen Union und die von Nordirland, die mit XI beginnen. Sie brauchen kein Konto. Steht Ihre eigene USt-IdNr. in den Einstellungen, hat jede Antwort ein Aktenzeichen, das Ihre Anfrage beweist.",
    settings: {},
  }),
  fr: words({
    label: "VIES",
    about:
      "Connaît les numéros de tous les États membres de l’Union européenne et ceux d’Irlande du Nord, qui commencent par XI. Aucun compte n’est nécessaire. Si votre propre numéro de TVA figure dans les paramètres, chaque réponse porte une référence qui prouve votre demande.",
    settings: {},
  }),
  "pt-BR": words({
    label: "VIES",
    about:
      "Conhece os números de todos os Estados-membros da União Europeia e os da Irlanda do Norte, que começam com XI. Não é preciso ter conta. Se o seu próprio número de IVA estiver nas configurações, cada resposta traz uma referência que comprova a consulta.",
    settings: {},
  }),
});
