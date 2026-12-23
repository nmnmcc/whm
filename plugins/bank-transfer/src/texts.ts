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
        hint: "Bank, account holder, account number or IBAN, and whatever else is needed for the transfer.",
      },
    },
  }),
  "zh-Hans": words({
    label: "银行转账",
    about: "由员工登记到账",
    pay: "通过银行转账付款",
    settings: {
      instructions: { label: "付款说明", hint: "开户行、户名、账号或 IBAN，以及转账所需的其他信息。" },
    },
  }),
  "zh-Hant": words({
    label: "銀行轉帳",
    about: "由員工登記到帳",
    pay: "以銀行轉帳付款",
    settings: {
      instructions: { label: "付款說明", hint: "銀行、戶名、帳號或 IBAN，以及轉帳所需的其他資料。" },
    },
  }),
  ja: words({
    label: "銀行振込",
    about: "入金はスタッフが登録",
    pay: "銀行振込で支払う",
    settings: {
      instructions: {
        label: "お支払いのご案内",
        hint: "銀行名、支店名、口座名義、口座番号または IBAN など、振込に必要な情報を入力してください。",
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
        hint: "Bank, Name des Kontos, IBAN oder Kontonummer und was sonst für die Überweisung nötig ist.",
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
        hint: "Banque, titulaire, IBAN ou numéro de compte, et tout ce qui est nécessaire pour effectuer le virement.",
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
        hint: "Banco, titular, agência e número da conta ou IBAN, e o que mais for necessário para a transferência.",
      },
    },
  }),
});
