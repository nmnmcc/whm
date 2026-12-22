/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module, scan: string) => ({
  about: module.about,
  gateways: { unionpay: module },
  scan,
});

export const texts = Plugin.texts({
  en: words(
    {
      label: "UnionPay",
      about:
        "Customers in mainland China pay in yuan on UnionPay’s page, with a card, online banking or 云闪付, or by scanning a code.",
      pay: "Pay with UnionPay",
      settings: {
        merchantNumber: { label: "Merchant number", hint: "The 15 digits that UnionPay gave you as 商户号." },
        signingKey: {
          label: "Signing key",
          hint: "The private key of your signing certificate (签名证书) in PEM, out of its PFX file: openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "Signing certificate",
          hint: "The certificate out of the same PFX file, in PEM: openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "Test environment",
          hint: "Uses gateway.test.cup.com.cn, which requires a test merchant number and its own signing certificate.",
        },
        qrCode: {
          label: "Codes on computers",
          hint: "Customers at a computer scan a code with 云闪付 or the app of their bank instead of going to UnionPay’s page. UnionPay has to open 二维码支付 for your merchant number.",
        },
      },
    },
    "Scan the code with 云闪付, UnionPay’s app, or with the app of your bank.",
  ),
  "zh-Hans": words(
    {
      label: "银联",
      about: "中国大陆的客户在银联页面上用银行卡、网银或云闪付以人民币付款，也可以扫码付款。",
      pay: "使用银联付款",
      settings: {
        merchantNumber: { label: "商户号", hint: "银联分配给您的 15 位商户号。" },
        signingKey: {
          label: "签名私钥",
          hint: "签名证书的私钥，PEM 格式，从其 PFX 文件中导出：openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "签名证书",
          hint: "同一 PFX 文件中的证书，PEM 格式：openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "测试环境",
          hint: "使用 gateway.test.cup.com.cn，需要测试商户号及其签名证书。",
        },
        qrCode: {
          label: "电脑上扫码付款",
          hint: "使用电脑的客户用云闪付或银行 App 扫码付款，不再跳转到银联页面。需要银联为您的商户号开通二维码支付。",
        },
      },
    },
    "请使用云闪付或银行 App 扫码付款。",
  ),
  "zh-Hant": words(
    {
      label: "銀聯",
      about: "中國大陸的客戶在銀聯頁面上以銀行卡、網銀或雲閃付用人民幣付款，也可以掃碼付款。",
      pay: "使用銀聯付款",
      settings: {
        merchantNumber: { label: "商戶號", hint: "銀聯分配給您的 15 位數「商户号」。" },
        signingKey: {
          label: "簽署私密金鑰",
          hint: "「签名证书」的私密金鑰，PEM 格式，從其 PFX 檔案中匯出：openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "簽署憑證",
          hint: "同一 PFX 檔案中的憑證，PEM 格式：openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "測試環境",
          hint: "使用 gateway.test.cup.com.cn，需要測試商戶號及其簽署憑證。",
        },
        qrCode: {
          label: "在電腦上掃碼付款",
          hint: "使用電腦的客戶以雲閃付或銀行 App 掃碼付款，不再前往銀聯頁面。需要銀聯為您的商戶號開通「二维码支付」。",
        },
      },
    },
    "請使用雲閃付或銀行 App 掃碼付款。",
  ),
  ja: words(
    {
      label: "銀聯（UnionPay）",
      about:
        "中国本土の顧客が銀聯（UnionPay）のページで、カード、オンラインバンキングまたは雲閃付により人民元で支払います。コードを読み取って支払うこともできます。",
      pay: "銀聯（UnionPay）で支払う",
      settings: {
        merchantNumber: {
          label: "加盟店番号",
          hint: "銀聯（UnionPay）から「商户号」として受け取った 15 桁の番号です。",
        },
        signingKey: {
          label: "署名用秘密鍵",
          hint: "署名用証明書（签名证书）の秘密鍵を PEM 形式で入力してください。PFX ファイルから取り出せます：openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "署名用証明書",
          hint: "同じ PFX ファイルの証明書を PEM 形式で入力してください：openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "テスト環境",
          hint: "gateway.test.cup.com.cn を使います。テスト用の加盟店番号と、その署名用証明書が必要です。",
        },
        qrCode: {
          label: "パソコンでのコード決済",
          hint: "パソコンを使う顧客は、銀聯（UnionPay）のページに移動せず、雲閃付または銀行のアプリでコードを読み取って支払います。銀聯（UnionPay）が加盟店番号に「二维码支付」を開通している必要があります。",
        },
      },
    },
    "銀聯（UnionPay）のアプリ「雲閃付」または銀行のアプリで、コードを読み取ってください。",
  ),
  de: words(
    {
      label: "UnionPay",
      about:
        "Kundschaft in Festlandchina zahlt in Yuan auf der Seite von UnionPay, mit Karte, Onlinebanking oder 云闪付, oder durch das Scannen eines Codes.",
      pay: "Mit UnionPay bezahlen",
      settings: {
        merchantNumber: { label: "Händlernummer", hint: "Die 15 Ziffern, die UnionPay Ihnen als 商户号 gegeben hat." },
        signingKey: {
          label: "Signaturschlüssel",
          hint: "Der private Schlüssel Ihres Signaturzertifikats (签名证书) in PEM, aus seiner PFX-Datei: openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "Signaturzertifikat",
          hint: "Das Zertifikat aus derselben PFX-Datei, in PEM: openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "Testumgebung",
          hint: "Verwendet gateway.test.cup.com.cn, wofür eine Händlernummer zum Testen mit eigenem Signaturzertifikat nötig ist.",
        },
        qrCode: {
          label: "Codes am Computer",
          hint: "Wer am Computer zahlt, scannt einen Code mit 云闪付 oder der App der eigenen Bank, statt auf die Seite von UnionPay zu gehen. UnionPay muss dafür 二维码支付 für Ihre Händlernummer freischalten.",
        },
      },
    },
    "Scannen Sie den Code mit 云闪付, der App von UnionPay, oder mit der App Ihrer Bank.",
  ),
  fr: words(
    {
      label: "UnionPay",
      about:
        "Les clients de Chine continentale paient en yuans sur la page d’UnionPay, par carte, banque en ligne ou 云闪付, ou en scannant un code.",
      pay: "Payer avec UnionPay",
      settings: {
        merchantNumber: {
          label: "Numéro de commerçant",
          hint: "Les 15 chiffres qu’UnionPay vous a donnés comme 商户号.",
        },
        signingKey: {
          label: "Clé de signature",
          hint: "La clé privée de votre certificat de signature (签名证书) en PEM, tirée de son fichier PFX : openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "Certificat de signature",
          hint: "Le certificat du même fichier PFX, en PEM : openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "Environnement de test",
          hint: "Utilise gateway.test.cup.com.cn, qui demande un numéro de commerçant de test et son propre certificat de signature.",
        },
        qrCode: {
          label: "Codes sur ordinateur",
          hint: "Sur un ordinateur, les clients scannent un code avec 云闪付 ou l’application de leur banque au lieu d’aller sur la page d’UnionPay. UnionPay doit ouvrir 二维码支付 pour votre numéro de commerçant.",
        },
      },
    },
    "Scannez le code avec 云闪付, l’application d’UnionPay, ou avec l’application de votre banque.",
  ),
  "pt-BR": words(
    {
      label: "UnionPay",
      about:
        "Clientes da China continental pagam em yuan na página da UnionPay, com cartão, internet banking ou 云闪付, ou lendo um código.",
      pay: "Pagar com UnionPay",
      settings: {
        merchantNumber: {
          label: "Número de estabelecimento",
          hint: "Os 15 dígitos que a UnionPay deu a você como 商户号.",
        },
        signingKey: {
          label: "Chave de assinatura",
          hint: "A chave privada do seu certificado de assinatura (签名证书) em PEM, tirada do arquivo PFX dele: openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "Certificado de assinatura",
          hint: "O certificado do mesmo arquivo PFX, em PEM: openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "Ambiente de testes",
          hint: "Usa gateway.test.cup.com.cn, que exige um número de estabelecimento de teste e o certificado de assinatura dele.",
        },
        qrCode: {
          label: "Códigos no computador",
          hint: "No computador, os clientes leem um código com o 云闪付 ou o aplicativo do banco em vez de ir à página da UnionPay. A UnionPay precisa liberar o 二维码支付 para o seu número de estabelecimento.",
        },
      },
    },
    "Leia o código com o 云闪付, o aplicativo da UnionPay, ou com o aplicativo do seu banco.",
  ),
});
