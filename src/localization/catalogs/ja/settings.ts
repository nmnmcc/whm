import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "会社",
    invoices: "請求書",
    services: "注文とサービス",
    domains: "ドメイン",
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

    invoicePrefix: { label: "請求書番号の接頭辞", help: "この後に、欠番のない通し番号が続きます。" },
    invoiceDaysBefore: {
      label: "請求書の発行（日前）",
      help: "更新の請求書を、期日の何日前に発行するかを指定します。",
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
    chargeDaysBefore: {
      label: "自動決済（日前）",
      help: "保存されているお支払い方法に、期日の何日前に請求するかを指定します。0 の場合は期日当日に請求します。",
    },
    lateFee: {
      label: "延滞料",
      help: "期日を過ぎた請求書に一度だけ加算されます。合計額に対する割合、または既定の通貨での定額です。",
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
    domainNoticesBefore: {
      label: "期限前のお知らせ（日）",
      help: "有効期限の何日前に顧客と登録者に知らせるかを指定します（例：30 と 7）。ICANN は、汎用ドメインについて約 1 か月前と約 1 週間前の通知を義務付けています。",
    },
    domainNoticesAfter: {
      label: "期限後のお知らせ（日）",
      help: "有効期限の何日後に知らせるかを指定します（例：3）。ICANN は、汎用ドメインについて 5 日以内の通知を義務付けています。",
    },
    domainsDueBefore: {
      label: "ドメイン更新の支払期日（有効期限の何日前か）",
      help: "0 にすると、ドメインの有効期限の当日が支払期日になります。更新が遅れると追加費用がかかったり、ドメインを失ったりすることがあるため、数日の余裕を設けられます。",
    },
    syncDomainsEvery: {
      label: "ドメインの照合（時間ごと）",
      help: "ドメインの情報を、何時間ごとにレジストラへ問い合わせるかを指定します。",
    },
    syncComingEvery: {
      label: "手続き中のドメインの照合（時間ごと）",
      help: "時間のかかる登録や移管について、同様に指定します。手続きが完了すると、すぐに顧客へ通知します。",
    },
    followRegistrars: {
      label: "レジストラの情報を反映する",
      help: "有効期限、状態、ネームサーバーがレジストラ側と異なる場合に、記録を更新します。オフにすると、差異が一覧に表示され、スタッフが 1 件ずつ判断します。",
    },
    internationalNames: {
      label: "他の文字の名前を販売する",
      help: "例：bücher.example や 例え.example。ドメイン拡張子のレジストラが登録に対応している場合に限ります。一部のレジストリが求めるため、顧客が名前の言語を指定します。",
    },
    nameservers: {
      label: "既定のネームサーバー",
      help: "顧客が指定しなかった場合に、新しいドメインに使われます。空欄の場合は、レジストラのものが使われます。",
    },
    domainContact: {
      label: "すべてのドメインの担当者",
      help: "レジストリに対して、すべてのドメインの管理、技術、経理を担当する連絡先です。指定しない場合は、各ドメインの登録者が担当します。",
    },
    lateRenewals: {
      label: "期限切れのドメインも更新できるようにする",
      help: "拡張子ごとの期間内であれば、設定された手数料で更新できます。オフにすると、期限の翌日にドメインは失効扱いになります。",
    },
    customersRelease: {
      label: "顧客によるドメインの引き渡しを許可",
      help: "英国のドメインを、ほかのレジストラのタグに引き渡せます。許可しない場合は、スタッフだけが行えます。",
    },
    customersRemove: {
      label: "顧客によるドメインの削除を許可",
      help: "レジストラが対応していれば、期限前にドメインを削除できます。許可しない場合は、スタッフだけが行えます。",
    },
    premiumDomains: {
      label: "プレミアムドメインを販売する",
      help: "一部のドメインには、レジストリが通常より高い料金を設定しています。有効にすると、レジストラの料金に利益を加えた金額がストアに表示され、1 年ごとに注文・更新できます。無効の場合は、お問い合わせの案内が表示されます。",
    },
    spotlight: {
      label: "優先して表示する拡張子",
      help: "1 行に 1 つ、最大 8 個です。どのドメインを検索しても、料金とともに結果の先頭に表示されます。",
    },
    suggestions: {
      label: "候補の表示数",
      help: "検索したときに、ほかに取得できるドメインをいくつ提案するかを指定します。0 にすると提案しません。",
    },
    suggestedExtensions: {
      label: "候補に使う拡張子",
      help: "1 行に 1 つずつ入力します。空欄の場合は、販売中の拡張子のうち先頭の 4 つを使います。",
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
