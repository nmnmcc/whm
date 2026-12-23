/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { authorizenet: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Authorize.net",
    about: "Cards and bank accounts, renewals from the saved one",
    pay: "Pay by card or bank account",
    settings: {
      apiLoginId: {
        label: "API login ID",
        hint: "Account › Settings › API Credentials and Keys",
      },
      currency: {
        label: "Currency",
        hint: "Of the account at Authorize.net",
      },
      sandbox: { label: "Test environment", hint: "apitest.authorize.net" },
      keepMethods: {
        label: "Keep payment methods for renewals",
      },
      transactionKey: { label: "Transaction key" },
    },
  }),
  "zh-Hans": words({
    label: "Authorize.net",
    about: "银行卡和银行账户，续费从已保存的付款方式扣款",
    pay: "使用银行卡或银行账户付款",
    settings: {
      apiLoginId: {
        label: "API 登录 ID",
      },
      currency: {
        label: "货币",
        hint: "Authorize.net 账户的币种",
      },
      sandbox: { label: "测试环境" },
      keepMethods: {
        label: "保存付款方式用于续费",
      },
      transactionKey: { label: "交易密钥" },
    },
  }),
  "zh-Hant": words({
    label: "Authorize.net",
    about: "銀行卡和銀行帳戶，續費從已儲存的付款方式扣款",
    pay: "使用信用卡或銀行帳戶付款",
    settings: {
      apiLoginId: {
        label: "API 登入 ID",
      },
      currency: {
        label: "貨幣",
        hint: "Authorize.net 帳戶的幣別",
      },
      sandbox: { label: "測試環境" },
      keepMethods: {
        label: "儲存付款方式以供續約",
      },
      transactionKey: { label: "交易金鑰" },
    },
  }),
  ja: words({
    label: "Authorize.net",
    about: "カードと銀行口座、更新は保存済みの支払い方法から",
    pay: "カードまたは銀行口座で支払う",
    settings: {
      apiLoginId: {
        label: "API ログイン ID",
      },
      currency: {
        label: "通貨",
        hint: "Authorize.net のアカウントの通貨",
      },
      sandbox: { label: "テスト環境" },
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
      },
      transactionKey: { label: "トランザクションキー" },
    },
  }),
  de: words({
    label: "Authorize.net",
    about: "Karten und Bankkonten, Verlängerungen über die gespeicherte Zahlungsart",
    pay: "Per Karte oder Bankkonto bezahlen",
    settings: {
      apiLoginId: {
        label: "API-Login-ID",
      },
      currency: {
        label: "Währung",
        hint: "Die des Kontos bei Authorize.net",
      },
      sandbox: { label: "Testumgebung" },
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
      },
      transactionKey: { label: "Transaction Key" },
    },
  }),
  fr: words({
    label: "Authorize.net",
    about: "Cartes et comptes bancaires, renouvellements sur le moyen enregistré",
    pay: "Payer par carte ou compte bancaire",
    settings: {
      apiLoginId: {
        label: "Identifiant de connexion API",
      },
      currency: {
        label: "Devise",
        hint: "Celle du compte Authorize.net",
      },
      sandbox: {
        label: "Environnement de test",
      },
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
      },
      transactionKey: { label: "Clé de transaction" },
    },
  }),
  "pt-BR": words({
    label: "Authorize.net",
    about: "Cartões e contas bancárias, renovações na forma salva",
    pay: "Pagar com cartão ou conta bancária",
    settings: {
      apiLoginId: {
        label: "ID de login da API",
      },
      currency: {
        label: "Moeda",
        hint: "A da conta na Authorize.net",
      },
      sandbox: { label: "Ambiente de testes" },
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
      },
      transactionKey: { label: "Chave de transação" },
    },
  }),
});
