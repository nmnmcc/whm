import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "会社",
    invoices: "請求書",
    services: "注文とサービス",
    taxes: "税金",
    accounts: "アカウント",
    affiliates: "アフィリエイト",
    support: "サポート",
    mails: "メール",
    automation: "自動処理",
  },
  setting: {
    companyName: { label: "会社名", help: "請求書、メール、各ページの上部に表示されます。" },
    companyEmail: {
      label: "会社のメールアドレス",
      help: "顧客からの返信と、ほかに受け取る人がいないスタッフ宛ての通知が届きます。",
    },
    companyAddress: { label: "会社の住所", help: "請求書と各メールの末尾に、入力した行のとおりに記載されます。" },
    companyTaxId: { label: "税務上の登録番号", help: "請求書に記載されます。ない場合は空欄にしてください。" },
    companyCountry: { label: "国・地域", help: "この国・地域の住所には、その名称を記載しません。" },
    language: {
      label: "既定の言語",
      help: "対応していない言語の閲覧者、翻訳のない文章、および記録に使われます。",
    },
    footerLinks: { label: "各ページ下部のリンク", help: "法律で必要とされる事業者の表示などに使います。" },
    timeZone: { label: "タイムゾーン", help: "一日の始まりと期限の基準になります。" },
    termsUrl: { label: "利用規約", help: "顧客が注文時に同意するページのアドレスです。" },

    invoiceNumbers: {
      label: "請求書番号",
      help: "{NUMBER} は欠番のない通し番号、{YEAR}、{MONTH}、{DAY} は請求日に置き換わります。",
    },
    proformaNumbers: {
      label: "仮請求書",
      help: "有効にすると、顧客にはまず独自の番号の仮請求書が届きます。支払われると、次の請求書番号と支払日が付いた請求書になります。",
    },
    creditNoteNumbers: {
      label: "返還請求書の番号",
      help: "返還請求書は、請求書の全部または一部を取り消します。発行済みの請求書そのものは変わりません。",
    },
    debitNoteNumbers: { label: "追加請求書の番号", help: "追加請求書は、延滞料などを請求書に加えるものです。" },
    invoiceDaysBefore: {
      label: "請求書の発行（日前）",
      help: "更新の請求書を、期日の何日前に発行するかを指定します。",
    },
    invoiceDaysFor: {
      label: "支払周期ごとの請求書の発行",
      help: "空欄の場合は上の日数を使います。年払いの顧客には、より早い発行が喜ばれます。",
    },
    onlyOneUnpaid: {
      label: "未払いの請求書は 1 件まで",
      help: "以前の請求書が未払いの間は、同じサービスの新しい請求書を発行しません。未請求の期間は、その後 1 日に 1 期間ずつ請求します。オフの場合は、期間ごとに通常どおり請求します。",
    },
    remindDaysBefore: {
      label: "支払いのお知らせ（日前）",
      help: "未払いの請求書について、期日の何日前にお知らせを送るかを指定します。送らない場合は空欄にしてください。",
    },
    overdueNoticeDays: {
      label: "督促（日後）",
      help: "期日の何日後に督促を送るかを、1、3、7 のように指定します。保存されているお支払い方法への請求も、同じ日に再度行われます。",
    },
    applyCredit: {
      label: "クレジット残高で支払う",
      help: "新しい請求書を、顧客のクレジット残高の範囲で支払います。",
    },
    creditMinimum: {
      label: "残高追加の最低額",
      help: "顧客が 1 回に追加できる最低額です（既定の通貨）。空欄にすると制限しません。",
    },
    creditMaximum: {
      label: "残高追加の上限額",
      help: "顧客が 1 回に追加できる上限額です（既定の通貨）。空欄にすると制限しません。",
    },
    creditLimit: {
      label: "購入できる残高の上限",
      help: "顧客はこの金額まで残高を追加できます。返金や過払いによる残高も含めて数えますが、それらが拒否されることはありません。空欄にすると制限しません。",
    },
    creditNeedsOrder: {
      label: "有効な注文のある顧客だけが残高を追加できる",
      help: "見知らぬ人が盗難カードを試すことを防ぎます。",
    },
    groupLines: {
      label: "同じ明細をまとめる",
      help: "請求書には同じ明細を 5 行並べる代わりに「ウェブホスティング × 5」のように記載します。顧客やグループごとにオフにできます。",
    },
    jointPayments: {
      label: "請求書のまとめ払いを許可する",
      help: "顧客は未払いの請求書を選び、合計額を 1 回で支払えます。請求書はそれぞれ残り、入金が割り当てられます。スタッフはこの設定に関係なく案内できます。",
    },
    chargeDaysBefore: {
      label: "自動決済（日前）",
      help: "保存されているお支払い方法に、期日の何日前に請求するかを指定します。0 の場合は期日当日に請求します。",
    },
    lateFee: {
      label: "延滞料",
      help: "期日を過ぎた請求書に一度だけ加算されます。合計額に対する割合、または既定の通貨での定額です。",
    },
    cancelInvoicesAfter: {
      label: "未払いの請求書の取消（日後）",
      help: "入金がまったくない請求書を、期日の何日後に取り消すかを指定します。継続中のサービスやドメインの請求書は残ります。取り消さない場合は空欄にしてください。",
    },

    suspendAfter: {
      label: "サービスの停止（日後）",
      help: "未払いのサービスを、期日の何日後に停止するかを指定します。自動で停止しない場合は空欄にしてください。",
    },
    unsuspendWhenPaid: {
      label: "支払い後に再開する",
      help: "未払いで停止したサービスを、支払いが済みしだい再開します。",
    },
    terminateAfter: {
      label: "サービスの削除（日後）",
      help: "停止中のサービスを、期日の何日後にすべてのデータとともに削除するかを指定します。停止より後の日数にしてください。自動で削除しない場合は空欄にしてください。",
    },
    cancelOrdersAfter: {
      label: "未払いの注文の取消（日後）",
      help: "未払いの注文を、請求書の期日の何日後に取り消すかを指定します。取り消さない場合は空欄にしてください。",
    },
    creditDowngrades: {
      label: "下位プランへの変更時に残高へ戻す",
      help: "安いプランへ変更した顧客に、支払い済みの残り期間の差額をクレジット残高として付与します。",
    },
    acceptPaidOrders: {
      label: "支払い済みの注文を自動で承認する",
      help: "オフにすると、スタッフが注文を一件ずつ承認します。承認後に開設する商品は、承認されるまで開設されません。",
    },
    cancellation: {
      label: "顧客による解約",
      help: "顧客がサービスの解約を申し込めるようにします。即時か、支払い済み期間の終了時かを選べます。",
    },

    taxes: { label: "税金を請求する", help: "税率ルールに従って計算されます。" },
    taxInclusive: {
      label: "税込価格",
      help: "税金を支払わない顧客には、自社の国の税を除いた金額を請求します。オフにすると、価格に税金が加算されます。",
    },
    taxCompound: {
      label: "二つ目の税を一つ目の税にも課す",
      help: "二つ目の税を、一つ目の税を含む金額に対して計算します。",
    },
    taxPerLine: {
      label: "税額を明細ごとに端数処理する",
      help: "税ごとに明細単位で端数を処理してから合計します。オフにすると、請求書ごとに1回だけ端数を処理します。",
    },
    taxDomains: { label: "ドメインに課税する", help: "ドメインの登録、移管、更新に課税します。" },
    taxLateFees: { label: "延滞料に課税する", help: "課税が必要かどうかは、適用される法律によって異なります。" },
    taxWrittenLines: {
      label: "手入力の明細に課税する",
      help: "請求書や見積書に手入力する明細を、最初から課税対象にするかどうかを決めます。明細ごとに変更できます。",
    },

    registration: {
      label: "新規登録を受け付ける",
      help: "オフにすると、顧客のアカウントはスタッフだけが作成できます。",
    },
    verifyEmail: {
      label: "メールアドレスの確認を必須にする",
      help: "顧客は、届いたメールのリンクを開いた後に注文できるようになります。",
    },

    affiliates: {
      label: "アフィリエイトプログラム",
      help: "顧客は、自分のリンクからの注文に対して報酬を受け取れます。",
    },
    commission: {
      label: "報酬",
      help: "支払いごとの割合、または既定の通貨での定額です。今後参加する顧客に適用されます。",
    },
    commissionMaturesAfter: {
      label: "確定までの期間（日）",
      help: "報酬を受け取れるようになるまでの日数です。この間に支払いが返金されることがあります。",
    },
    minimumPayout: {
      label: "最低支払額",
      help: "顧客が報酬を受け取れるようになる残高を、既定の通貨で指定します。",
    },

    closeTicketsAfter: {
      label: "回答済みチケットの自動終了（時間後）",
      help: "回答後、顧客からの返信がないチケットを何時間後に終了するかを指定します。終了しない場合は空欄にしてください。",
    },
    reopenByMail: {
      label: "メールが届いたら終了したお問い合わせを再開する",
      help: "オフにするとメールは受け付けられず、新しいメールを送るよう差出人に案内します。",
    },
    copiesByMail: {
      label: "メールの CC に含まれる宛先にも写しを送る",
      help: "以後、その宛先にもすべての返信が届き、お問い合わせに投稿できるようになります。メールサーバーが差出人を確認している場合にのみ有効にしてください。",
    },
    attachmentTypes: {
      label: "添付できるファイルの種類",
      help: "チケットに添付できるファイルの拡張子です（例：.pdf）。",
    },
    attachmentMegabytes: { label: "ファイルの最大サイズ（MB）", help: "チケットに添付するファイルごとの上限です。" },

    sendMails: {
      label: "メールを送信する",
      help: "オフにすると、wsctl はメールを記録するだけで送信しません。顧客データの移行中などに便利です。",
    },
    copyOfAll: {
      label: "すべてのメールのコピー",
      help: "すべてのメールをこのアドレスにも送ります。受信者には表示されません。パスワードや、アカウントに入れるリンクは省かれます。",
    },
    staffSender: {
      label: "スタッフ宛メールの差出人名",
      help: "空欄の場合は貴社の名称になります。",
    },
    mailHeader: {
      label: "メールの先頭に入れる文",
      help: "顧客宛のすべてのメールで、本文の上に表示されます。ページのアドレスはリンクになります。",
    },
    mailSignature: {
      label: "署名",
      help: "すべてのメールで {{signature}} の代わりに入ります。空欄の場合は、貴社の名称を添えた短い結びの言葉になります。",
    },
    mailFooter: {
      label: "メールの末尾に入れる文",
      help: "顧客宛のすべてのメールで、貴社の名称と住所の後に表示されます。法律で定められた表示などに使えます。",
    },
    dailyHour: {
      label: "日次処理の開始時刻",
      help: "更新、お知らせ、停止などの処理を、設定したタイムゾーンのこの時刻以降に一日一回行います。",
    },
    syncDomainsEvery: {
      label: "ドメインの照合（時間ごと）",
      help: "ドメインの情報を、何時間ごとにレジストラと照合するかを指定します。",
    },
    nameservers: {
      label: "既定のネームサーバー",
      help: "顧客が指定しなかった場合に、新しいドメインに使われます。空欄の場合は、レジストラのものが使われます。",
    },
    keepModuleLogs: {
      label: "モジュールの呼び出し記録の保存期間（日）",
      help: "コントロールパネル、レジストラ、決済サービスを呼び出した記録を保存する日数です。",
    },
    keepIncomingMails: {
      label: "受信メールの保存期間（日）",
      help: "部署宛てに届いたメールを記録に残す日数です。お問い合わせに登録された内容は削除されません。",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "銀行振込",
  setting: {
    account: "アカウント",
    apiKey: "API キー",
    apiUser: "API ユーザー",
    bridge: "ネットワークブリッジ",
    clientId: "クライアント ID",
    clientSecret: "クライアントシークレット",
    clientIp: "このサーバーの IP アドレス",
    clone: "複製元の仮想マシン",
    cloudInit: "cloud-init を使う",
    cores: "CPU コア数",
    customerId: "顧客 ID",
    dedicatedIp: "専用 IP アドレス",
    diskGigabytes: "ディスク（GB）",
    guest: "ゲストの種類",
    instructions: "お支払いのご案内",
    ip: "IP アドレス",
    memoryMegabytes: "メモリ（MB）",
    node: "ノード",
    package: "パッケージ",
    plan: "サービスプラン",
    reseller: "リセラーアカウント",
    resellerId: "リセラー ID",
    sandbox: "テスト環境",
    saveCards: "更新用にカードを保存する",
    secret: "シークレット",
    secretKey: "シークレットキー",
    start: "作成後に起動する",
    storage: "ストレージ",
    template: "コンテナのテンプレート",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook の署名シークレット",
  },
  help: {
    "banktransfer.instructions":
      "銀行名、支店名、口座名義、口座番号または IBAN など、振込に必要な情報を入力してください。",
    "cpanel.dedicatedIp": "アカウントごとに、サーバーの空いている IP アドレスを割り当てます。",
    "cpanel.package": "WHM でのパッケージ名です。リセラーの接頭辞がある場合は、それも含めます（例：reseller_basic）。",
    "cpanel.reseller": "顧客が自分でアカウントを作成し、管理できるようになります。",
    "directadmin.ip": "空欄の場合は、サーバーの IP アドレスを使います。",
    "hmrc.clientId":
      "HMRC Developer Hub のアプリケーションに、シークレットとともに表示されます。API「Check a UK VAT number」のバージョン 2 が必要です。",
    "hmrc.sandbox": "test-api.service.hmrc.gov.uk を使います。架空の番号しか登録されていません。",
    "namecheap.account": "ドメインを登録するアカウントです。API ユーザーのものと同じ場合は空欄にしてください。",
    "namecheap.apiKey": "Namecheap のアカウントの Profile > Tools > API Access にあります。",
    "namecheap.clientIp":
      "このサーバーのグローバル IPv4 アドレスです。API Access のホワイトリストにも登録してください。",
    "namecheap.sandbox": "sandbox.namecheap.com を使います。別のアカウントが必要です。",
    "namesilo.apiKey":
      "NameSilo のアカウントの API Manager で作成します。キーの利用をこのサーバーの IP アドレスに限定してください。",
    "namesilo.sandbox": "ote.namesilo.com を使います。別の API キーが必要です。",
    "paypal.clientId": "PayPal Developer Dashboard の Apps & Credentials に、シークレットとともに表示されます。",
    "paypal.webhookId":
      "同じアプリで、上のアドレスとイベントを指定して Webhook を作成し、その ID をコピーしてください。",
    "plesk.ip": "空欄の場合は、サーバーの IP アドレスを使います。",
    "proxmox.clone": "複製元のテンプレートの ID です。",
    "proxmox.cloudInit":
      "テンプレートに cloud-init ドライブがある場合のみ使えます。ユーザー名とパスワードを設定します。",
    "proxmox.template": "テンプレートのボリュームです（例：local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst）。",
    "resellerclub.apiKey":
      "ResellerClub の管理画面の Settings > API にあります。このサーバーの IP アドレスも許可してください。",
    "resellerclub.customerId": "すべてのドメインの登録先となる、ResellerClub 上の顧客です。",
    "resellerclub.resellerId": "ResellerClub の管理画面のプロフィールに表示されます。",
    "resellerclub.sandbox": "test.httpapi.com を使います。デモアカウントが必要です。",
    "stripe.saveCards": "顧客が支払い時にカードを保存でき、以後の更新が自動で決済されます。",
    "stripe.secretKey": "Stripe ダッシュボードの Developers > API keys にあります。sk_ または rk_ で始まります。",
    "stripe.webhookSecret":
      "Stripe ダッシュボードで、上のアドレスとイベントを指定して Webhook エンドポイントを作成し、whsec_ で始まる署名シークレットをコピーしてください。",
  },
  guest: { lxc: "コンテナ（LXC）", qemu: "仮想マシン（QEMU）" },
};
