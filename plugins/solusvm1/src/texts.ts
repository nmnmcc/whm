/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { solusvm1: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "SolusVM 1",
    about: "Sets up virtual machines with SolusVM 1.",
    access: {
      user: {
        name: {
          label: "API ID",
          hint: "In SolusVM under Configuration > API Access, added for the IP address of this server.",
        },
        secret: { label: "API key" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualization",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Node",
        hint: "The name of the node on which machines are made. Leave it empty for a group of nodes.",
      },
      nodeGroup: { label: "Node group ID", hint: "Where no node is named, SolusVM chooses one of this group." },
      planName: { label: "Plan name", hint: "The name of the plan in SolusVM. A machine gets its resources from it." },
      osTemplate: {
        label: "Operating system template",
        hint: "The file name of the template without its extension, such as centos-7-x86_64. Machines are made and reinstalled from it.",
      },
      ips: { label: "IPv4 addresses" },
    },
  }),
  "zh-Hans": words({
    label: "SolusVM 1",
    about: "使用 SolusVM 1 创建虚拟机。",
    access: {
      user: {
        name: { label: "API ID", hint: "在 SolusVM 的 Configuration > API Access 中为本服务器的 IP 地址添加。" },
        secret: { label: "API 密钥" },
      },
    },
    settings: {
      virtualization: {
        label: "虚拟化类型",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "节点", hint: "创建机器所用节点的名称。如使用节点组，请留空。" },
      nodeGroup: { label: "节点组 ID", hint: "未指定节点时，SolusVM 会从该组中选择一个节点。" },
      planName: { label: "方案名称", hint: "SolusVM 中方案的名称。机器的资源取自该方案。" },
      osTemplate: {
        label: "操作系统模板",
        hint: "模板的文件名，不含扩展名，例如 centos-7-x86_64。机器由此创建和重装。",
      },
      ips: { label: "IPv4 地址数" },
    },
  }),
  "zh-Hant": words({
    label: "SolusVM 1",
    about: "使用 SolusVM 1 建立虛擬機器。",
    access: {
      user: {
        name: { label: "API ID", hint: "在 SolusVM 的 Configuration > API Access 中為本伺服器的 IP 位址新增。" },
        secret: { label: "API 金鑰" },
      },
    },
    settings: {
      virtualization: {
        label: "虛擬化類型",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "節點", hint: "建立機器所用節點的名稱。如使用節點群組，請留空。" },
      nodeGroup: { label: "節點群組 ID", hint: "未指定節點時，SolusVM 會從該群組中選擇一個節點。" },
      planName: { label: "方案名稱", hint: "SolusVM 中方案的名稱。機器的資源取自該方案。" },
      osTemplate: {
        label: "作業系統範本",
        hint: "範本的檔案名稱，不含副檔名，例如 centos-7-x86_64。機器由此建立及重新安裝。",
      },
      ips: { label: "IPv4 位址數" },
    },
  }),
  ja: words({
    label: "SolusVM 1",
    about: "SolusVM 1 で仮想マシンを作成します。",
    access: {
      user: {
        name: {
          label: "API ID",
          hint: "SolusVM の Configuration > API Access で、このサーバーの IP アドレスに対して追加します。",
        },
        secret: { label: "API キー" },
      },
    },
    settings: {
      virtualization: {
        label: "仮想化方式",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "ノード", hint: "マシンを作成するノードの名前です。ノードグループを使う場合は空欄にします。" },
      nodeGroup: {
        label: "ノードグループ ID",
        hint: "ノードを指定しない場合、SolusVM がこのグループからノードを選びます。",
      },
      planName: { label: "プラン名", hint: "SolusVM のプラン名です。マシンのリソースはこのプランから取られます。" },
      osTemplate: {
        label: "OS のテンプレート",
        hint: "テンプレートのファイル名を拡張子なしで入力します（例：centos-7-x86_64）。マシンの作成と再インストールに使います。",
      },
      ips: { label: "IPv4 アドレス数" },
    },
  }),
  de: words({
    label: "SolusVM 1",
    about: "Richtet virtuelle Maschinen mit SolusVM 1 ein.",
    access: {
      user: {
        name: {
          label: "API-ID",
          hint: "In SolusVM unter Configuration > API Access, für die IP-Adresse dieses Servers angelegt.",
        },
        secret: { label: "API-Schlüssel" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualisierung",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Knoten",
        hint: "Der Name des Knotens, auf dem Maschinen erstellt werden. Für eine Knotengruppe leer lassen.",
      },
      nodeGroup: { label: "Knotengruppen-ID", hint: "Ist kein Knoten genannt, wählt SolusVM einen aus dieser Gruppe." },
      planName: {
        label: "Name des Plans",
        hint: "Der Name des Plans in SolusVM. Eine Maschine erhält daraus ihre Ressourcen.",
      },
      osTemplate: {
        label: "Betriebssystem-Vorlage",
        hint: "Der Dateiname der Vorlage ohne Endung, zum Beispiel centos-7-x86_64. Daraus werden Maschinen erstellt und neu installiert.",
      },
      ips: { label: "IPv4-Adressen" },
    },
  }),
  fr: words({
    label: "SolusVM 1",
    about: "Crée des machines virtuelles avec SolusVM 1.",
    access: {
      user: {
        name: {
          label: "ID d’API",
          hint: "Dans SolusVM, sous Configuration > API Access, ajouté pour l’adresse IP de ce serveur.",
        },
        secret: { label: "Clé d’API" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualisation",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Nœud",
        hint: "Le nom du nœud sur lequel les machines sont créées. Laissez-le vide pour un groupe de nœuds.",
      },
      nodeGroup: {
        label: "Identifiant du groupe de nœuds",
        hint: "Si aucun nœud n’est indiqué, SolusVM en choisit un dans ce groupe.",
      },
      planName: { label: "Nom du plan", hint: "Le nom du plan dans SolusVM. Une machine en reçoit ses ressources." },
      osTemplate: {
        label: "Modèle de système d’exploitation",
        hint: "Le nom de fichier du modèle sans son extension, par exemple centos-7-x86_64. Les machines sont créées et réinstallées à partir de celui-ci.",
      },
      ips: { label: "Adresses IPv4" },
    },
  }),
  "pt-BR": words({
    label: "SolusVM 1",
    about: "Cria máquinas virtuais com SolusVM 1.",
    access: {
      user: {
        name: {
          label: "ID da API",
          hint: "No SolusVM, em Configuration > API Access, adicionado para o endereço IP deste servidor.",
        },
        secret: { label: "Chave de API" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualização",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Nó",
        hint: "O nome do nó em que as máquinas são criadas. Deixe em branco para usar um grupo de nós.",
      },
      nodeGroup: {
        label: "ID do grupo de nós",
        hint: "Quando nenhum nó é informado, o SolusVM escolhe um deste grupo.",
      },
      planName: { label: "Nome do plano", hint: "O nome do plano no SolusVM. A máquina recebe dele seus recursos." },
      osTemplate: {
        label: "Modelo de sistema operacional",
        hint: "O nome do arquivo do modelo sem a extensão, por exemplo centos-7-x86_64. As máquinas são criadas e reinstaladas a partir dele.",
      },
      ips: { label: "Endereços IPv4" },
    },
  }),
});
