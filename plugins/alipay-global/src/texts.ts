/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(
  module: Module,
  /** Under a code to scan, with Alipay and with AlipayHK. */
  scan: { readonly alipay: string; readonly alipayHk: string },
) => ({ about: module.about, gateways: { "alipay-global": module }, scan });

export const texts = Plugin.texts({
  en: words(
    {
      label: "Alipay through Antom",
      about:
        "Customers pay with Alipay, or with AlipayHK in Hong Kong, through Antom: they scan a code on a computer, or open the app on a telephone.",
      pay: "Pay with Alipay",
      settings: {
        clientId: {
          label: "Client ID",
          hint: "Shown in Antom Dashboard under Developer › Quick start. One of the test mode begins with SANDBOX_.",
        },
        privateKey: {
          label: "Private key",
          hint: "Yours, which Antom Dashboard shows only once, when it generates the keys under Developer › Key configuration.",
        },
        antomPublicKey: {
          label: "Antom public key",
          hint: "Shown in Antom Dashboard under Developer › Key configuration.",
        },
        region: {
          label: "Region",
          hint: "That of the domain of the API, which Antom gives with the account.",
          choices: {
            asia: "Asia",
            northAmerica: "North America",
            unitedStates: "North America, merchants in the United States",
            europe: "Europe",
          },
        },
        settlementCurrency: {
          label: "Settlement currency",
          hint: "That of the contract with Antom. Invoices in another currency are converted to it.",
        },
        keepAccounts: {
          label: "Keep Alipay accounts",
          hint: "Customers authorise Tokenized Payment once in Alipay, and renewals are charged to the account without them. Antom must have enabled it.",
        },
      },
    },
    { alipay: "Scan the code with Alipay.", alipayHk: "Scan the code with AlipayHK." },
  ),
  "zh-Hans": words(
    {
      label: "支付宝（Antom）",
      about: "客户通过 Antom 使用支付宝付款，在香港则使用 AlipayHK：在电脑上扫码，或在手机上打开应用。",
      pay: "使用支付宝付款",
      settings: {
        clientId: {
          label: "客户端 ID（Client ID）",
          hint: "显示在 Antom Dashboard 的“Developer › Quick start”中。测试模式的客户端 ID 以 SANDBOX_ 开头。",
        },
        privateKey: {
          label: "私钥",
          hint: "您自己的私钥。Antom Dashboard 在“Developer › Key configuration”中生成密钥时，仅显示一次。",
        },
        antomPublicKey: { label: "Antom 公钥", hint: "显示在 Antom Dashboard 的“Developer › Key configuration”中。" },
        region: {
          label: "区域",
          hint: "即 API 域名所在的区域，由 Antom 随账号提供。",
          choices: { asia: "亚洲", northAmerica: "北美", unitedStates: "北美（美国商户）", europe: "欧洲" },
        },
        settlementCurrency: { label: "结算货币", hint: "与 Antom 签约时约定的货币。其他货币的账单会换算为该货币。" },
        keepAccounts: {
          label: "保存支付宝账户",
          hint: "客户在支付宝中授权一次代扣（Tokenized Payment）后，续费将直接从其账户扣款，无需客户操作。须由 Antom 开通此功能。",
        },
      },
    },
    { alipay: "请用支付宝扫码。", alipayHk: "请用 AlipayHK 扫码。" },
  ),
  "zh-Hant": words(
    {
      label: "支付寶（Antom）",
      about: "客戶透過 Antom 使用支付寶付款，在香港則使用 AlipayHK：在電腦上掃碼，或在手機上開啟應用程式。",
      pay: "使用支付寶付款",
      settings: {
        clientId: {
          label: "用戶端 ID（Client ID）",
          hint: "顯示於 Antom Dashboard 的「Developer › Quick start」中。測試模式的用戶端 ID 以 SANDBOX_ 開頭。",
        },
        privateKey: {
          label: "私鑰",
          hint: "您自己的私鑰。Antom Dashboard 在「Developer › Key configuration」中產生金鑰時，只會顯示一次。",
        },
        antomPublicKey: { label: "Antom 公鑰", hint: "顯示於 Antom Dashboard 的「Developer › Key configuration」中。" },
        region: {
          label: "區域",
          hint: "即 API 網域所在的區域，由 Antom 隨帳號提供。",
          choices: { asia: "亞洲", northAmerica: "北美", unitedStates: "北美（美國商戶）", europe: "歐洲" },
        },
        settlementCurrency: { label: "結算貨幣", hint: "與 Antom 簽約時約定的貨幣。其他貨幣的帳單會換算為此貨幣。" },
        keepAccounts: {
          label: "保存支付寶帳戶",
          hint: "客戶在支付寶中授權一次代扣（Tokenized Payment）後，續費將直接從其帳戶扣款，無需客戶操作。須由 Antom 開通此功能。",
        },
      },
    },
    { alipay: "請用支付寶掃碼。", alipayHk: "請用 AlipayHK 掃碼。" },
  ),
  ja: words(
    {
      label: "Alipay（アリペイ）・Antom 経由",
      about:
        "顧客は Antom を通じて Alipay（アリペイ）で、香港では AlipayHK で支払います。パソコンではコードを読み取り、スマートフォンではアプリを開きます。",
      pay: "Alipay（アリペイ）で支払う",
      settings: {
        clientId: {
          label: "クライアント ID",
          hint: "Antom Dashboard の「Developer › Quick start」に表示されます。テストモードのものは SANDBOX_ で始まります。",
        },
        privateKey: {
          label: "秘密鍵",
          hint: "お客様ご自身の秘密鍵です。Antom Dashboard の「Developer › Key configuration」で鍵を生成したときに一度だけ表示されます。",
        },
        antomPublicKey: {
          label: "Antom の公開鍵",
          hint: "Antom Dashboard の「Developer › Key configuration」に表示されます。",
        },
        region: {
          label: "地域",
          hint: "API のドメインの地域です。アカウントとともに Antom から案内されます。",
          choices: { asia: "アジア", northAmerica: "北米", unitedStates: "北米（米国の加盟店）", europe: "ヨーロッパ" },
        },
        settlementCurrency: {
          label: "精算通貨",
          hint: "Antom との契約の通貨です。ほかの通貨の請求書はこの通貨に換算されます。",
        },
        keepAccounts: {
          label: "Alipay アカウントを保存する",
          hint: "顧客が Alipay で一度 Tokenized Payment を承認すると、更新料金は顧客の操作なしにそのアカウントに請求されます。Antom で有効になっている必要があります。",
        },
      },
    },
    { alipay: "Alipay（アリペイ）でコードを読み取ってください。", alipayHk: "AlipayHK でコードを読み取ってください。" },
  ),
  de: words(
    {
      label: "Alipay über Antom",
      about:
        "Die Kundschaft zahlt über Antom mit Alipay, in Hongkong mit AlipayHK: am Computer durch Scannen eines Codes, auf dem Smartphone in der App.",
      pay: "Mit Alipay bezahlen",
      settings: {
        clientId: {
          label: "Client-ID",
          hint: "Steht im Antom Dashboard unter Developer › Quick start. Eine des Testmodus beginnt mit SANDBOX_.",
        },
        privateKey: {
          label: "Privater Schlüssel",
          hint: "Ihr eigener, den das Antom Dashboard nur einmal zeigt, wenn es die Schlüssel unter Developer › Key configuration erzeugt.",
        },
        antomPublicKey: {
          label: "Öffentlicher Schlüssel von Antom",
          hint: "Steht im Antom Dashboard unter Developer › Key configuration.",
        },
        region: {
          label: "Region",
          hint: "Die der Domain der API, die Antom mit dem Konto nennt.",
          choices: {
            asia: "Asien",
            northAmerica: "Nordamerika",
            unitedStates: "Nordamerika, für Unternehmen in den USA",
            europe: "Europa",
          },
        },
        settlementCurrency: {
          label: "Abrechnungswährung",
          hint: "Die des Vertrags mit Antom. Rechnungen in einer anderen Währung werden in sie umgerechnet.",
        },
        keepAccounts: {
          label: "Alipay-Konten speichern",
          hint: "Nach einer einmaligen Freigabe von Tokenized Payment in Alipay werden Verlängerungen ohne weiteres Zutun der Kundschaft vom Konto abgebucht. Antom muss es freigeschaltet haben.",
        },
      },
    },
    { alipay: "Scannen Sie den Code mit Alipay.", alipayHk: "Scannen Sie den Code mit AlipayHK." },
  ),
  fr: words(
    {
      label: "Alipay via Antom",
      about:
        "Les clients paient avec Alipay, ou avec AlipayHK à Hong Kong, via Antom : ils scannent un code sur ordinateur, ou ouvrent l’application sur téléphone.",
      pay: "Payer avec Alipay",
      settings: {
        clientId: {
          label: "ID client",
          hint: "Affiché dans l’Antom Dashboard sous Developer › Quick start. Celui du mode test commence par SANDBOX_.",
        },
        privateKey: {
          label: "Clé privée",
          hint: "La vôtre, que l’Antom Dashboard n’affiche qu’une fois, lorsqu’il génère les clés sous Developer › Key configuration.",
        },
        antomPublicKey: {
          label: "Clé publique d’Antom",
          hint: "Affichée dans l’Antom Dashboard sous Developer › Key configuration.",
        },
        region: {
          label: "Région",
          hint: "Celle du domaine de l’API, qu’Antom indique avec le compte.",
          choices: {
            asia: "Asie",
            northAmerica: "Amérique du Nord",
            unitedStates: "Amérique du Nord, marchands aux États-Unis",
            europe: "Europe",
          },
        },
        settlementCurrency: {
          label: "Devise de règlement",
          hint: "Celle du contrat avec Antom. Les factures dans une autre devise y sont converties.",
        },
        keepAccounts: {
          label: "Enregistrer les comptes Alipay",
          hint: "Les clients autorisent une fois Tokenized Payment dans Alipay, et les renouvellements sont prélevés sur leur compte sans eux. Antom doit l’avoir activé.",
        },
      },
    },
    { alipay: "Scannez le code avec Alipay.", alipayHk: "Scannez le code avec AlipayHK." },
  ),
  "pt-BR": words(
    {
      label: "Alipay via Antom",
      about:
        "Os clientes pagam com Alipay, ou com AlipayHK em Hong Kong, via Antom: leem um código no computador ou abrem o app no celular.",
      pay: "Pagar com Alipay",
      settings: {
        clientId: {
          label: "ID do cliente",
          hint: "Aparece no Antom Dashboard em Developer › Quick start. O do modo de teste começa com SANDBOX_.",
        },
        privateKey: {
          label: "Chave privada",
          hint: "A sua, que o Antom Dashboard mostra só uma vez, quando gera as chaves em Developer › Key configuration.",
        },
        antomPublicKey: {
          label: "Chave pública da Antom",
          hint: "Aparece no Antom Dashboard em Developer › Key configuration.",
        },
        region: {
          label: "Região",
          hint: "A do domínio da API, que a Antom informa com a conta.",
          choices: {
            asia: "Ásia",
            northAmerica: "América do Norte",
            unitedStates: "América do Norte, comerciantes nos Estados Unidos",
            europe: "Europa",
          },
        },
        settlementCurrency: {
          label: "Moeda de liquidação",
          hint: "A do contrato com a Antom. Faturas em outra moeda são convertidas para ela.",
        },
        keepAccounts: {
          label: "Salvar contas Alipay",
          hint: "Os clientes autorizam o Tokenized Payment uma vez no Alipay, e as renovações são cobradas da conta sem que precisem fazer nada. A Antom precisa ter ativado isso.",
        },
      },
    },
    { alipay: "Leia o código com o Alipay.", alipayHk: "Leia o código com o AlipayHK." },
  ),
});
