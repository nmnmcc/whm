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
    about:
      "An access point in Belgium with a documented API. A sandbox company there sends every document to its own e-mail address instead of through Peppol.",
    settings: {
      apiKey: {
        label: "API key",
        hint: "In e-invoice.be under API settings of the company. With the key of a sandbox company, every document goes by e-mail to the company instead of through Peppol.",
      },
    },
  }),
  "zh-Hans": words({
    label: "e-invoice.be",
    about:
      "位于比利时、API 有公开文档的接入点。那里的沙盒公司会把每份单据发送到自己的电子邮件地址，而不是通过 Peppol 发送。",
    settings: {
      apiKey: {
        label: "API 密钥",
        hint: "在 e-invoice.be 中该公司的 API settings 下。使用沙盒公司的密钥时，每份单据都通过电子邮件发送给该公司，而不经由 Peppol。",
      },
    },
  }),
  "zh-Hant": words({
    label: "e-invoice.be",
    about:
      "位於比利時、API 有公開文件的存取點。那裡的沙箱公司會把每份單據傳送到自己的電子郵件地址，而不是透過 Peppol 傳送。",
    settings: {
      apiKey: {
        label: "API 金鑰",
        hint: "在 e-invoice.be 中該公司的 API settings 下。使用沙箱公司的金鑰時，每份單據都透過電子郵件寄給該公司，而不經由 Peppol。",
      },
    },
  }),
  ja: words({
    label: "e-invoice.be",
    about:
      "API が公開されているベルギーのアクセスポイントです。サンドボックスの会社は、すべての書類を Peppol ではなく自社のメールアドレスに送信します。",
    settings: {
      apiKey: {
        label: "API キー",
        hint: "e-invoice.be の会社の API settings にあります。サンドボックスの会社のキーでは、すべての書類が Peppol ではなくメールで会社に送られます。",
      },
    },
  }),
  de: words({
    label: "e-invoice.be",
    about:
      "Ein Zugangspunkt in Belgien mit dokumentierter API. Ein Sandbox-Unternehmen sendet dort jedes Dokument an seine eigene E-Mail-Adresse statt über Peppol.",
    settings: {
      apiKey: {
        label: "API-Schlüssel",
        hint: "In e-invoice.be unter API settings des Unternehmens. Mit dem Schlüssel eines Sandbox-Unternehmens geht jedes Dokument per E-Mail an das Unternehmen statt über Peppol.",
      },
    },
  }),
  fr: words({
    label: "e-invoice.be",
    about:
      "Un point d’accès en Belgique dont l’API est documentée. Une entreprise sandbox y envoie chaque document à sa propre adresse e-mail au lieu de passer par Peppol.",
    settings: {
      apiKey: {
        label: "Clé API",
        hint: "Dans e-invoice.be, sous API settings de l’entreprise. Avec la clé d’une entreprise sandbox, chaque document part par e-mail vers l’entreprise au lieu de passer par Peppol.",
      },
    },
  }),
  "pt-BR": words({
    label: "e-invoice.be",
    about:
      "Um ponto de acesso na Bélgica com API documentada. Uma empresa sandbox de lá envia cada documento ao próprio endereço de e-mail em vez de pelo Peppol.",
    settings: {
      apiKey: {
        label: "Chave de API",
        hint: "No e-invoice.be, em API settings da empresa. Com a chave de uma empresa sandbox, cada documento vai por e-mail para a empresa em vez de passar pelo Peppol.",
      },
    },
  }),
});
