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

    invoicePrefix: { label: "請求書番号の接頭辞", help: "この後に、欠番のない通し番号が続きます。" },
    invoiceDaysBefore: { label: "更新の請求書を発行する時期", help: "支払いの時間を確保するためです。" },
    remindDaysBefore: { label: "支払い期限の前にお知らせする", help: "未払いの請求書をメールでお知らせします。" },
    overdueNoticeDays: {
      label: "督促",
      help: "1, 3, 7 のように指定した各日に督促を送り、登録済みのお支払い方法で再度決済します。何も指定しない場合は送りません。",
    },
    applyCredit: {
      label: "クレジット残高で支払う",
      help: "新しい請求書を、顧客のクレジット残高の範囲で支払います。",
    },
    chargeDaysBefore: {
      label: "登録済みのお支払い方法で決済する時期",
      help: "0 の場合は支払い期限の当日に決済します。",
    },
    lateFee: { label: "延滞料を請求する", help: "未払いのままの請求書に一度だけ加算します。" },

    suspendAfter: {
      label: "未払いのサービスを停止する",
      help: "停止したサービスは使えなくなりますが、データは残ります。",
    },
    unsuspendWhenPaid: {
      label: "支払い後に再開する",
      help: "未払いで停止したサービスを、支払いが済みしだい再開します。",
    },
    terminateAfter: {
      label: "未払いのままのサービスを削除する",
      help: "すべてのデータとともに削除します。停止より後の日にしてください。",
    },
    cancelOrdersAfter: {
      label: "未払いのままの注文を取り消す",
      help: "取り消さない場合、支払いまたは手動の取消まで残ります。",
    },
    creditDowngrades: {
      label: "下位プランへの変更時に残高へ戻す",
      help: "安いプランへ変更した顧客に、支払い済みの残り期間の差額をクレジット残高として付与します。",
    },
    customerActions: {
      label: "お客様がご自身のマシンに対して行える操作",
      help: "マシンのコントロールパネルが対応している場合に限ります。再インストールするとマシン上のデータはすべて削除されます。",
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
      label: "確定までの期間",
      help: "返金されることもあるため、報酬を支払えるのはこの期間の後です。",
    },
    minimumPayout: {
      label: "最低支払額",
      help: "顧客が報酬を受け取れるようになる残高を、既定の通貨で指定します。",
    },

    closeTicketsAfter: {
      label: "回答済みのお問い合わせを自動で終了する",
      help: "顧客から返信がない場合に終了します。",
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
    attachmentMegabytes: { label: "ファイルの最大サイズ", help: "お問い合わせに添付するファイルごとの上限です。" },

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
    syncDomainsEvery: { label: "ドメインを照合する間隔", help: "各ドメインをレジストラの情報と照合します。" },
    nameservers: {
      label: "既定のネームサーバー",
      help: "顧客が指定しなかった場合に、新しいドメインに使われます。空欄の場合は、レジストラのものが使われます。",
    },
    keepModuleLogs: {
      label: "モジュールの呼び出し記録の保存期間",
      help: "パネル、レジストラ、決済サービスへの呼び出しです。",
    },
    keepIncomingMails: {
      label: "受信メールの保存期間",
      help: "部署に届いたメールです。お問い合わせの内容はそのまま残ります。",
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
    allocations: "追加ポート数",
    backups: "バックアップ数",
    cpuPercent: "CPU（%）",
    databases: "データベース数",
    diskMegabytes: "ディスク（MB）",
    dockerImage: "Docker イメージ",
    eggId: "Egg ID",
    environment: "変数",
    io: "ブロック I/O の重み",
    startup: "起動コマンド",
    swapMegabytes: "スワップ（MB）",
    cores: "CPU コア数",
    customerId: "顧客 ID",
    dedicatedIp: "専用 IP アドレス",
    diskGigabytes: "ディスク（GB）",
    guest: "ゲストの種類",
    instructions: "お支払いのご案内",
    ip: "IP アドレス",
    ips: "IPv4 アドレス数",
    image: "イメージ",
    locationId: "ロケーション ID",
    location: "ロケーション",
    memoryMegabytes: "メモリ（MB）",
    node: "ノード",
    osId: "OS の ID",
    package: "パッケージ",
    plan: "サービスプラン",
    planId: "プラン ID",
    serverType: "サーバータイプ",
    projectId: "プロジェクト ID",
    reseller: "リセラーアカウント",
    resellerId: "リセラー ID",
    sandbox: "テスト環境",
    saveCards: "更新用にカードを保存する",
    secret: "シークレット",
    secretKey: "シークレットキー",
    serverId: "サーバー ID",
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
    "hetzner.image": "マシンの作成と再インストールに使うイメージです（例：ubuntu-24.04）。",
    "hetzner.location": "マシンを作成する場所です（例：nbg1）。",
    "hetzner.serverType": "例：cpx22。マシンのコア数、メモリー、ディスクはこれで決まります。",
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
    "pterodactyl.cpuPercent": "1 コアにつき 100 です。0 にすると制限がなくなります。",
    "pterodactyl.diskMegabytes": "0 にすると制限がなくなります。",
    "pterodactyl.environment": 'Egg の変数を JSON オブジェクトで指定します（例：{"SERVER_JARFILE": "server.jar"}）。',
    "pterodactyl.io": "10 から 1000 までです。",
    "pterodactyl.locationId": "Pterodactyl がこのロケーションからノードと空きポートを選びます。",
    "pterodactyl.swapMegabytes": "-1 にすると制限がなくなり、0 にするとスワップを使いません。",
    "resellerclub.apiKey":
      "ResellerClub の管理画面の Settings > API にあります。このサーバーの IP アドレスも許可してください。",
    "resellerclub.customerId": "すべてのドメインの登録先となる、ResellerClub 上の顧客です。",
    "resellerclub.resellerId": "ResellerClub の管理画面のプロフィールに表示されます。",
    "resellerclub.sandbox": "test.httpapi.com を使います。デモアカウントが必要です。",
    "solusvm2.osId": "マシンの作成と再インストールに使う OS イメージです。",
    "solusvm2.projectId":
      "wsctl が使うトークンのユーザーのプロジェクトです。すべてのマシンがこのプロジェクトに作成されます。",
    "stripe.saveCards": "顧客が支払い時にカードを保存でき、以後の更新が自動で決済されます。",
    "stripe.secretKey": "Stripe ダッシュボードの Developers > API keys にあります。sk_ または rk_ で始まります。",
    "stripe.webhookSecret":
      "Stripe ダッシュボードで、上のアドレスとイベントを指定して Webhook エンドポイントを作成し、whsec_ で始まる署名シークレットをコピーしてください。",
    "virtualizor.cores": "空欄の場合は、プランの値を使います。",
    "virtualizor.memoryMegabytes": "空欄の場合は、プランの値を使います。",
    "virtualizor.osId": "マシンの作成と再インストールに使う OS テンプレートです。",
    "virtualizor.planId": "Virtualizor のプランです。商品で設定していない項目は、すべてこのプランから取られます。",
    "virtualizor.serverId": "マシンを作成するサーバーです。マスターは 0 です。",
  },
  guest: { lxc: "コンテナ（LXC）", qemu: "仮想マシン（QEMU）" },
  limit: {
    disk: "ディスク容量（GB）",
    traffic: "月間転送量（GB）",
    domains: "ドメイン",
    subdomains: "サブドメイン",
    parkedDomains: "パークドメイン",
    mailboxes: "メールボックス",
    forwarders: "メール転送",
    mailingLists: "メーリングリスト",
    autoresponders: "自動応答",
    databases: "データベース",
    ftpAccounts: "FTP アカウント",
    anonymousFtp: "匿名 FTP（1 または 0）",
    cgi: "CGI スクリプト（1 または 0）",
    php: "PHP（1 または 0）",
    shell: "シェルアクセス（1 または 0）",
    cron: "cron ジョブ（1 または 0）",
    ssl: "SSL（1 または 0）",
    spamFilter: "スパムフィルター（1 または 0）",
    dnsControl: "DNS レコード（1 または 0）",
    systemInfo: "システム情報（1 または 0）",
  },
  addons: "アドオンプラン",
};
