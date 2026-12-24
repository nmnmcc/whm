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
      holder: { label: "Account holder" },
      account: { label: "Account number", hint: "IBAN, or what your country has instead" },
      bank: { label: "Bank", hint: "With the branch where banks ask for it" },
      bic: { label: "BIC", hint: "Where banks abroad ask for it" },
      instructions: { label: "Further instructions", hint: "What else the customer has to know" },
    },
  }),
  "zh-Hans": words({
    label: "银行转账",
    about: "由员工登记到账",
    pay: "通过银行转账付款",
    settings: {
      holder: { label: "收款人" },
      account: { label: "账号", hint: "IBAN 或所在国家使用的账号" },
      bank: { label: "开户行", hint: "银行要求时写明支行" },
      bic: { label: "BIC", hint: "境外银行要求时填写" },
      instructions: { label: "其他说明", hint: "客户还需要知道的内容" },
    },
  }),
  "zh-Hant": words({
    label: "銀行轉帳",
    about: "由員工登記到帳",
    pay: "以銀行轉帳付款",
    settings: {
      holder: { label: "收款人" },
      account: { label: "帳號", hint: "IBAN 或所在國家使用的帳號" },
      bank: { label: "銀行", hint: "銀行要求時寫明分行" },
      bic: { label: "BIC", hint: "境外銀行要求時填寫" },
      instructions: { label: "其他說明", hint: "客戶還需要知道的內容" },
    },
  }),
  ja: words({
    label: "銀行振込",
    about: "入金はスタッフが登録",
    pay: "銀行振込で支払う",
    settings: {
      holder: { label: "口座名義" },
      account: { label: "口座番号", hint: "普通・当座の別と番号、または IBAN" },
      bank: { label: "銀行", hint: "支店名まで" },
      bic: { label: "BIC", hint: "海外からの振込で必要な場合" },
      instructions: { label: "その他のご案内", hint: "ほかにお客様に伝えること" },
    },
  }),
  de: words({
    label: "Überweisung",
    about: "Zahlungseingänge vom Team eingetragen",
    pay: "Per Überweisung bezahlen",
    settings: {
      holder: { label: "Kontoinhaber" },
      account: { label: "Kontonummer", hint: "IBAN oder was im Land stattdessen gilt" },
      bank: { label: "Bank", hint: "Mit Filiale, wo Banken danach fragen" },
      bic: { label: "BIC", hint: "Wo Banken im Ausland danach fragen" },
      instructions: { label: "Weitere Hinweise", hint: "Was Kunden sonst wissen müssen" },
    },
  }),
  fr: words({
    label: "Virement bancaire",
    about: "Encaissements saisis par l’équipe",
    pay: "Payer par virement",
    settings: {
      holder: { label: "Titulaire du compte" },
      account: { label: "Numéro de compte", hint: "IBAN, ou l’équivalent dans votre pays" },
      bank: { label: "Banque", hint: "Avec l’agence, si les banques la demandent" },
      bic: { label: "BIC", hint: "Si les banques étrangères le demandent" },
      instructions: { label: "Autres instructions", hint: "Ce que le client doit encore savoir" },
    },
  }),
  "pt-BR": words({
    label: "Transferência bancária",
    about: "Recebimentos registrados pela equipe",
    pay: "Pagar por transferência bancária",
    settings: {
      holder: { label: "Titular da conta" },
      account: { label: "Número da conta", hint: "IBAN ou o equivalente no seu país" },
      bank: { label: "Banco", hint: "Com a agência, se os bancos a pedirem" },
      bic: { label: "BIC", hint: "Se bancos do exterior o pedirem" },
      instructions: { label: "Outras instruções", hint: "O que mais o cliente precisa saber" },
    },
  }),
});
