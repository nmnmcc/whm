/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { banktransfer: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Bank transfer",
    about: "Receipts entered by staff",
    pay: "Pay by bank transfer",
    settings: {
      instructions: {
        label: "Payment instructions",
        hint: "Bank, account holder, account number",
      },
    },
  }),
  "zh-Hans": words({
    label: "银行转账",
    about: "由员工登记到账",
    pay: "通过银行转账付款",
    settings: {
      instructions: { label: "付款说明", hint: "开户行、户名、账号" },
    },
  }),
  "zh-Hant": words({
    label: "銀行轉帳",
    about: "由員工登記到帳",
    pay: "以銀行轉帳付款",
    settings: {
      instructions: { label: "付款說明", hint: "銀行、戶名、帳號" },
    },
  }),
  ja: words({
    label: "銀行振込",
    about: "入金はスタッフが登録",
    pay: "銀行振込で支払う",
    settings: {
      instructions: {
        label: "お支払いのご案内",
        hint: "銀行、口座名義、口座番号",
      },
    },
  }),
  de: words({
    label: "Überweisung",
    about: "Zahlungseingänge vom Team eingetragen",
    pay: "Per Überweisung bezahlen",
    settings: {
      instructions: {
        label: "Zahlungshinweise",
        hint: "Bank, Kontoinhaber, Kontonummer",
      },
    },
  }),
  fr: words({
    label: "Virement bancaire",
    about: "Encaissements saisis par l’équipe",
    pay: "Payer par virement",
    settings: {
      instructions: {
        label: "Instructions de paiement",
        hint: "Banque, titulaire, numéro de compte",
      },
    },
  }),
  "pt-BR": words({
    label: "Transferência bancária",
    about: "Recebimentos registrados pela equipe",
    pay: "Pagar por transferência bancária",
    settings: {
      instructions: {
        label: "Instruções de pagamento",
        hint: "Banco, titular, número da conta",
      },
    },
  }),
});
