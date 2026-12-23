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
      about: "Alipay and AlipayHK through Antom",
      pay: "Pay with Alipay",
      settings: {
        clientId: {
          label: "Client ID",
          hint: "Developer › Quick start",
        },
        privateKey: {
          label: "Private key",
          hint: "Developer › Key configuration",
        },
        antomPublicKey: {
          label: "Antom public key",
          hint: "Developer › Key configuration",
        },
        region: {
          label: "Region",
          choices: {
            asia: "Asia",
            northAmerica: "North America",
            unitedStates: "North America, merchants in the United States",
            europe: "Europe",
          },
        },
        settlementCurrency: {
          label: "Settlement currency",
          hint: "As in the contract with Antom",
        },
        keepAccounts: {
          label: "Keep Alipay accounts",
          hint: "Requires Tokenized Payment at Antom",
        },
      },
    },
    { alipay: "Scan the code with Alipay.", alipayHk: "Scan the code with AlipayHK." },
  ),
  "zh-Hans": words(
    {
      label: "支付宝（Antom）",
      about: "通过 Antom 使用支付宝和 AlipayHK",
      pay: "使用支付宝付款",
      settings: {
        clientId: {
          label: "客户端 ID（Client ID）",
        },
        privateKey: {
          label: "私钥",
        },
        antomPublicKey: { label: "Antom 公钥" },
        region: {
          label: "区域",
          choices: { asia: "亚洲", northAmerica: "北美", unitedStates: "北美（美国商户）", europe: "欧洲" },
        },
        settlementCurrency: { label: "结算货币", hint: "与 Antom 合同中的币种" },
        keepAccounts: {
          label: "保存支付宝账户",
          hint: "需要在 Antom 开通 Tokenized Payment",
        },
      },
    },
    { alipay: "请用支付宝扫码。", alipayHk: "请用 AlipayHK 扫码。" },
  ),
  "zh-Hant": words(
    {
      label: "支付寶（Antom）",
      about: "透過 Antom 使用支付寶和 AlipayHK",
      pay: "使用支付寶付款",
      settings: {
        clientId: {
          label: "用戶端 ID（Client ID）",
        },
        privateKey: {
          label: "私鑰",
        },
        antomPublicKey: { label: "Antom 公鑰" },
        region: {
          label: "區域",
          choices: { asia: "亞洲", northAmerica: "北美", unitedStates: "北美（美國商戶）", europe: "歐洲" },
        },
        settlementCurrency: { label: "結算貨幣", hint: "與 Antom 合約中的幣別" },
        keepAccounts: {
          label: "保存支付寶帳戶",
          hint: "需要在 Antom 開通 Tokenized Payment",
        },
      },
    },
    { alipay: "請用支付寶掃碼。", alipayHk: "請用 AlipayHK 掃碼。" },
  ),
  ja: words(
    {
      label: "Alipay（アリペイ）・Antom 経由",
      about: "Antom 経由の Alipay と AlipayHK",
      pay: "Alipay（アリペイ）で支払う",
      settings: {
        clientId: {
          label: "クライアント ID",
        },
        privateKey: {
          label: "秘密鍵",
        },
        antomPublicKey: {
          label: "Antom の公開鍵",
        },
        region: {
          label: "地域",
          choices: { asia: "アジア", northAmerica: "北米", unitedStates: "北米（米国の加盟店）", europe: "ヨーロッパ" },
        },
        settlementCurrency: {
          label: "精算通貨",
          hint: "Antom との契約の通貨",
        },
        keepAccounts: {
          label: "Alipay アカウントを保存する",
          hint: "Antom の Tokenized Payment が必要",
        },
      },
    },
    { alipay: "Alipay（アリペイ）でコードを読み取ってください。", alipayHk: "AlipayHK でコードを読み取ってください。" },
  ),
  de: words(
    {
      label: "Alipay über Antom",
      about: "Alipay und AlipayHK über Antom",
      pay: "Mit Alipay bezahlen",
      settings: {
        clientId: {
          label: "Client-ID",
        },
        privateKey: {
          label: "Privater Schlüssel",
        },
        antomPublicKey: {
          label: "Öffentlicher Schlüssel von Antom",
        },
        region: {
          label: "Region",
          choices: {
            asia: "Asien",
            northAmerica: "Nordamerika",
            unitedStates: "Nordamerika, für Unternehmen in den USA",
            europe: "Europa",
          },
        },
        settlementCurrency: {
          label: "Abrechnungswährung",
          hint: "Laut Vertrag mit Antom",
        },
        keepAccounts: {
          label: "Alipay-Konten speichern",
          hint: "Setzt Tokenized Payment bei Antom voraus",
        },
      },
    },
    { alipay: "Scannen Sie den Code mit Alipay.", alipayHk: "Scannen Sie den Code mit AlipayHK." },
  ),
  fr: words(
    {
      label: "Alipay via Antom",
      about: "Alipay et AlipayHK par Antom",
      pay: "Payer avec Alipay",
      settings: {
        clientId: {
          label: "ID client",
        },
        privateKey: {
          label: "Clé privée",
        },
        antomPublicKey: {
          label: "Clé publique d’Antom",
        },
        region: {
          label: "Région",
          choices: {
            asia: "Asie",
            northAmerica: "Amérique du Nord",
            unitedStates: "Amérique du Nord, marchands aux États-Unis",
            europe: "Europe",
          },
        },
        settlementCurrency: {
          label: "Devise de règlement",
          hint: "Selon le contrat avec Antom",
        },
        keepAccounts: {
          label: "Enregistrer les comptes Alipay",
          hint: "Nécessite Tokenized Payment chez Antom",
        },
      },
    },
    { alipay: "Scannez le code avec Alipay.", alipayHk: "Scannez le code avec AlipayHK." },
  ),
  "pt-BR": words(
    {
      label: "Alipay via Antom",
      about: "Alipay e AlipayHK pela Antom",
      pay: "Pagar com Alipay",
      settings: {
        clientId: {
          label: "ID do cliente",
        },
        privateKey: {
          label: "Chave privada",
        },
        antomPublicKey: {
          label: "Chave pública da Antom",
        },
        region: {
          label: "Região",
          choices: {
            asia: "Ásia",
            northAmerica: "América do Norte",
            unitedStates: "América do Norte, comerciantes nos Estados Unidos",
            europe: "Europa",
          },
        },
        settlementCurrency: {
          label: "Moeda de liquidação",
          hint: "Conforme o contrato com a Antom",
        },
        keepAccounts: {
          label: "Salvar contas Alipay",
          hint: "Requer Tokenized Payment no Antom",
        },
      },
    },
    { alipay: "Leia o código com o Alipay.", alipayHk: "Leia o código com o AlipayHK." },
  ),
});
