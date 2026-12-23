/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { proxmox: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Proxmox VE",
    about: "Sets up virtual machines with Proxmox VE.",
    access: {
      user: {
        name: { label: "Name of the API token", hint: "With its user, such as root@pam!billing." },
        secret: { label: "API token" },
      },
    },
    settings: {
      node: { label: "Node" },
      guest: { label: "Type of guest", choices: { lxc: "Container (LXC)", qemu: "Virtual machine (QEMU)" } },
      template: {
        label: "Container template",
        hint: "The volume of the template, such as local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
      },
      clone: { label: "Virtual machine to clone", hint: "The ID of the template that new machines are cloned from." },
      cores: { label: "CPU cores" },
      memoryMegabytes: { label: "Memory (MB)" },
      diskGigabytes: { label: "Disk (GB)" },
      storage: { label: "Storage" },
      bridge: { label: "Network bridge" },
      cloudInit: {
        label: "Use cloud-init",
        hint: "Only if the template has a cloud-init drive. It sets the user and the password.",
      },
      start: { label: "Start after creation" },
    },
  }),
  "zh-Hans": words({
    label: "Proxmox VE",
    about: "使用 Proxmox VE 创建虚拟机。",
    access: {
      user: {
        name: { label: "API 令牌名称", hint: "包含其用户，例如 root@pam!billing。" },
        secret: { label: "API 令牌" },
      },
    },
    settings: {
      node: { label: "节点" },
      guest: { label: "实例类型", choices: { lxc: "容器（LXC）", qemu: "虚拟机（QEMU）" } },
      template: {
        label: "容器模板",
        hint: "模板所在的卷，例如 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst。",
      },
      clone: { label: "要克隆的虚拟机", hint: "用于克隆新虚拟机的模板的 ID。" },
      cores: { label: "CPU 核心数" },
      memoryMegabytes: { label: "内存（MB）" },
      diskGigabytes: { label: "磁盘（GB）" },
      storage: { label: "存储" },
      bridge: { label: "网桥" },
      cloudInit: { label: "使用 cloud-init", hint: "仅当模板带有 cloud-init 驱动器时可用，用于设置用户名和密码。" },
      start: { label: "创建后启动" },
    },
  }),
  "zh-Hant": words({
    label: "Proxmox VE",
    about: "使用 Proxmox VE 建立虛擬機器。",
    access: {
      user: {
        name: { label: "API 權杖名稱", hint: "包含其使用者，例如 root@pam!billing。" },
        secret: { label: "API 權杖" },
      },
    },
    settings: {
      node: { label: "節點" },
      guest: { label: "執行個體類型", choices: { lxc: "容器（LXC）", qemu: "虛擬機器（QEMU）" } },
      template: {
        label: "容器範本",
        hint: "範本所在的磁碟區，例如 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst。",
      },
      clone: { label: "要複製的虛擬機器", hint: "用於複製新虛擬機器的範本的 ID。" },
      cores: { label: "CPU 核心數" },
      memoryMegabytes: { label: "記憶體（MB）" },
      diskGigabytes: { label: "磁碟（GB）" },
      storage: { label: "儲存空間" },
      bridge: { label: "網路橋接器" },
      cloudInit: {
        label: "使用 cloud-init",
        hint: "只有範本具備 cloud-init 磁碟機時才可使用，用於設定使用者名稱及密碼。",
      },
      start: { label: "建立後啟動" },
    },
  }),
  ja: words({
    label: "Proxmox VE",
    about: "Proxmox VE で仮想マシンを作成します。",
    access: {
      user: {
        name: { label: "API トークンの名前", hint: "ユーザーを含めて入力します（例：root@pam!billing）。" },
        secret: { label: "API トークン" },
      },
    },
    settings: {
      node: { label: "ノード" },
      guest: { label: "ゲストの種類", choices: { lxc: "コンテナ（LXC）", qemu: "仮想マシン（QEMU）" } },
      template: {
        label: "コンテナのテンプレート",
        hint: "テンプレートのボリュームです（例：local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst）。",
      },
      clone: { label: "複製元の仮想マシン", hint: "複製元のテンプレートの ID です。" },
      cores: { label: "CPU コア数" },
      memoryMegabytes: { label: "メモリ（MB）" },
      diskGigabytes: { label: "ディスク（GB）" },
      storage: { label: "ストレージ" },
      bridge: { label: "ネットワークブリッジ" },
      cloudInit: {
        label: "cloud-init を使う",
        hint: "テンプレートに cloud-init ドライブがある場合のみ使えます。ユーザー名とパスワードを設定します。",
      },
      start: { label: "作成後に起動する" },
    },
  }),
  de: words({
    label: "Proxmox VE",
    about: "Richtet virtuelle Maschinen mit Proxmox VE ein.",
    access: {
      user: {
        name: { label: "Name des API-Tokens", hint: "Mit dem Benutzer davor, zum Beispiel root@pam!billing." },
        secret: { label: "API-Token" },
      },
    },
    settings: {
      node: { label: "Knoten" },
      guest: { label: "Art des Gasts", choices: { lxc: "Container (LXC)", qemu: "Virtuelle Maschine (QEMU)" } },
      template: {
        label: "Container-Vorlage",
        hint: "Das Volume der Vorlage, zum Beispiel local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
      },
      clone: {
        label: "Zu klonende virtuelle Maschine",
        hint: "Die ID der Vorlage, aus der neue Maschinen geklont werden.",
      },
      cores: { label: "CPU-Kerne" },
      memoryMegabytes: { label: "Arbeitsspeicher (MB)" },
      diskGigabytes: { label: "Festplatte (GB)" },
      storage: { label: "Speicherort" },
      bridge: { label: "Netzwerkbrücke" },
      cloudInit: {
        label: "cloud-init verwenden",
        hint: "Nur, wenn die Vorlage ein cloud-init-Laufwerk hat. Damit werden Benutzername und Passwort gesetzt.",
      },
      start: { label: "Nach dem Erstellen starten" },
    },
  }),
  fr: words({
    label: "Proxmox VE",
    about: "Crée des machines virtuelles avec Proxmox VE.",
    access: {
      user: {
        name: { label: "Nom du jeton d’API", hint: "Précédé de l’utilisateur, par exemple root@pam!billing." },
        secret: { label: "Jeton d’API" },
      },
    },
    settings: {
      node: { label: "Nœud" },
      guest: { label: "Type d’invité", choices: { lxc: "Conteneur (LXC)", qemu: "Machine virtuelle (QEMU)" } },
      template: {
        label: "Modèle de conteneur",
        hint: "Le volume du modèle, par exemple local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
      },
      clone: {
        label: "Machine virtuelle à cloner",
        hint: "Le numéro du modèle à partir duquel les machines sont clonées.",
      },
      cores: { label: "Cœurs de processeur" },
      memoryMegabytes: { label: "Mémoire (Mo)" },
      diskGigabytes: { label: "Disque (Go)" },
      storage: { label: "Stockage" },
      bridge: { label: "Pont réseau" },
      cloudInit: {
        label: "Utiliser cloud-init",
        hint: "Uniquement si le modèle possède un lecteur cloud-init. Il définit l’utilisateur et le mot de passe.",
      },
      start: { label: "Démarrer après la création" },
    },
  }),
  "pt-BR": words({
    label: "Proxmox VE",
    about: "Cria máquinas virtuais com Proxmox VE.",
    access: {
      user: {
        name: { label: "Nome do token de API", hint: "Com o usuário antes, por exemplo root@pam!billing." },
        secret: { label: "Token de API" },
      },
    },
    settings: {
      node: { label: "Nó" },
      guest: { label: "Tipo de convidado", choices: { lxc: "Contêiner (LXC)", qemu: "Máquina virtual (QEMU)" } },
      template: {
        label: "Modelo de contêiner",
        hint: "O volume do modelo, por exemplo local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
      },
      clone: { label: "Máquina virtual a ser clonada", hint: "O ID do modelo do qual as novas máquinas são clonadas." },
      cores: { label: "Núcleos de CPU" },
      memoryMegabytes: { label: "Memória (MB)" },
      diskGigabytes: { label: "Disco (GB)" },
      storage: { label: "Armazenamento" },
      bridge: { label: "Ponte de rede" },
      cloudInit: {
        label: "Usar cloud-init",
        hint: "Somente se o modelo tiver uma unidade cloud-init. Ela define o usuário e a senha.",
      },
      start: { label: "Iniciar após a criação" },
    },
  }),
});
