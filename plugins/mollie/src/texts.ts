/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { mollie: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Mollie",
    about: "Cards and other payment methods, renewals from the saved one",
    pay: "Pay online",
    settings: {
      keepMethods: {
        label: "Keep payment methods for renewals",
      },
      apiKey: {
        label: "API key",
        hint: "Developers › API keys",
      },
    },
  }),
  "zh-Hans": words({
    label: "Mollie",
    about: "银行卡及其他付款方式，续费从已保存的付款方式扣款",
    pay: "在线支付",
    settings: {
      keepMethods: {
        label: "保存付款方式用于续费",
      },
      apiKey: {
        label: "API 密钥",
      },
    },
  }),
  "zh-Hant": words({
    label: "Mollie",
    about: "銀行卡及其他付款方式，續費從已儲存的付款方式扣款",
    pay: "線上付款",
    settings: {
      keepMethods: {
        label: "儲存付款方式以供續約",
      },
      apiKey: {
        label: "API 金鑰",
      },
    },
  }),
  ja: words({
    label: "Mollie",
    about: "カードなどの支払い方法、更新は保存済みの支払い方法から",
    pay: "オンラインで支払う",
    settings: {
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
      },
      apiKey: {
        label: "API キー",
      },
    },
  }),
  de: words({
    label: "Mollie",
    about: "Karten und weitere Zahlungsarten, Verlängerungen über die gespeicherte Zahlungsart",
    pay: "Online bezahlen",
    settings: {
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
      },
      apiKey: {
        label: "API-Schlüssel",
      },
    },
  }),
  fr: words({
    label: "Mollie",
    about: "Cartes et autres moyens de paiement, renouvellements sur le moyen enregistré",
    pay: "Payer en ligne",
    settings: {
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
      },
      apiKey: {
        label: "Clé API",
      },
    },
  }),
  "pt-BR": words({
    label: "Mollie",
    about: "Cartões e outras formas de pagamento, renovações na forma salva",
    pay: "Pagar online",
    settings: {
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
      },
      apiKey: {
        label: "Chave de API",
      },
    },
  }),
});
