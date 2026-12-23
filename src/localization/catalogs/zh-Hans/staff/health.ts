import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("zh-Hans");

export const health: StaffTexts["health"] = {
  health: {
    well: "wsctl 检查的所有项目均正常。",
    fine: "正常的项目",
    check: {
      ServerSilent: "服务器响应正常",
      DailyWorkLate: "每日任务正常执行",
      JobsWaiting: "任务按时处理",
      MailsOnlyLogged: "已设置邮件服务器",
      MailsNotSent: "邮件正常发出",
      MailsReturned: "邮件能够送达",
      WorkFailed: "没有被放弃的任务",
      SystemSilent: "外部系统有响应",
      UseUnknown: "服务的用量可以获知",
      HookFailing: "通知正常送达",
      KeyEnding: "没有即将过期的 API 密钥",
      TestMode: "支付平台和注册商处于正式环境",
      BackupLate: "备份正常进行",
      DiskFull: "磁盘空间充足",
      MailServerClosed: "邮件服务器可以连接",
      SenderUnproven: "发件域名设有 SPF 和 DMARC",
      ProxyUnknown: "已指定 wsctl 前面的 Web 服务器",
      ClocksApart: "wsctl 与数据库的时钟一致",
      OneStepOnly: "拥有完全访问权限的人使用两步验证",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `服务器 ${name} 自 ${moment} 起没有响应：${checks}。`,
    DailyWorkLate: {
      never: "每日任务从未执行过。在此之前，不会开具账单、发送提醒或暂停服务。wsctl 是否一直在运行？",
      since: (moment: string) =>
        `每日任务上次完成于 ${moment}。在下次完成之前，不会开具账单、发送提醒或暂停服务。wsctl 是否一直在运行？`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, { other: `有 ${jobs.text} 个任务自 ${moment} 起一直在等待。wsctl 是否一直在运行？` }),
    MailsOnlyLogged:
      "尚未设置邮件服务器。邮件只会写入程序的日志。请添加一个用于发送的邮件账户，或请运行 wsctl 的人设置 WSCTL_SMTP_HOST。",
    MailsNotSent: (mails: Count) => plural(mails, { other: `最近七天有 ${mails.text} 封邮件未能发出。` }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        other: `最近七天有 ${mails.text} 封邮件被退回。`,
      }),
    WorkFailed: (jobs: Count) => plural(jobs, { other: `有 ${jobs.text} 个任务已被放弃。` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, { other: `${name} 上次没有响应，一天内共 ${calls.text} 次。` }),
    UseUnknown: (services: Count) =>
      plural(services, {
        other: `有 ${services.text} 个按用量计费的服务已连续两天无法获知用量。在其服务器报告用量之前，这部分费用无法开具账单。`,
      }),
    HookFailing: (name: string, moment: string) => `通知“${name}”自 ${moment} 起未能送达。`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `${owner} 的 API 密钥“${name}”将于 ${moment} 过期。届时，使用它的程序将无法执行任何操作。请及时更换。`,
      over: (name: string, owner: string, moment: string) =>
        `${owner} 的 API 密钥“${name}”已于 ${moment} 过期。使用它的程序无法执行任何操作。请更换；如不再需要，请将其删除。`,
    },
    TestMode: (name: string) => `${name} 处于测试模式。经过它的一切都不是真实的。`,
    BackupLate: {
      never: "wsctl 应当每天备份一次，但至今尚未进行过备份。",
      since: (moment: string) => `上次备份完成于 ${moment}。备份应当每天进行一次。`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, { other: `有 ${admins.text} 位管理员拥有完全访问权限，却只用密码登录。` }),
    DiskFull: (free: string, size: string) =>
      `存放 wsctl 文件的磁盘总容量为 ${size}，仅剩 ${free}。磁盘写满后将无法上传文件，同一磁盘上的数据库也会停止运行。`,
    MailServerClosed: (server: string, detail: string) =>
      `wsctl 无法连接邮件服务器 ${server}（${detail}）。每封邮件会在大约三小时内反复重试。请让运行 wsctl 的人检查 WSCTL_SMTP_HOST 及相关变量。`,
    SenderUnproven: (domain: string, records: string) =>
      `发件域名 ${domain} 的 DNS 中没有 ${records} 记录。其他邮件服务器可能会拒收这些邮件，或将其视为垃圾邮件。`,
    ProxyUnknown:
      "WSCTL_TRUSTED_PROXIES 没有列出 wsctl 前面的 Web 服务器。所有访问看起来都来自同一个地址，因此几次登录失败就会让所有人都无法登录。请让运行 wsctl 的人设置此变量。",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        other: `wsctl 与其数据库的时钟相差 ${seconds.text} 秒。其中一个不准，登录验证码、链接和任务的时间会因此出错。请让两台服务器都与网络时间同步。`,
      }),
    copy: "复制为 JSON",
    download: "下载（JSON）",
    vitals: "运行环境",
    engine: "运行于",
    commit: "Git 提交",
    disk: "磁盘可用空间",
    ofDisk: (free: string, size: string) => `${free}，共 ${size}`,
    dailyWork: "上次每日任务",
    noDailyWork: "尚未执行",
    database: "数据库大小",
    attachments: "附件",
    files: (files: Count, size: string) => plural(files, { other: `${files.text} 个文件，${size}` }),
    jobs: "等待中的任务",
    lastBackup: "上次备份",
    noBackup: "暂无",
    lastUpdate: "上次更新",
    fromTo: (from: string | null, to: string) => (from === null ? `${to} 的插件` : `从 ${from} 到 ${to}`),
    backupBefore: "更新前的备份",
    backups: {
      unplanned:
        "尚未设置备份的存放位置，因此 wsctl 不会进行备份。在设置之前，请在您自己的备份中包含数据库、附件目录和密钥。",
      planned: "wsctl 的备份包含数据库以及存放在其服务器上的附件，但不包含密钥。请将密钥另行保存在别处。",
      plan: "设置备份",
    },
  },
  first: {
    intro: "从空白安装到第一笔订单。所需内容就绪后，该步骤即完成，您以后可以随时返回任一步骤。",
    all: "所有步骤",
    done: "已完成",
    later: "按需设置",
    open: "待完成",
    ready: "可以迎接客户了。他们需要的一切都已就绪。",
    left: (steps: Count) => plural(steps, { other: `还剩 ${steps.text} 个步骤即可迎接客户。` }),
    go: "查看入门步骤",
    step: {
      company: {
        title: "公司",
        text: "名称、地址和电子邮箱会显示在账单和邮件中。",
      },
      security: {
        title: "登录的第二步",
        text: "在此保存服务器的凭据之前，拥有完全访问权限的人不应只凭密码登录。",
      },
      mail: {
        title: "邮件",
        text: "wsctl 用来发送邮件的账户或服务器。发送测试邮件即可确认能否送达。",
      },
      taxes: {
        title: "税务",
        text: "仅在您需要收税时：在设置中启用，并为每种税添加一条规则。",
      },
      currencies: {
        title: "更多货币",
        text: "价格可以使用多种货币。安装时选择的货币已经存在。",
      },
      payment: {
        title: "付款方式",
        text: "至少为客户提供一种付款方式，其他方式可随时添加。",
      },
      server: {
        title: "服务器",
        text: "如果由控制面板创建账户，则需要服务器。没有服务器时，由员工手动完成。",
      },
      product: {
        title: "产品",
        text: "您销售的产品及其价格。它会立即出现在商店中。",
      },
      registrar: {
        title: "注册商",
        text: "如果您销售域名，则需要注册商。没有注册商时，由员工逐一手动注册。",
      },
      extensions: {
        title: "域名后缀",
        text: "您销售的每个后缀及其价格。",
      },
      colleagues: {
        title: "同事",
        text: "角色决定一个人可以查看和执行什么。每位同事都会收到一封用于设置密码的邮件。",
      },
      order: {
        title: "第一笔订单",
        text: "在您自己的商店中下单，并在测试模式下付款，看看客户会看到什么。",
      },
    },
  },
};
