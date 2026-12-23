import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("zh-Hant");

export const health: StaffTexts["health"] = {
  health: {
    well: "wsctl 檢查的所有項目均正常。",
    fine: "正常的項目",
    check: {
      ServerSilent: "伺服器回應正常",
      DailyWorkLate: "每日工作正常執行",
      JobsWaiting: "工作按時處理",
      MailsOnlyLogged: "已設定郵件伺服器",
      MailsNotSent: "郵件正常寄出",
      MailsReturned: "郵件能夠送達",
      WorkFailed: "沒有被放棄的工作",
      SystemSilent: "外部系統有回應",
      UseUnknown: "服務的用量可以得知",
      HookFailing: "通知正常送達",
      KeyEnding: "沒有即將過期的 API 金鑰",
      TestMode: "付款平台和註冊商處於正式環境",
      BackupLate: "備份正常進行",
      DiskFull: "磁碟空間充足",
      MailServerClosed: "郵件伺服器可以連線",
      SenderUnproven: "寄件網域設有 SPF 和 DMARC",
      ProxyUnknown: "已指定 wsctl 前面的 Web 伺服器",
      ClocksApart: "wsctl 與資料庫的時鐘一致",
      OneStepOnly: "擁有完整存取權限的人使用兩步驟驗證",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `伺服器 ${name} 自 ${moment} 起沒有回應：${checks}。`,
    DailyWorkLate: {
      never: "每日工作從未執行過。在此之前，不會開立帳單、傳送提醒或暫停服務。wsctl 是否一直在執行？",
      since: (moment: string) =>
        `每日工作上次完成於 ${moment}。在下次完成之前，不會開立帳單、傳送提醒或暫停服務。wsctl 是否一直在執行？`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, { other: `有 ${jobs.text} 個工作自 ${moment} 起一直在等待。wsctl 是否一直在執行？` }),
    MailsOnlyLogged:
      "尚未設定郵件伺服器。郵件只會寫入程式的記錄。請新增一個用於寄送的郵件帳戶，或請執行 wsctl 的人設定 WSCTL_SMTP_HOST。",
    MailsNotSent: (mails: Count) => plural(mails, { other: `最近七天有 ${mails.text} 封郵件未能寄出。` }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        other: `最近七天有 ${mails.text} 封郵件被退回。`,
      }),
    WorkFailed: (jobs: Count) => plural(jobs, { other: `有 ${jobs.text} 個工作已被放棄。` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, { other: `${name} 上次沒有回應，一天內共 ${calls.text} 次。` }),
    UseUnknown: (services: Count) =>
      plural(services, {
        other: `有 ${services.text} 個依用量計費的服務已連續兩天無法得知用量。在其伺服器回報用量之前，這部分費用無法開立帳單。`,
      }),
    HookFailing: (name: string, moment: string) => `通知「${name}」自 ${moment} 起未能送達。`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `${owner} 的 API 金鑰「${name}」將於 ${moment} 過期。屆時，使用它的程式將無法執行任何操作。請及時更換。`,
      over: (name: string, owner: string, moment: string) =>
        `${owner} 的 API 金鑰「${name}」已於 ${moment} 過期。使用它的程式無法執行任何操作。請更換；如不再需要，請將其刪除。`,
    },
    TestMode: (name: string) => `${name} 處於測試模式。經過它的一切都不是真實的。`,
    BackupLate: {
      never: "wsctl 應當每天備份一次，但至今尚未進行過備份。",
      since: (moment: string) => `上次備份完成於 ${moment}。備份應當每天進行一次。`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, { other: `有 ${admins.text} 位管理員擁有完整存取權限，卻只用密碼登入。` }),
    DiskFull: (free: string, size: string) =>
      `存放 wsctl 檔案的磁碟總容量為 ${size}，僅剩 ${free}。磁碟寫滿後將無法上傳檔案，同一磁碟上的資料庫也會停止執行。`,
    MailServerClosed: (server: string, detail: string) =>
      `wsctl 無法連線到郵件伺服器 ${server}（${detail}）。每封郵件會在大約三小時內反覆重試。請讓執行 wsctl 的人檢查 WSCTL_SMTP_HOST 及相關變數。`,
    SenderUnproven: (domain: string, records: string) =>
      `寄件網域 ${domain} 的 DNS 中沒有 ${records} 記錄。其他郵件伺服器可能會拒收這些郵件，或將其視為垃圾郵件。`,
    ProxyUnknown:
      "WSCTL_TRUSTED_PROXIES 沒有列出 wsctl 前面的 Web 伺服器。所有造訪看起來都來自同一個位址，因此幾次登入失敗就會讓所有人都無法登入。請讓執行 wsctl 的人設定此變數。",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        other: `wsctl 與其資料庫的時鐘相差 ${seconds.text} 秒。其中一個不準，登入驗證碼、連結和工作的時間會因此出錯。請讓兩台伺服器都與網路時間同步。`,
      }),
    copy: "複製為 JSON",
    download: "下載（JSON）",
    vitals: "執行環境",
    engine: "執行於",
    commit: "Git 提交",
    disk: "磁碟可用空間",
    ofDisk: (free: string, size: string) => `${free}，共 ${size}`,
    dailyWork: "上次每日工作",
    noDailyWork: "尚未執行",
    database: "資料庫大小",
    attachments: "附件",
    files: (files: Count, size: string) => plural(files, { other: `${files.text} 個檔案，${size}` }),
    jobs: "等待中的工作",
    lastBackup: "上次備份",
    noBackup: "尚無",
    lastUpdate: "上次更新",
    fromTo: (from: string | null, to: string) => (from === null ? `${to} 的擴充功能` : `從 ${from} 到 ${to}`),
    backupBefore: "更新前的備份",
    backups: {
      unplanned:
        "尚未設定備份的存放位置，因此 wsctl 不會進行備份。在設定之前，請在您自己的備份中包含資料庫、附件目錄和密鑰。",
      planned: "wsctl 的備份包含資料庫以及存放在其伺服器上的附件，但不包含密鑰。請將密鑰另行保存在別處。",
      plan: "設定備份",
    },
  },
  first: {
    intro: "從空白安裝到第一筆訂單。所需內容就緒後，該步驟即完成，您以後可以隨時返回任一步驟。",
    all: "所有步驟",
    done: "已完成",
    later: "視需要設定",
    open: "待完成",
    ready: "可以迎接客戶了。他們需要的一切都已就緒。",
    left: (steps: Count) => plural(steps, { other: `還剩 ${steps.text} 個步驟即可迎接客戶。` }),
    go: "查看入門步驟",
    step: {
      company: {
        title: "公司",
        text: "名稱、地址和電子郵件地址會顯示在帳單和郵件中。",
      },
      security: {
        title: "登入的第二步",
        text: "在此儲存伺服器的憑證之前，擁有完整存取權限的人不應只憑密碼登入。",
      },
      mail: {
        title: "郵件",
        text: "wsctl 用來寄送郵件的帳戶或伺服器。寄送測試郵件即可確認能否送達。",
      },
      taxes: {
        title: "稅務",
        text: "僅在您需要收稅時：在設定中啟用，並為每種稅新增一條規則。",
      },
      currencies: {
        title: "更多貨幣",
        text: "價格可以使用多種貨幣。安裝時選擇的貨幣已經存在。",
      },
      payment: {
        title: "付款方式",
        text: "至少為客戶提供一種付款方式，其他方式可隨時新增。",
      },
      server: {
        title: "伺服器",
        text: "如果由控制面板建立帳戶，則需要伺服器。沒有伺服器時，由員工手動完成。",
      },
      product: {
        title: "產品",
        text: "您販售的產品及其價格。它會立即出現在商店中。",
      },
      registrar: {
        title: "註冊商",
        text: "如果您銷售網域，則需要註冊商。沒有註冊商時，由員工逐一手動註冊。",
      },
      extensions: {
        title: "網域後綴",
        text: "您銷售的每個後綴及其價格。",
      },
      colleagues: {
        title: "同事",
        text: "角色決定一個人可以查看和執行什麼。每位同事都會收到一封用於設定密碼的郵件。",
      },
      order: {
        title: "第一筆訂單",
        text: "在您自己的商店中下單，並在測試模式下付款，看看客戶會看到什麼。",
      },
    },
  },
};
