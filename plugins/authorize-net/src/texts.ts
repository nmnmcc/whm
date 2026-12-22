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
    about:
      "Customers pay by card or bank account on a page of Authorize.net. With kept payment methods, renewals are charged to the card or bank account that the customer saves there.",
    pay: "Pay by card or bank account",
    settings: {
      apiLoginId: {
        label: "API login ID",
        hint: "In the Merchant Interface under Account › Settings › API Credentials and Keys, together with a new transaction key.",
      },
      currency: {
        label: "Currency",
        hint: "The one currency of your account at Authorize.net. Invoices in others can only be paid with it if the way converts them.",
      },
      sandbox: { label: "Test environment", hint: "Uses apitest.authorize.net, which requires a separate account." },
      keepMethods: {
        label: "Keep payment methods for renewals",
        hint: "Saved cards and bank accounts are kept in customer profiles at Authorize.net, and renewals are then charged automatically.",
      },
      transactionKey: { label: "Transaction key" },
    },
  }),
  "zh-Hans": words({
    label: "Authorize.net",
    about:
      "客户在 Authorize.net 的页面上使用银行卡或银行账户付款。保存付款方式后，续费将从客户在那里保存的银行卡或银行账户扣款。",
    pay: "使用银行卡或银行账户付款",
    settings: {
      apiLoginId: {
        label: "API 登录 ID",
        hint: "在 Merchant Interface 的 Account › Settings › API Credentials and Keys 中，与新的交易密钥一起获取。",
      },
      currency: {
        label: "货币",
        hint: "您在 Authorize.net 账户的唯一货币。其他货币的账单只有在此付款方式进行换算时才能用它支付。",
      },
      sandbox: { label: "测试环境", hint: "使用 apitest.authorize.net，需要单独的账户。" },
      keepMethods: {
        label: "保存付款方式用于续费",
        hint: "保存的银行卡和银行账户存放在 Authorize.net 的客户档案中，续费随后会自动扣款。",
      },
      transactionKey: { label: "交易密钥" },
    },
  }),
  "zh-Hant": words({
    label: "Authorize.net",
    about:
      "客戶在 Authorize.net 的頁面上使用信用卡或銀行帳戶付款。儲存付款方式後，續約費用將從客戶在那裡儲存的信用卡或銀行帳戶扣款。",
    pay: "使用信用卡或銀行帳戶付款",
    settings: {
      apiLoginId: {
        label: "API 登入 ID",
        hint: "在 Merchant Interface 的 Account › Settings › API Credentials and Keys 中，與新的交易金鑰一起取得。",
      },
      currency: {
        label: "貨幣",
        hint: "您在 Authorize.net 帳戶的唯一貨幣。其他貨幣的帳單只有在此付款方式進行換算時才能用它支付。",
      },
      sandbox: { label: "測試環境", hint: "使用 apitest.authorize.net，需要另外的帳戶。" },
      keepMethods: {
        label: "儲存付款方式以供續約",
        hint: "儲存的信用卡和銀行帳戶存放在 Authorize.net 的客戶檔案中，續約費用隨後會自動扣款。",
      },
      transactionKey: { label: "交易金鑰" },
    },
  }),
  ja: words({
    label: "Authorize.net",
    about:
      "顧客は Authorize.net のページでカードまたは銀行口座で支払います。お支払い方法を保存する場合、更新料金は顧客がそこで保存したカードまたは銀行口座に請求されます。",
    pay: "カードまたは銀行口座で支払う",
    settings: {
      apiLoginId: {
        label: "API ログイン ID",
        hint: "Merchant Interface の Account › Settings › API Credentials and Keys で、新しいトランザクションキーと一緒に確認できます。",
      },
      currency: {
        label: "通貨",
        hint: "Authorize.net のアカウントで使える唯一の通貨です。ほかの通貨の請求書は、この支払い方法で換算する場合にだけ支払えます。",
      },
      sandbox: { label: "テスト環境", hint: "apitest.authorize.net を使います。別のアカウントが必要です。" },
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
        hint: "保存されたカードと銀行口座は Authorize.net の顧客プロファイルに保管され、更新料金は自動で請求されます。",
      },
      transactionKey: { label: "トランザクションキー" },
    },
  }),
  de: words({
    label: "Authorize.net",
    about:
      "Ihre Kundschaft bezahlt per Karte oder Bankkonto auf einer Seite von Authorize.net. Mit gespeicherten Zahlungsmitteln werden Verlängerungen von der Karte oder dem Bankkonto abgebucht, die dort gespeichert sind.",
    pay: "Per Karte oder Bankkonto bezahlen",
    settings: {
      apiLoginId: {
        label: "API-Login-ID",
        hint: "Im Merchant Interface unter Account › Settings › API Credentials and Keys, zusammen mit einem neuen Transaction Key.",
      },
      currency: {
        label: "Währung",
        hint: "Die eine Währung Ihres Kontos bei Authorize.net. Rechnungen in anderen Währungen lassen sich damit nur bezahlen, wenn die Zahlungsart sie umrechnet.",
      },
      sandbox: { label: "Testumgebung", hint: "Verwendet apitest.authorize.net, wofür ein eigenes Konto nötig ist." },
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
        hint: "Gespeicherte Karten und Bankkonten werden in Kundenprofilen bei Authorize.net aufbewahrt, und Verlängerungen werden dann automatisch abgebucht.",
      },
      transactionKey: { label: "Transaction Key" },
    },
  }),
  fr: words({
    label: "Authorize.net",
    about:
      "Les clients paient par carte ou compte bancaire sur une page d’Authorize.net. Avec les moyens de paiement conservés, les renouvellements sont prélevés sur la carte ou le compte bancaire que le client y enregistre.",
    pay: "Payer par carte ou compte bancaire",
    settings: {
      apiLoginId: {
        label: "Identifiant de connexion API",
        hint: "Dans la Merchant Interface, sous Account › Settings › API Credentials and Keys, avec une nouvelle clé de transaction.",
      },
      currency: {
        label: "Devise",
        hint: "La seule devise de votre compte chez Authorize.net. Les factures dans une autre devise ne peuvent être payées ainsi que si ce moyen les convertit.",
      },
      sandbox: {
        label: "Environnement de test",
        hint: "Utilise apitest.authorize.net, qui demande un compte distinct.",
      },
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
        hint: "Les cartes et comptes bancaires enregistrés sont conservés dans des profils clients chez Authorize.net, et les renouvellements sont alors prélevés automatiquement.",
      },
      transactionKey: { label: "Clé de transaction" },
    },
  }),
  "pt-BR": words({
    label: "Authorize.net",
    about:
      "Os clientes pagam com cartão ou conta bancária em uma página do Authorize.net. Com formas de pagamento guardadas, as renovações são cobradas no cartão ou na conta bancária que o cliente salvar lá.",
    pay: "Pagar com cartão ou conta bancária",
    settings: {
      apiLoginId: {
        label: "ID de login da API",
        hint: "Na Merchant Interface, em Account › Settings › API Credentials and Keys, junto com uma nova chave de transação.",
      },
      currency: {
        label: "Moeda",
        hint: "A única moeda da sua conta no Authorize.net. Faturas em outras moedas só podem ser pagas assim se essa forma as converter.",
      },
      sandbox: { label: "Ambiente de testes", hint: "Usa apitest.authorize.net, que exige uma conta separada." },
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
        hint: "Cartões e contas bancárias salvos ficam em perfis de cliente no Authorize.net, e as renovações passam a ser cobradas automaticamente.",
      },
      transactionKey: { label: "Chave de transação" },
    },
  }),
});
