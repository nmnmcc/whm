/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  accessPoints: { einvoicebe: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "e-invoice.be",
    about: "Access point in Belgium",
    settings: {
      apiKey: {
        label: "API key",
        hint: "In e-invoice.be under API settings of the company. With the key of a sandbox company, every document goes by e-mail to the company instead of through Peppol.",
      },
    },
  }),
  "zh-Hans": words({
    label: "e-invoice.be",
    about: "比利时的接入点",
    settings: {
      apiKey: {
        label: "API 密钥",
        hint: "在 e-invoice.be 中该公司的 API settings 下。使用沙盒公司的密钥时，每份单据都通过电子邮件发送给该公司，而不经由 Peppol。",
      },
    },
  }),
  "zh-Hant": words({
    label: "e-invoice.be",
    about: "比利時的存取點",
    settings: {
      apiKey: {
        label: "API 金鑰",
        hint: "在 e-invoice.be 中該公司的 API settings 下。使用沙箱公司的金鑰時，每份單據都透過電子郵件寄給該公司，而不經由 Peppol。",
      },
    },
  }),
  ja: words({
    label: "e-invoice.be",
    about: "ベルギーのアクセスポイント",
    settings: {
      apiKey: {
        label: "API キー",
        hint: "e-invoice.be の会社の API settings にあります。サンドボックスの会社のキーでは、すべての書類が Peppol ではなくメールで会社に送られます。",
      },
    },
  }),
  de: words({
    label: "e-invoice.be",
    about: "Zugangspunkt in Belgien",
    settings: {
      apiKey: {
        label: "API-Schlüssel",
        hint: "In e-invoice.be unter API settings des Unternehmens. Mit dem Schlüssel eines Sandbox-Unternehmens geht jedes Dokument per E-Mail an das Unternehmen statt über Peppol.",
      },
    },
  }),
  fr: words({
    label: "e-invoice.be",
    about: "Point d’accès en Belgique",
    settings: {
      apiKey: {
        label: "Clé API",
        hint: "Dans e-invoice.be, sous API settings de l’entreprise. Avec la clé d’une entreprise sandbox, chaque document part par e-mail vers l’entreprise au lieu de passer par Peppol.",
      },
    },
  }),
  "pt-BR": words({
    label: "e-invoice.be",
    about: "Ponto de acesso na Bélgica",
    settings: {
      apiKey: {
        label: "Chave de API",
        hint: "No e-invoice.be, em API settings da empresa. Com a chave de uma empresa sandbox, cada documento vai por e-mail para a empresa em vez de passar pelo Peppol.",
      },
    },
  }),
});
