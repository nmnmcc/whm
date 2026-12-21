import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("zh-Hant");

export const health: StaffTexts["health"] = {
  health: {
    well: "wsctl 檢查的所有項目均正常。",
    fine: "正常的項目",
    check: {
      DailyWorkLate: "每日工作正常執行",
      JobsWaiting: "工作按時處理",
      MailsOnlyLogged: "已設定郵件伺服器",
      MailsNotSent: "郵件正常寄出",
      WorkFailed: "沒有被放棄的工作",
      SystemSilent: "外部系統有回應",
      HookFailing: "通知正常送達",
      TestMode: "付款平台和註冊商處於正式環境",
      BackupLate: "備份正常進行",
      OneStepOnly: "擁有完整存取權限的人使用兩步驟驗證",
    },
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
    WorkFailed: (jobs: Count) => plural(jobs, { other: `有 ${jobs.text} 個工作已被放棄。` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, { other: `${name} 上次沒有回應，一天內共 ${calls.text} 次。` }),
    HookFailing: (name: string, moment: string) => `通知「${name}」自 ${moment} 起未能送達。`,
    TestMode: (name: string) => `${name} 處於測試模式。經過它的一切都不是真實的。`,
    BackupLate: {
      never: "wsctl 應當每天備份一次，但至今尚未進行過備份。",
      since: (moment: string) => `上次備份完成於 ${moment}。備份應當每天進行一次。`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, { other: `有 ${admins.text} 位管理員擁有完整存取權限，卻只用密碼登入。` }),
    vitals: "執行環境",
    engine: "執行於",
    database: "資料庫大小",
    attachments: "附件",
    files: (files: Count, size: string) => plural(files, { other: `${files.text} 個檔案，${size}` }),
    jobs: "等待中的工作",
    lastBackup: "上次備份",
    noBackup: "尚無",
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
    optional: "選填",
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
        text: "新增一個用於寄送的郵件帳戶，或請執行 wsctl 的人透過 WSCTL_SMTP_HOST 設定郵件伺服器。然後從任一郵件範本給自己寄一封測試郵件。",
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
        text: "請至少啟用一個付款平台或銀行轉帳。請先使用平台的測試模式。",
      },
      server: {
        title: "伺服器",
        text: "如果由控制面板建立帳戶，則需要伺服器。沒有伺服器時，由員工手動完成。",
      },
      product: {
        title: "產品",
        text: "先新增一個產品群組，再在其中新增帶有價格的產品。它會立即出現在商店中。",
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
