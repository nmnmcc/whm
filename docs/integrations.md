---
title: Panels, registrars and payments
description: What each panel, registrar, payment provider, tax authority and access point can do, what to set up on its side, and what happens when one does not answer.
order: 6
---

wsctl speaks to thirteen panels, three registrars, one access point of Peppol, and the payment providers and tax
authorities below, bank transfers among them. Each is a plugin that comes with wsctl, and [Writing a
plugin](plugins.md) says how another one is added.

All of these connections are tested against simulated systems and not against live accounts so far. Try yours in its test
environment first, with each thing that you will need: set up, suspend, reactivate, change, delete.

## Whether a connection works

**Settings → All connections** has everything outside that wsctl works with in one list: payment providers, registrars,
mail accounts, notifications, services to sign in with, your own applications, access points and tax authorities. What does not work, or waits for
somebody's consent, stands at the top, and the number in red beside **Connections** says how much of that there is. Each
connection has

- a small bar for each of the last 14 days: black if everything was answered, red if nothing was, half red if some of it
  was not, and grey if nothing happened,
- when something last went well,
- **Test**, which asks the other system for something that changes nothing. A mail account that sends writes you a mail, and
  the receiver of a notification gets an event that is only a test.

A connection fails when the other system does not answer, or when a test shows that it does not let wsctl in, and until
something goes well again. A card that is declined and a domain name that is taken are answers, so they do not count.

wsctl tests every connection that is on once a day, and whenever you save its settings. **Test all** does it at once.
Neither sends a mail or a message to anybody. So notifications are not among them: whether they arrive is seen by those
that were sent. Bank transfer has nothing that could be tested.

**New connection** has all services that wsctl can be connected with, what each asks for, and the way to its form.

The page of an account at a payment provider, a registrar, an access point or a tax authority shows more: the last 30
days, how many calls there were today and how many got no answer, how long an answer took on average in these days, whether
the account is one for tests where the provider tells, the last test, the settings, and the last calls.

### Replace a key

A key that ends, or that somebody has seen who should not have, is replaced on the page of the account. Each secret that is
stored there has the day on which it was entered and who did that, but never the secret itself. **Replace** takes the new
one and leaves every other setting as it is:

1. Make the new key at the provider, and leave the old one valid for now.
2. Press **Replace** at the key in wsctl, and enter the new one. wsctl tries it first. One that does not work is not
   stored, and the old one stays in use.
3. Delete the old key at the provider.

A provider that signs its notifications may have sent some with the old secret just before. For those, choose how long the
**Former value** stays valid: not at all, for an hour, or for a day. Until then, wsctl takes notifications that were signed with either of
them, and nothing else uses the old one. If somebody else knows it, choose **Invalid at once**. After that time
wsctl deletes it. Replacing a secret again ends the former one at once.

### A key that ends

Many services let a key or a client secret end by itself, and few of them say so to a program. Enter that day as **Valid
until** where you enter or replace the secret: at payment providers, registrars and the others above, at mail accounts and at
services to sign in with. Two weeks before, the connection says **Expires soon** in the list and on its page, and
**Operations → Status → Health** says it too, until there is another secret. Nothing is switched off because of
that day: what the service still takes goes on working.

## When another system does not answer

wsctl first writes down what is to be done, in the same transaction as the reason for it, and does it in the background
after that. So a payment is booked whether or not the panel is there at that moment.

What happens then depends on the answer:

| The other system                                | wsctl                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| does it                                         | notes it, and tells the customer by mail                                                                |
| cannot be reached, or answers with nonsense     | tries again after 10 seconds, 30 seconds, 90 seconds and so on, 8 times in all within about three hours |
| refuses, such as for a package it does not know | gives up at once, as asking again would not help                                                        |

What was given up is in **Operations → Status → Health**, and the staff get a mail about it. Once the cause is
gone, press **Try again**. If you did it by hand, press **Dismiss**.

Each call and its answer is in **Operations → Records → Module calls**, without passwords and keys, for as many days as
**Settings → Data retention** says for the calls of other systems. A customer is only told that something did not work, and there you see why. Below a call
stands how the same went before and after it, so you see at once whether it works again. The
searches for free names and the daily look at what services use are not in there, as they would hide the rest: what goes
wrong with them is in the log of wsctl. wsctl waits a minute for an answer. If one got lost, it finds out whether the
thing was done, so that no account is made twice and no domain is ordered twice.

## Panels

A server is added in **Operations → Servers**, where wsctl [tries the connection](first-steps.md#6-a-server) before it is
saved. The product says what the panel is told, and which group of servers it can be set up on. The page of a server has
its last day, what its services bring in, those that fill their storage most, and the switch **Accept new services**.
Servers on which that is off take nothing new, nor do those that are full, and what they have already stays as it is. Of
the others, each group takes, as **Operations → Servers** says below the list of servers:

- **Emptiest first**: the server with the smallest share of its limit if all servers of the group have a limit, and else
  the one with the fewest services. Groups fill so unless they are told otherwise, and so do products without a group.
- **In turn**: each server in turn, in the order in which they were added, after the one that took the latest service.

If none has room, the work fails with a message that says so.

wsctl chooses the user name, from the domain and four random characters, and a password of 20 characters with signs such
as `!` or `%`. Both are in the welcome mail. In **Settings → Orders and services**, under **New accounts at panels**,
names can be eight random characters instead, and passwords longer, or without signs for panels and programs that handle
them badly. A suspension that staff give no reason for says that it is a decision of the staff.

Each panel sets up, suspends, reactivates and deletes accounts, changes their plan and their password. Beyond that:

| Panel         | Usual port | Signs in with                  | Shows what is used | Signs the customer in | Limits from options          | Start, shut down, restart, reinstall | Lists its accounts |
| ------------- | ---------- | ------------------------------ | ------------------ | --------------------- | ---------------------------- | ------------------------------------ | ------------------ |
| cPanel & WHM  | 2087       | user and API token             | disk               | yes                   | 11                           | no                                   | yes                |
| DirectAdmin   | 2222       | user and login key or password | disk and traffic   | no                    | 20                           | no                                   | yes                |
| Enhance       | 443        | organisation and access token  | no                 | yes                   | no                           | no                                   | yes                |
| HestiaCP      | 8083       | access key and secret key      | disk and traffic   | no                    | no                           | no                                   | yes                |
| InterWorx     | 2443       | e-mail and password, or a key  | disk and traffic   | no                    | 14                           | no                                   | yes                |
| Plesk         | 8443       | user and password, or a key    | no                 | no                    | add-on plans                 | no                                   | yes                |
| Virtualmin    | 10000      | master administrator, password | disk and traffic   | yes                   | 7                            | no                                   | yes                |
| Proxmox VE    | 8006       | API token                      | disk of containers | no                    | cores, memory, disk          | yes                                  | no                 |
| Virtualizor   | 4085       | API key and API password       | disk and traffic   | no                    | cores, memory, disk, traffic | yes                                  | no                 |
| SolusVM 1     | 5656       | API ID and API key             | no                 | no                    | plan                         | yes                                  | no                 |
| SolusVM 2     | 443        | API token                      | disk and traffic   | no                    | plan                         | yes                                  | no                 |
| Hetzner Cloud | 443        | API token                      | traffic            | no                    | server type                  | yes                                  | no                 |
| Pterodactyl   | 443        | API key                        | disk               | no                    | all of its settings          | yes                                  | no                 |

cPanel & WHM, DirectAdmin, InterWorx, Plesk and Virtualmin need a domain, except for a reseller at Plesk. Proxmox VE
changes cores and memory, and a larger disk for containers, and the password of virtual machines only if they have
cloud-init, from their next start. Virtualizor changes neither the plan nor the password of a machine. SolusVM 2 and
Hetzner Cloud choose a new password themselves: staff and customers ask for one instead of typing it, wsctl keeps it as
the password of the service, and the customer who asked sees it once.

Hetzner Cloud, containers of Proxmox VE and its virtual machines with cloud-init are made with the [SSH key](fields.md#servers) of
whoever orders them. At the others customers sign in with the password.

The page of a machine tells its customer how to sign in to it, and at Proxmox VE and Hetzner Cloud also what it does
[at the moment](#what-a-machine-does). Of the server on which machines run customers see nothing but its **Name for customers**.

At cPanel & WHM, Enhance and HestiaCP customers [restore backups](#the-backups-of-a-website) themselves.

Only cPanel & WHM puts [links back to wsctl](#links-back-to-wsctl) into its accounts.

**Packages become products.** cPanel & WHM, DirectAdmin, Enhance, HestiaCP, InterWorx, Plesk and Virtualmin tell wsctl which
packages or plans they have. **Import packages** in **Products → Products** lists those of a server, with what each allows, how many
accounts have it, and the products that use it already. Tick what you sell, give it a name and a price per month or per
year, and choose the product group. Each package becomes a [draft](billing.md#changes-of-a-product) that names it, asks for a domain and is set up on
the servers of the same group. If you choose a new product group, the store compares its products by [what the packages
limit](customizing.md#plans-side-by-side). Nothing changes at the panel.

**The package of a product is a choice** among those that its servers have. wsctl reads them every night, and at once with
**Read again** on the page **Setup** of a product. Beside the form stands what the chosen package holds, and which servers can
have the product, with how many services each has. **Package missing** marks a server that does not have it: a service that gets
there cannot be set up. Until a server of a panel has told its packages, and at all other panels, you type the name.

If a server has a certificate that it made itself, switch off **Check certificate** for it. wsctl then speaks to it only
through the one certificate that you trust. Until there is one, the page of the server shows the SHA-256 fingerprint of
the certificate that the server shows, and **Trust certificate** takes it. Compare it first with what the server itself
says, at the port of its panel:

```bash
openssl s_client -connect localhost:2087 </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256
```

A server that later shows another certificate is not reached until you trust that one: it has a new one of its own, or
somebody stands between wsctl and the server. The page of the server asks for it again, and the log keeps who trusted
which. Its status address is read in the same way, so it has to show the same certificate. A real certificate spares you
all of that.

The page of a service begins with how its customer gets in: **Control panel** signs them in, with links to parts of the
panel beside it, such as webmail and files. Below are the user name, the server, its address and the name servers, each
with a button that copies it, the password behind **Show**, and the way to another one. If the panel does not answer, the page says so and shows
the rest.

**A product without a panel** is set up by staff. What they do on its page changes the status and tells the customer,
and the rest is done by hand. When wsctl itself sets up, suspends, reactivates, deletes or changes such a service, after
a payment, a debt or a wish of the customer, it opens a ticket in the **Department for work by hand** of **Settings →
Orders and services**, if one is chosen. The ticket belongs to the customer and names the service. Its message is a note
for staff, so the customer hears of it only when staff answer.

### cPanel & WHM

Make an API token in WHM, for `root` or for a reseller, with the right to create, change, suspend and delete accounts, to
create user sessions, and to perform cPanel API and UAPI functions through the WHM API. **Package** is the name of the package in WHM, with the prefix of the reseller if there is one.
With **Keep the DNS zone**, the domain of a deleted account stays in the DNS of the server, for instance if its mail is
elsewhere. With **Dedicated IP address**, each account gets a free address of the server.

A new account is in the language of the customer if that is English, German or Japanese. For the others, cPanel takes
the language that is set at the server.

A **Reseller account** may have a number of accounts in all, and disk and traffic in all, which WHM limits only together.
With **Overselling**, it may give its customers more of these than it has. wsctl sets these limits again at every change,
so changes made in WHM last only until then. The name servers of a reseller are those of the server, as WHM gives them.

Customers go from the page of their service to cPanel, or directly to its mailboxes, files, databases, backups or
domains, or to webmail, without a password. [The mail of the website](#the-mail-of-a-website) they look after without cPanel.

Staff whose role has **Server panels** go from the page of the server to WHM with **Sign in to the
panel**, as the user of the token, without its password. The log says who did.

#### The mail of a website

The page of a service lists its mailboxes, with the space that each uses and whether cPanel suspended it, and what is
forwarded. Customers make, change and delete both there, and say what becomes of mail to an address that nobody has: it
goes back to whoever wrote it, it is discarded, or a mailbox gets it. Everything is changed in cPanel at once, and the log
of the account says who did it.

- Forwards to programs, which only cPanel can make, are not listed and stay as they are.
- A new mailbox gets the space that cPanel gives if none is entered. When one is changed, no number means no limit.
- With the servers and ports for mail programs there is a picture that a telephone reads, and a profile with which Mail on
  iPhone, iPad and Mac sets itself up. Neither holds the password.
- Whoever makes a mailbox can have these settings sent to an address. The mail is the template **Settings of a mailbox**.
  A customer can have ten of them sent in an hour, once they have [confirmed their own address](security.md#whose-an-address-is).

wsctl changes only mailboxes and forwards that cPanel lists for the account of the very service, although the token of WHM
could change others.

#### Links back to wsctl

cPanel can show links to pages of wsctl in each account, such as to the invoices or to contact support. Choose them
under **Links in cPanel** in the settings of services, in the order in which cPanel shows them. Each has
the usual name in the language of the owner of the account, unless you give it another one in that language. When you
save, wsctl puts them into every account that runs, and into each new one when it is set up.

Each link has a token of its own, which changes whenever the links are put into the account again. When somebody follows
one, cPanel asks wsctl with the token at `/panel/entrance` where to send them. If **Links that sign customers in** is
switched on and the customer has not refused them, they come in as the owner of the account, without a password and
without a second step, and the log has an entry for that. Otherwise they come to the page and sign in themselves. So
whoever can sign in to the account at cPanel can then do in wsctl what its owner can: switch those links on only if that
is what you want. The links of other programs in cPanel stay as they are. The API token needs the right to manage
integration links.

### DirectAdmin

Make a login key for an administrator or a reseller. The account gets the **IP address** of the product, or that of the
server if the product has none. One of them has to be there.

With **Reseller account**, each service is a reseller, made with the reseller package that **Package** names. Only an
administrator makes resellers, so wsctl needs the login key of one. The reseller's own domain is at the main address of
the server, and the product has no IP address.

- Options can set the disk space and the traffic of a reseller, which DirectAdmin then calls a custom package. It takes
  its other limits only together with everything else that a reseller may do, and its documentation does not say what
  that is. So they stay those of the package, and wsctl makes or changes no reseller whose options set one.
- To suspend a reseller also suspends all users that it made, and to delete a reseller also deletes all of them.
- What a reseller uses is what it and its users use together, of the limits of the reseller. DirectAdmin tells this only
  through its newer interface, under `/api`.

Staff whose role has **Server panels** go from the page of the server to DirectAdmin with **Sign in to
the panel**, as the user of the login key, without its password. DirectAdmin makes a login URL for this, which it keeps
among the login keys of that user, so login keys have to be allowed for it. The URL is bound to no address, as the one
that wsctl sees need not be the one that DirectAdmin sees. The log says who signed in.

### Enhance

wsctl speaks to the API of the control panel of Enhance. Make an access token with the role SuperAdmin there, and enter
it with the ID of your organisation as the **Organisation ID**. The reference of the API does not name its address;
wsctl uses `/api` at the address of the control panel, at port 443.

- Each customer is an organisation of its own, a customer of yours, owned by a login with the e-mail address of the
  customer. wsctl makes both with the first service of a customer, with the password of that service and the language of
  the customer, and uses the organisation again for all [that they order](#whose-user-it-is), so that a customer signs in
  once for all their services. This address is the user name of each service. If Enhance has a login with that address
  already, it becomes the owner. Organisations and logins stay when services are deleted. If the answer to the making of an
  organisation gets lost, the organisation stays behind without an owner, and wsctl makes another one: delete the empty
  one in Enhance.
- Each service is a subscription of that organisation to the **Service plan** of your organisation, named by the ID of the
  service, which is how wsctl finds a subscription that an earlier attempt made. A service with a domain gets a website
  for it in the subscription.
- Enhance keeps all limits in plans, so an option can only choose another plan.
- To suspend and to reactivate are those of the subscription; Enhance keeps no reason. To delete deletes the subscription
  with its websites and all their data.
- A new password is that of the login, so it is the same for all services of the customer.
- Customers go from the page of their service to Enhance as the owner of their organisation, through a link that signs
  them in once.

wsctl does not show what a subscription uses: Enhance tells it, but does not document in which unit it counts disk space.

### HestiaCP

Make an access key as the first administrator of HestiaCP, under **Access Keys** with all permissions, or on the server
with `v-add-access-key admin '*' wsctl json`, where `admin` is the name of that administrator. A key with the permission
`billing` alone is not enough to import packages, as it lets nobody list them. Enter the access key and its secret key. In the settings of the server, the API has to be on and to allow the address of wsctl's server.

Each service is a user of its own, with the user name from wsctl and the e-mail address and the language of the
customer. Its domain gets a website, a DNS zone and mail, as far as the package allows, at the **IP address** of the
product, or at one that HestiaCP chooses.

- **Package** is the name of a package in HestiaCP. It holds all limits of a user, so an option can only choose another
  package. HestiaCP refuses a package that is smaller than what the user uses already.
- HestiaCP keeps no reason for a suspension, and changes no password while a user is suspended.
- To delete means to delete the user with all its domains, databases and cron jobs. Its backups stay on the server.
- A name loses its quotes and angle brackets, which HestiaCP does not take. A password that begins with `/tmp/` is
  refused, as HestiaCP would read it from a file of that name.
- HestiaCP counts what a user uses from time to time, so a new user shows nothing at first.

wsctl cannot sign the customer in to HestiaCP: it has no documented way.

### InterWorx

wsctl speaks to NodeWorx, where administrators and resellers work. It signs in with the e-mail address and the password
of a NodeWorx user, or with an API key from **NodeWorx › API Key**: leave the **E-mail address** empty and paste the key
with its first and its last line. The key of a reseller lets wsctl do what that reseller may do.

Each service is a SiteWorx account with the domain of the service as its master domain and the user name from wsctl as
its Unix user. Its owner signs in to SiteWorx with the e-mail address of the customer. The account gets the **IP
address** of the product, or that of the server, and the language of the customer where InterWorx has it.

- **Package** is the name of a SiteWorx package. InterWorx copies the limits of a package into an account and keeps them
  when the package changes. So wsctl reads the package and sends all its limits when it makes or changes an account, and
  what was changed by hand in NodeWorx is then lost.
- To suspend shows the reason to the customer at the sign-in of SiteWorx. After a reactivation, InterWorx needs up to
  five minutes to let the customer in again.
- A new password is also that of the account's own FTP account.
- To delete means to delete all files and data of the account.
- A limit of `unlimited` is 999999999 at InterWorx, as in its package Unlimited.

wsctl cannot sign the customer in to SiteWorx: what InterWorx answers to that is not documented.

### Plesk

wsctl signs in with a user and a password, or with a secret key. For a key, run `plesk bin secret_key --create` on the
server and leave the **User name** empty. With `-ip-address` and the address of wsctl's server after it, Plesk refuses
the key from anywhere else.

Each service becomes a customer of its own in Plesk, with one subscription to the **Service plan**. When the service is
deleted, so is this customer, if wsctl made it. An IP address is needed as with DirectAdmin.

With **Reseller account**, each service is a reseller instead, with the reseller plan that **Service plan** names. It gets
no website, so it needs no domain, and the product has no IP address. Only the administrator of Plesk manages resellers,
so wsctl has to sign in as the administrator, or with a key of theirs.

- Options can choose another reseller plan. Plesk gives add-on plans only to subscriptions, so wsctl makes or changes no
  reseller whose options name one.
- To suspend a reseller disables it, and to delete one removes it with all its settings. Plesk's documentation does not
  say what becomes of the reseller's customers and their subscriptions when it is suspended or deleted. Try both with a
  reseller that has a customer of no value before you sell resellers.

Staff whose role has **Server panels** go from the page of the server to Plesk with **Sign in to the
panel**, as the user that wsctl signs in as, or as the owner of its secret key, without a password. Plesk makes a session
for this, for the address from which they asked, but holds the session to that address only if **Allow IP address
changes during a single session** is switched off in its settings. The log says who signed in.

### Virtualmin

wsctl signs in as the master administrator of Virtualmin, such as `root`, with its password, at the port of Webmin:
Virtualmin lets nobody else use its remote API. Each call runs one of Virtualmin's programs for the command line.

Each service is a top-level virtual server for the domain of the service, with the user name from wsctl, the password of
the service, the e-mail address of the customer as its contact and the name of the customer as its description. It gets
the features and the limits of the **Service plan**, which names an account plan of Virtualmin.

- Options can choose another plan, and set the disk space of the server and of its owner, the traffic, and how many
  domains, parked domains, mailboxes, forwarders and databases the owner may have. Virtualmin calls these sub-servers,
  alias servers, mailboxes, aliases and databases.
- A change gives the server the limits of its plan, and then those of its options. Its features stay as they are, as
  Virtualmin deletes what a feature holds when it is switched off.
- To suspend disables the server with the reason. To delete deletes it with its sub-servers, mailboxes and alias servers.
- What a server uses is told only where Virtualmin keeps disk quotas, and its traffic only where Virtualmin counts it.
- Virtualmin takes each line of a value for an argument of its own, so wsctl gives it no password of several lines. A
  name loses its colons, which Virtualmin does not take in a description.
- Customers go from the page of their service to Virtualmin as the owner of the server, through a link that signs them in
  once within an hour.

Virtualmin documents its programs and their options, but not the names in its answers in JSON. wsctl reads them as
Virtualmin's own code writes them. wsctl cannot sign staff in to Virtualmin: its links for that sign in as `root`, who need
not be the user of wsctl.

### Proxmox VE

Make an API token, such as `root@pam!billing`, and enter this as its name. If the token has its own permissions, it needs
those to make, change, start, stop and delete guests, on the storage as well. For [what a machine
does](#what-a-machine-does) it needs `VM.Audit`, and for the addresses of virtual machines `VM.GuestAgent.Audit`.

- A **Container (LXC)** is made from a **Container template**, with an address from DHCP. Its user is `root`, who also gets
  the SSH key of the customer.
- A **Virtual machine (QEMU)** is a full clone of a template. It keeps the disk and the network of that. With **Use
  cloud-init** it gets a user, a password and, if the customer has given one, an SSH key.
- wsctl marks each guest with the tag `wsctl-` and the ID of the service. Leave the tag there. wsctl does nothing to a
  guest that does not have it, as Proxmox gives the ID of a deleted guest to the next one.
- To suspend means to stop the guest, hard.
- To delete means to delete its disks too, and to take it off the lists of backup jobs and replication. Backups themselves
  stay.
- If making a guest fails for good, look for one that was left behind.
- To reinstall means to stop the guest and make it anew from the template, with the same ID and the same settings. A
  virtual machine is deleted and cloned again. What was on its disks is lost.

Staff start, shut down, restart and reinstall a guest on the page of its service. Customers can do on theirs what
**Machine actions for customers** in **Settings → Orders and services** allows. Each of these is in the log.

### Virtualizor

Make an API pair in Virtualizor under **API Credentials**, and enter its key as the **API key** and its password as the
**API password**. If you restrict the pair to some addresses, allow the one of wsctl's server. wsctl speaks to the master,
at port 4085, which has a certificate that it made itself until you give it another.

A product names the **Plan ID**, the **Operating system ID** of the template, the **Server ID** where machines are made, of
which the master is 0, and how many **IPv4 addresses** a machine gets. **CPU cores** and **Memory (MB)** count instead of
those of the plan, if they are given.

- A machine belongs to a user of Virtualizor, who signs in to its panel with the e-mail address of the customer. wsctl
  makes the user with the first machine of a customer, with the password of that service, and all later machines of the
  customer belong to the [same user](#whose-user-it-is). Users stay when their machines are deleted.
- The host name of a machine is the domain of its service, or else the user name that wsctl chose. If the answer to the
  creation of a machine gets lost, wsctl takes the machine of the user with this host name. So give the machines of one
  customer different domains.
- wsctl keeps the ID of each machine and of its user, and does nothing to a machine that has another user now.
- To suspend and to reactivate are those of Virtualizor, which stop a machine and keep its user from starting it.
- To shut down asks the system of the machine to end. To reinstall installs the template anew, with the password of the
  service; what was on the disk is lost.
- What a machine uses is what Virtualizor counts on its active server.

wsctl cannot set the password of a machine later, as Virtualizor changes it only together with settings that it would
reset to their defaults, such as ACPI and the firmware. Nor can it sign customers in: the single sign-on of Virtualizor
needs an API pair of the customer's own user. A machine keeps the plan that it was made with: when the product or an option changes, only the cores, the memory,
the disk and the traffic change with it. Virtualizor does not answer with what it made, so wsctl looks for a new machine
in the list of all machines, and tries again later if it is not there yet.

### SolusVM 1

In SolusVM, add an API user under **API Access** in **Configuration** for the IP address of wsctl's server, and enter its
ID as the **API ID** and its key as the **API key**. SolusVM lets the pair in from that address alone. wsctl speaks to the
master, at port 5656, which often has a certificate that it made itself.

A product names the **Virtualization**, the **Node** by its name or else a **Node group ID** of which SolusVM chooses a
node, the **Plan name**, the **Operating system template** by its file name without the extension, and how many **IPv4
addresses** a machine gets.

- Each service has a client of its own in SolusVM, with the user name and the password of the service and the e-mail
  address of the customer. With them, the customer signs in to the panel of SolusVM. wsctl makes the client with the
  machine and deletes it with the machine, and takes over no client of the same name with another e-mail address.
- The host name of a machine is the domain of its service, or else the user name. The root password is the one of the
  service, and a new password is that of root and of the client.
- wsctl keeps the ID of each machine and of its client, and does nothing to a machine that has another client now. If the
  answer to the creation of a machine gets lost, wsctl looks for the machine of the client on the nodes of its
  virtualization.
- To suspend and to reactivate, to shut down and to restart are those of SolusVM. To reinstall builds the machine anew
  from the template of the product; what was on the disk is lost, and SolusVM takes no password for it.
- A change of the plan changes the disk with it.

wsctl does not show what a machine uses, as SolusVM does not document the units in which it tells that. Nor does it sign
customers in: SolusVM does not document how its keys for signing in lead to its panel.

### SolusVM 2

Make an API token of an administrator of SolusVM and enter it as the **API token**. The server is the one of SolusVM's
management, at port 443; it needs no user name.

A product names the **Project ID** of a project of that administrator, in which all machines are made, and the **Plan
ID**, the **Location ID** and the **Operating system ID** of the image.

- Customers have no user in SolusVM and do not sign in there, as with what SolusVM calls prepaid billing.
- wsctl writes `wsctl-` and the ID of the service as the description of each machine, which is how it finds a machine
  that an earlier attempt made. Leave the description as it is: wsctl does nothing to a machine that does not have it.
- The host name of a machine is the domain of its service, or else the user name that wsctl chose. The root password is
  the one of the service.
- To suspend and to reactivate are those of SolusVM, which stop a machine and keep it from being started.
- To shut down asks the system of the machine to end, and so does a restart. To reinstall installs the image of the
  product anew; what was on the disk is lost, and SolusVM takes no password for it.
- What a machine uses is its disk and the traffic in both directions. SolusVM does not document the units of its
  traffic limits, so wsctl shows none.

A new password of root is one that SolusVM chooses. A change of the plan
resizes the machine; SolusVM refuses to make a disk smaller. SolusVM does its work after it has answered, so a machine
may still be being made, or deleted, for a while.

### Hetzner Cloud

In the Hetzner Console, choose the project where the machines shall be, and generate a token under **API Tokens**
in **Security**. A token belongs to one project, so a server in wsctl is a project: its host name is `api.hetzner.cloud`, at port
443, and it needs no user name.

A product names the **Server type**, such as `cpx22`, the **Image**, such as `ubuntu-24.04`, and the **Location**, such
as `nbg1`.

- Customers have no access to Hetzner, as all machines are in the project of the operator.
- wsctl gives each machine the label `wsctl-service` with the ID of its service, which is how it finds a machine that an
  earlier attempt made. Leave the label there: wsctl does nothing to a machine that does not have it.
- The name of a machine is the domain of its service, or else the user name that wsctl chose. Hetzner wants it to be
  unique in the project, so give the machines of all customers different domains.
- Hetzner takes no root password. wsctl gives the machine cloud-init user data that sets the password of the service for
  `root` as it starts for the first time, and again when it is reinstalled. So the image needs cloud-init. Hetzner keeps
  the user data with the machine, and every program on the machine can read it there, so it has only a hash of the
  password. The SSH key of the customer comes in the same way, and does not appear among the keys of the project.
- A new password of root is one that Hetzner chooses. It can set it only on a machine that runs, with the QEMU guest
  agent.
- To suspend means to turn the machine off, hard, and to reactivate to turn it on. Hetzner has nothing in between.
- To shut down asks the system of the machine to end, and so does a restart. To reinstall makes the machine anew from the
  image of the product; what was on its disk is lost.
- To change the server type, wsctl shuts the machine down, waits until it is off, and lets Hetzner copy it to the new
  type, which starts it again. The disk grows with the type, so a type with a smaller disk is refused later.

What a machine uses is its traffic in both directions in the current billing period of Hetzner. Hetzner does not tell how
full its disk is, and the traffic that it includes is not a limit of the service, so wsctl shows none.

### Pterodactyl

wsctl speaks to Pterodactyl 1.x and 2.0. On 2.0, enter the Client API key of a root administrator, which opens both the
Application API and the Client API. On 1.x, enter an Application API key: it makes, suspends, changes, reinstalls and
deletes servers and changes passwords, but Pterodactyl refuses it for starting, stopping and restarting a server and for
what a server uses, as those are in the Client API alone. The server needs no user name; its port is the one of the web
server of the panel.

A product names the **Egg ID**, the **Docker image** and the **Startup command** of the egg, its **Variables** as a JSON
object such as `{"SERVER_JARFILE": "server.jar"}`, the **Location ID** where Pterodactyl chooses a node and free ports,
and the limits: memory, swap, disk, processor, block I/O weight, databases, additional ports and backups.

- A server belongs to the user of Pterodactyl with the e-mail address of the customer. wsctl makes the user with the
  first server of a customer, with the password of that service, and all later servers of the customer belong to the
  [same user](#whose-user-it-is). Users stay when their servers are deleted. Pterodactyl 2.0 sends a new user a mail.
- Pterodactyl wants the name of a user in two parts. wsctl proposes them from the name of the customer, as for domains; a
  person with one name has it in both.
- Each server has the ID of its service as its external ID, which is how wsctl finds it, also when an earlier attempt
  made it. Leave the external ID as it is.
- To suspend and to reactivate are those of Pterodactyl. To shut down sends the signal that stops a server gracefully,
  and to restart one that stops it and starts it again.
- A new password is that of the user, so it is the same for all servers of the customer.
- What a server uses is its disk. Pterodactyl does not say for which time it counts traffic, so wsctl does not show it.

When the product or an option changes, the limits change with it; the egg, the image, the startup command and the
variables stay those that the server was made with.

### What services use

Once a day, wsctl asks each server what its running services use, and keeps the answer of each day. The page of a
service shows staff what it uses now and the most of the last 30 days, and its customer each of the last twelve months. The
report **Fullest accounts** in **Reports** has every service that
answered in the last week, those nearest to their limits first. Without **Check servers every minute** in
**Settings → Automation**, only what follows is asked for.

What is [paid for by its use](billing.md#paying-by-use) is asked for every four hours, whatever that setting says. One of these
times is in the hour before midnight, as most panels begin to count traffic anew with the month.

- **Traffic** is what a counter shows. What it shows more than the last time was used in between. If it shows less, it has
  begun anew, and all that it shows is new. What went through between the last answer and that moment cannot be known, and
  is not billed. What a counter shows the first time is not billed either, unless wsctl has just made the account.
- **Disk space** is that of the last answer of each day.
- A server that does not answer is asked again as [any other work](operating.md#work-in-the-background) is, and then with the
  next turn. No traffic is lost by that, as its counter goes on, and a day without an answer does not count for the average of
  the disk space. An account that its panel does not tell of does not stop the others.
- If two days pass in which nobody has told what a service uses that is paid for by its use, **Operations → Status → Health** says so.
  Until an answer comes, there is nothing to invoice.

What a panel tells is in the table above. Hetzner counts traffic by its own billing period, and a new one is noticed as any counter that begins anew. For what
no panel tells, a program of yours can report what it has measured, with `PUT` to `/api/staff/services/{id}/readings`. It is
kept in the same way, so report what a counter shows, and not what came since the last time.

### What a machine does

Proxmox VE and Hetzner Cloud tell at any time whether a machine is on, which addresses it has, and how much of its
processors is in use. Proxmox VE tells that of the memory too, and of the disk of containers. The customer sees it on the
page of the service, which asks once a minute while it is open. However many people look, wsctl asks for each machine once
a minute at most, and for each server a thousand times an hour. After that, and as long as the server does not
answer, the page shows what the machine has used last, without its state.

- The addresses of a virtual machine at Proxmox VE come from the QEMU guest agent in it. Without the agent, the page
  shows the address that staff have entered at the service. Of what the guest tells, only the network cards that Proxmox gave it count.
- An address in a network of your own, such as `10.0.0.5` or `fd00::5`, is left out: customers cannot reach it, and it says how
  your network is laid out. If you want them to know it, enter it at the service.
- Hetzner gives each machine a network of IPv6. The page names it, such as `2001:db8::/64`, as the machine chooses its
  addresses in it.
- The names to which the addresses lead back are those at Hetzner. Proxmox VE does not know them.

### A machine made anew

If **Machine actions for customers** in **Settings → Orders and services** has **Reinstall**, customers make their
machines anew themselves. They choose:

- the operating system, if the product has an [option](#options-that-change-a-setting) for it that is chosen from a
  list. They can have each value that costs the same as theirs. For any other, they change the plan first
- the SSH key that gets in from then on: one that they have at another machine, or another one, or none. Only machines
  that [can be made with a key](#panels) take one.

They say that they mean it by typing the host name of the machine. All that is on its disks is lost, and nothing of it is
kept. The service then has the new system and the new key, also if a change of its plan was ordered before that. If the
panel does not do it, the service stays what it was. Staff reinstall a machine with what it has.

Such an option sets the **Container template** or the **Virtual machine to clone** at Proxmox VE, the **Image** at
Hetzner Cloud, and the template or the operating system at Virtualizor and SolusVM.

### The names of addresses

Mail servers ask for the name to which an address leads back. At Hetzner Cloud, customers who may change the service enter
it on its page. Without a name, an address has that of Hetzner again. wsctl does not look whether the name leads to the
address, which mail servers want as well. At the other panels, customers ask you for that.

### Somebody else in the control panel

Whoever works on a website for a customer needs no password of theirs. On the page **Access** of a website at cPanel & WHM or
Virtualmin, the customer enters an address under **Temporary access** and says for how long, from one hour to seven days.
Whoever gets the mail signs in to the control panel with its link as often as they want until then, without an account.
The page lists who was let in, until when, and how often they have signed in. **End access** ends it at once.

- It is the whole control panel of that website, as no panel opens only a part of it. What somebody sets up there, such as
  an FTP user, an SSH key or an API token, stays when the time is over. Whoever is in the panel at that moment stays in until the
  panel signs them out.
- Where a customer is one user at the panel, as at Enhance, nobody else can be let in: the link would open all that the
  customer has there.
- The same is so while [links back to wsctl](#links-back-to-wsctl) sign customers in: by one of them, whoever is in the panel
  would come into the account of the customer. A link that is out already does not work as long as that is so.
- Contacts need the permission **Services: control panel, passwords, mailboxes, backups**, and what they gave ends with it. It also
  ends [with a new password](security.md#how-long-and-where), and once the service goes to another customer. Staff who are in the
  account for a customer let nobody in.
- A customer can let somebody in 20 times a day, and an address gets ten such mails a day at most. With one link, somebody signs in
  up to 30 times an hour.

The log of the account says who let whom in, and has every sign-in with a link. Entries of the list go 30 days after their end.

### The backups of a website

Customers go back to a backup themselves where a website runs on cPanel & WHM, Enhance or HestiaCP. The page **Backups**
of a service lists those that the panel has, each with its time, what it holds, and its size, if the panel tells it. Whoever
restores one ticks what comes back: the files, the databases or the mail. What has changed there since is lost, so a new
backup is made first, unless they switch that off.

wsctl keeps no backups. How often they are made and how long they are kept is set up in the panel.

| Panel        | Has one made on demand | Comes back in any case | Passwords of that day come back                                             | Restores                                                     |
| ------------ | ---------------------- | ---------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------ |
| cPanel & WHM | no                     | files and mail         | those of the account and the mailboxes always, those of databases with them | daily backups on the disk of the server, not those elsewhere |
| Enhance      | yes                    | databases              | not known: the panel does not say so                                        | every backup of the website that came to its end             |
| HestiaCP     | yes                    | –                      | those of the mailboxes, with the mail                                       | every backup of the user                                     |

If somebody else knew a password on the day of the backup, it lets them in again once that is restored. The page says which
passwords these are before anything is restored. After a break-in, customers have to choose new ones when it has ended: for
the control panel on the page **Access** of the service, and for each mailbox on the page **Mailboxes**.

- Only one thing goes on at a time for each service. The page says what, and the log of the account who ordered it and what
  came of it. If nothing has come of it after a day, wsctl gives it up and the log says so.
- If a panel keeps only so many backups and is about to drop the very one that somebody restores, no new one is made before.
- A customer can order ten backups and restorations a day for each service.
- Contacts need the permission **Services: control panel, passwords, mailboxes, backups**, as whoever restores the mail or the files of a
  website changes everything in it.
- cPanel restores an account as a whole. The token has to be that of `root`: WHM lets
  no reseller restore the backups of the server.
- HestiaCP leaves the DNS records and the cron jobs as they are. Its access key needs all permissions, or besides those that
  wsctl uses already `v-list-user-backups`, `v-schedule-user-backup`, `v-schedule-user-restore`, `v-list-user-log` and
  `v-get-sys-timezone`.

### Whose user it is

At Enhance, Pterodactyl and Virtualizor a customer is a user who gets into everything that is theirs. So wsctl makes sure
whose user it takes for a new service:

- If the customer has [shown that their address is theirs](security.md#whose-an-address-is), it is the user with this address,
  also one that wsctl did not make.
- Otherwise it is the user of another service that the customer has at this server, or a new one. If somebody has the
  address there already, the service waits in **Operations → Status → Health** and is tried again, until the
  customer has opened the link in the mail with which wsctl asked them to confirm the address.
- A service there cannot be [given to another customer](billing.md#another-customer-takes-over), who would get into
  everything that the old one has there. Sell the new customer a service of their own, and move the content at the panel.
- A service of an account whose address changes stays with the user that it has. Whoever shall not get in any more has to be
  removed there.

### Options that change a setting

A configurable option can change what the panel is told. Its **Name at the panel** is a setting of the product, a limit
or an add-on plan, and the form offers those that the modules of its products know. The **Value at the panel** of each
choice is the value. For a quantity, the panel is told the number, without the unit that customers see: the unit has to
be the one that the panel counts in.

- **cPanel & WHM**: the package, as limits disk space, traffic, domains, subdomains, parked domains, mailboxes, mailing
  lists, databases, FTP accounts, CGI and shell, and `feature.` with the name of a feature in WHM, such as
  `feature.backup`: `1` switches it on and `0` off.
- **DirectAdmin**: the package, and as limits disk space, traffic, domains, subdomains, parked domains, mailboxes,
  forwarders, mailing lists, autoresponders, databases, FTP accounts, anonymous FTP, CGI, PHP, shell, cron jobs, SSL,
  spam filter, DNS records and system information. Of a reseller, only the package, disk space and traffic.
- **Enhance**: the plan.
- **HestiaCP**: the package.
- **InterWorx**: the package, and as limits disk space, traffic, secondary domains, subdomains, pointer domains,
  mailboxes, aliases, autoresponders, databases, FTP accounts, CGI, cron jobs, SSL and DNS records.
- **Plesk**: the service plan and add-on plans. Of a reseller, only the reseller plan.
- **Virtualmin**: the plan, and as limits disk space, traffic, domains, parked domains, mailboxes, forwarders and
  databases.
- **Proxmox VE**: the cores, the memory, the disk, the template or the machine to clone, the kind of guest, the node, the
  storage, the bridge, cloud-init and whether it starts.
- **Virtualizor**: the plan, the operating system, the server, the number of IPv4 addresses, the cores and the memory, and
  as limits disk space and traffic, in whole gigabytes.
- **SolusVM 1**: the plan name and the operating system template. The plan alone can change later.
- **SolusVM 2**: the plan, the location and the operating system. The plan alone can change later.
- **Hetzner Cloud**: the server type, the image and the location. The server type alone can change later.
- **Pterodactyl**: all of its settings but the variables. Only the limits can change later.

Disk space and traffic are in gigabytes; a value of `unlimited` lifts the limit. Counts are whole numbers. What can be
switched on or off is `1` or `0`. A limit from an option counts instead of the one of the package, both when the account
is made and when it changes. DirectAdmin then calls the package `custom`. An **Add-on plan** is named by its value as in
Plesk; each option can give one, and Plesk takes away those that no option gives any more.

If the customer changes an option later, only the package or plan, the limits, the features of cPanel, the add-on plans,
the cores, the memory and, for containers, the disk can change with it. Proxmox refuses to make a disk smaller.

### Add-ons that change an account

An add-on with **Change to the account of the service** does what an option does, with the same names: a **Setting at
the panel**, and the **Value** that it has as long as the customer has the add-on. So what used to be in a plan can be
sold apart from it. Left empty, the panel is told the quantity, and the sum if the customer has several add-ons for one
name.

For backups at cPanel, for example, take them off the feature list of the package, and add an add-on with the
setting `feature.backup`, set to `1`.

### Quantities

Where a product has several in one service, Proxmox VE multiplies cores, memory and disk by their number. The other panels
have nothing to multiply. There the quantity is on the page of the service and on the invoice, or an add-on gives it to the
panel as above.

### Accounts that wsctl did not make

wsctl reads all accounts of a server whose panel lists them, as the table above says, compares them with its services,
and [takes them over](first-steps.md#customers-you-already-have). It finds the account of a service by what the panel told it when the
account was made or taken over, else by the user name, and then by the domain. A service entered by hand is found by its
user name at cPanel, DirectAdmin and HestiaCP, and by its domain at InterWorx, Plesk and Virtualmin, but by its user name
if it is a reseller at Plesk. An account found by its domain has to have the user name of the service too. If it has another one, it
is somebody else’s, and wsctl leaves it alone. At Enhance, wsctl acts only on a service that it made or took over, as it needs the IDs that
Enhance gave.

- Accounts that a reseller made are left out. At DirectAdmin and Plesk these are the accounts of the resellers' customers;
  at cPanel, those that a reseller owns; at InterWorx, those of every NodeWorx user but the one that wsctl signs in as; at
  Virtualmin, the servers of a reseller; at Enhance, the subscriptions of the customers of a reseller.
  With the token of a reseller, cPanel and DirectAdmin show only that reseller's accounts.
- HestiaCP has no resellers. Its administrators and the servers of a DNS cluster are users too, and are left out.
- DirectAdmin calls the package of an account whose limits were changed `custom`. wsctl takes that as no plan, so these
  accounts need a product that is there already.
- Resellers of DirectAdmin and Plesk are listed without their package or plan, as a new product made from it would make
  accounts of users. They need a product that is there already. Plesk lists its resellers if wsctl signs in as its
  administrator.
- InterWorx tells the package of an account only if NodeWorx lists that package.
- Plesk names the plan of a subscription only if it is one of the administrator's. The user name is the one of its files.
- Virtualmin lists its top-level servers; their sub-servers and aliases belong to them.
- Enhance lists each subscription of a customer, with the e-mail address of the owner of the organisation as its user
  name and its first website as its domain.
- Guests of Proxmox VE that wsctl did not make cannot be compared or taken over: wsctl would not touch them. Neither can
  machines of Virtualizor, which tells neither their plan nor whether they are suspended, nor those of SolusVM 2 and
  Hetzner Cloud, nor servers of Pterodactyl.

### Where domains lead

Once a day wsctl asks for the addresses and the name servers of the domain of every hosting service that runs, and of
every domain that is registered. It compares the addresses with the address of the service, of its server and of the host
name of its server. A domain that leads elsewhere or nowhere does not reach the account: its name servers or its records of
the kinds A and AAAA are wrong, or its websites are somewhere else on purpose. wsctl also reads the certificate that the
website shows at the first of the addresses, and tells whether browsers trust it and until when it is valid.

The page of a service and that of a domain show this to staff and to the customer. If the domain of a service leads
astray, its customer reads there what the domain should have and what was found, and has it looked at again with
**Check** after a change, without waiting for the next day. A domain whose website is not here only shows
what was seen, as nothing is wrong with that. **Sales → Domains → Hosted domains** has those of all services, or those
that lead astray or whose certificates need care, and **Check all again** has them looked at within minutes, at most
once an hour. The report **Hosted domains** in **Reports** has the same as a file. Only public addresses are asked, on
port 443, and nothing is changed anywhere: the certificates themselves come from the panels. **Check domains every day**
in **Settings → Automation** switches the daily looks off, and the pages of services and domains then say nothing of it.

## Registrars

A registrar is entered with **Settings → All connections → New connection**, and chosen for each extension in **Products →
Domain extensions**.

| What wsctl does there                                                          | Namecheap                                     | NameSilo                            | ResellerClub                                      |
| ------------------------------------------------------------------------------ | --------------------------------------------- | ----------------------------------- | ------------------------------------------------- |
| Look up, register, transfer, renew                                             | yes                                           | yes                                 | yes                                               |
| Name servers, transfer lock                                                    | yes                                           | yes                                 | yes                                               |
| Contacts                                                                       | yes                                           | yes                                 | yes                                               |
| Confirmation of the registrant’s address                                       | no                                            | yes                                 | yes                                               |
| Hiding the registrant ([an extra](billing.md#extras-of-domains))               | yes                                           | yes                                 | yes                                               |
| Getting a domain back from redemption                                          | yes                                           | yes, but not names that are premium | yes, but not names that are premium               |
| DNS records ([an extra](billing.md#extras-of-domains))                         | A, AAAA, CNAME, MX, TXT, redirects and frames | A, AAAA, CNAME, MX, TXT             | A, AAAA, CNAME, MX, TXT, SRV                      |
| E-mail forwarding ([an extra](billing.md#extras-of-domains))                   | yes                                           | up to 5 targets per address         | no                                                |
| Name servers of its own below a domain                                         | one IPv4 address each                         | yes                                 | yes                                               |
| [DNSSEC](#dnssec)                                                              | only on its own website                       | yes                                 | only on its own website                           |
| Handing over domains of the UK                                                 | no                                            | no                                  | yes                                               |
| Deleting a domain                                                              | no                                            | no                                  | yes                                               |
| Names that the registry wants more for                                         | yes, for US dollars                           | no                                  | yes                                               |
| [Names in other scripts](billing.md#names-in-other-scripts)                    | yes                                           | no                                  | yes                                               |
| [What registries ask](#what-registries-ask) beside the contacts                | `.us`, `.ca`, `.eu`, `.uk`, `.au` and others  | `.us`                               | `.us`, `.com.au` and `.net.au`                    |
| Proposing other names                                                          | no, wsctl has ideas of its own                | no, wsctl has ideas of its own      | yes                                               |
| What it charges you, to [make prices from](billing.md#prices-from-a-registrar) | yes                                           | yes, as US dollars                  | yes, for the extensions that its price list names |
| Transfer code                                                                  | only on its own website                       | mailed to the registrant            | shown in wsctl                                    |
| Test environment                                                               | an account of its own                         | a key of its own                    | a demo account                                    |

Pages and [the API](api.md) offer nothing at a domain that its registrar cannot do.

Customers tick several domains in their list to lock or unlock them, to switch their automatic renewal on or off, to give them
other name servers or another registrant, or to renew them together. Each is changed as if it were alone, one
registrar question after the other, and the page says which were not changed and why. Up to a hundred are ticked at once, and
staff do the same over the API.

**All three let in only addresses that they know.** Allow the public IPv4 address of your server there: in Namecheap's
whitelist under API Access, at the key in NameSilo's API Manager, and in ResellerClub's settings for the API. For Namecheap,
enter it in wsctl as well. At ResellerClub, all domains are registered under the customer that **Customer ID** names, and
the **Reseller ID** stands in your profile there.

- A domain that your account at the registrar has already is not ordered: it may be one of your own, or that of a
  customer who left. The order of it is in **Operations → Status → Health**. If the domain does belong to this
  customer, set its **Status** to **Active** on its page.
- You pay the registrar from your balance there. wsctl does not look at it. Switch off automatic renewal there for
  domains that wsctl renews, as wsctl orders each renewal itself when it is paid. At NameSilo, wsctl registers domains
  without it.
- Registrars ask for things that not everybody has. What is missing is filled with what comes nearest: `00000` for a missing
  postcode, the city for a missing province, the only name for a missing family name.
- Names that the registry wants more for are sold [if you want that](billing.md#names-that-cost-more), at Namecheap and
  ResellerClub. NameSilo has no way to order them.

### The pages of a domain

Customers find each domain under its name, such as `/domains/example.com`. The first page says until when it is
registered, what is due for it next, where it leads, and what it is set to. Once it has expired, the page says until
when it can still be renewed and what that costs in each stage. Further pages have its records and name servers, its
forwarding, its contacts, what protects it, and its transfer to another provider. Each is only there if the registrar can do
what it is for, and changes need the [permission](security.md#people-and-accounts) for that.

While a registration or a transfer is under way, there is one page, with what is done and what comes next. A [transfer code
that is missing](billing.md#domains-from-other-providers) is entered there.

### What registrars know

wsctl asks the registrar about each domain once in so many hours, as **Check domains every** says, and about those
that are on their way more often: **Check domains in progress every**. A transfer takes days, and some registries
take hours or days with a registration too; customers get their mail when the domain has come. A renewal that was paid
and did not happen is ordered again with each daily work.

The page of a domain says which name servers it has: those that the registrar tells, or else those that were entered in
wsctl, or else those that [the daily look](#where-domains-lead) found. **Edit name servers** opens the form with them,
and **Use the standard ones** fills in those of the server where the domain has its hosting, or else the **Default name
servers** of **Settings → Domains**.

If a registrar knows another expiry date, state or other name servers than wsctl, because somebody renewed the domain
elsewhere or moved it away, the record follows, with **Take over data from registrars**. Without it the differences wait
for staff in **Sales → Domains → Differences at registrars**, and **Take over** there brings the record in line. Either
way the list keeps what was found, and staff who want **Differences at registrars** in their profile get a summary once
a day. A year that was added elsewhere has not been paid for here: the domain is billed for it as usual.

If a registration or a transfer comes to nothing, **Operations → Status → Health** has an entry with the reason
that the registrar gives, and the customer of a transfer gets a mail with it. Remove the cause, such as a lock at the
previous registrar, and choose **Try again** there.

### DNSSEC

Name servers can sign what they answer, so that nobody on the way can send visitors of a domain elsewhere. That is
checked only if the registry of the domain knows the keys, and then a wrong key makes the domain unreachable. So wsctl
asks the name servers of the domain for their keys, and has the registry know just those with which they sign at that
moment. Customers switch it on under **Security** of the domain, and staff on its page. The page shows the number and
the digest of each key, which the provider of the name servers shows as well: whoever compares them knows that
nobody has come between.

- If the name servers do not sign, there is nothing to switch on. Switch signing on there first, such as in the settings
  of the DNS provider, and look at the page again.
- If the name servers change their keys, the page has both and offers **Use keys of the name servers**. Do that while they
  still sign with the old one as well, which they do for some days.
- As long as it is on, a domain is only led to name servers that sign with the same key. Otherwise switch it off first,
  and change the name servers a day later: others remember the key for that long.

### Contacts

A registry keeps four contacts of a domain: the registrant, and those who look after its administration, its technology and its
bills. The registrant is whoever has the account, unless somebody else is entered at the checkout. Customers change all
four at the domain later. What they see there is what the registry has at that moment. Under **Also for** they tick other
domains of theirs that get the same contacts. The page then says for each whether it was changed.

If you would rather look after the domains yourself, enter **Settings → Domains → Contact for all domains**. Then you
are the other three contacts of every domain that is registered or transferred from then on, and customers only see and
change the registrant. Staff can still enter someone else for a single domain.

Registries of generic domains want registrants to confirm their e-mail address, and take a domain out of service if they do
not within 15 days. The page of a domain says so as long as it is open, and can have the mail sent once more.

### What registries ask

Some registries want to know more than the contacts, such as the legal form of whoever has a name of `.ca` or `.uk`. wsctl [asks it
like your own fields](fields.md#what-registries-ask), as far as the registrar of the extension describes it:

| Registrar    | Extensions                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Namecheap    | `.us`, `.eu`, `.ca`, `.co.uk`, `.me.uk`, `.org.uk`, `.com.au`, `.net.au`, `.org.au`, `.es`, `.com.es`, `.nom.es`, `.org.es`, `.de`, `.fr`, `.nu` |
| NameSilo     | `.us`                                                                                                                                            |
| ResellerClub | `.us`, `.com.au`, `.net.au`                                                                                                                      |

- **Namecheap** takes no answers with a transfer. wsctl asks for them all the same, and tells them with the next change of the
  contacts or of the answers.
- **NameSilo** also asks for more with `.ca` and `.eu`, and **ResellerClub** with `.ca`, `.es`, `.fr`, `.asia`, `.br`, `.cn`,
  `.jobs`, `.nl`, `.ru`, `.tel` and others. wsctl does not know these questions: register such domains by hand, or at a
  registrar for which they are in the table.
- The language of [a name in another script](billing.md#names-in-other-scripts) is asked for every extension, not only for these.

### Leaving

A domain of the United Kingdom goes to another provider without a transfer code: whoever has it hands it over to the tag of
the new one. Customers can do that by themselves, unless you switch off **Handover of domains by customers**.

Some registrars delete a domain before it expires. At first only staff can do that, as nobody gets it back for sure. **Deletion of
domains by customers** allows it to customers as well.

### Notices of expiry

Registrars, and whoever sells for them, have to tell people before a domain of theirs expires and after it has. For
generic domains ICANN demands a notice about a month before, one about a week before, and one within 5 days after the
expiry, also if the domain is renewed automatically. So wsctl sends one 30 and one 7 days before and one 3 days after.
**Settings → Domains** has other days. It draws them along the days around the expiry, with the invoice for the renewal,
and says whether they are what ICANN demands. When nobody can renew a domain any more, wsctl says that as well.

The notices go to the customer, to the contacts who get copies about domains, and to the registrant, if that is somebody
else. Each is written down with who got it and when: at the domain, and for all domains in the report **Notices of
expiry** in **Reports**, which you can download as a file if a registry asks for proof. There is no exception for
domains that cost nothing, as the duty has none. If you switch off one of the messages in **Settings → Mail templates**,
it is not sent and not written down.

### DNS records and e-mail forwarding

A domain that is not hosted with you needs somewhere that says where it leads. With the extra **DNS records**, customers keep
the records of their domain at your registrar, and with **E-mail forwarding** they have the mail for `info@` and other names
sent on. Both are on pages of their own at the domain, for staff as well.

They only have an effect while the domain uses the name servers of the registrar. If it uses others, the pages say so and
offer to switch. At Namecheap nothing can be prepared before that.

wsctl shows every record that the registrar has, and changes those of the kinds in the table. Others stay as they are.
It keeps no copy: what somebody changes at the registrar itself is on the page the next time.

For customers, the page of the records has more:

- **New** and **Edit** warn at once if a record cannot stand beside another: each is there once, and an alias (CNAME) alone at
  its name. A record that the website or the mail needs is changed or deleted only after a tick or a question that says what may stop.
- **Versions** has every change. **Restore** brings back the records of that time.
- **Export** writes a zone file, as most providers read it. Redirects and frames are only noted in it, as no other name server
  knows them. **Import** reads such a file, shows what it would add, and lists what it skips: records that cannot stand beside
  those that are there, and kinds that wsctl does not know. It deletes nothing.
- Before a domain gets other name servers, **Check** asks these for each of its records and says which are missing there or
  different. Only name servers on the internet are asked, and up to 20 times an hour for one domain.

**Forwarding** has the redirects and the mail forwards together, and says of any address where it goes.

#### Mail to somebody else

What a customer forwards to somebody outside the account, at a domain or at a website, waits until whoever reads there has
agreed. They get a mail with a link, on whose page they see who wants it and the mail of which addresses would come, and agree or
decline. Until then nothing goes to them. Without an answer, it is over after seven days. The lists show what waits, and it can be
taken back there like any other forward.

- Nobody is asked for targets at a domain of the account, at a website of the account whose name leads to its server, or for
  the confirmed address of whoever enters it. The name of a website alone proves nothing: anybody can order one under a domain
  that is not theirs. So with **Check domains every day** switched off, targets at domains registered elsewhere are asked.
- Whoever has agreed is not asked again for the same account, and neither is whoever gets mail from the same domain or
  website already.
- One account writes to an address once a day at most, however many forwards lead to it. Whoever has declined is left alone for
  as long. All accounts together write to it up to ten times a day, and one account has up to 20 questions open. Customers
  have to have [confirmed their own address](security.md#whose-an-address-is). A change that goes beyond any of this is refused
  before the registrar or the panel is told of it.
- What staff enter goes on at once.
- The log of the account says who was asked, and what they said.

#### Another domain for a website

**New domain** in the menu of a website looks for a name and orders it there, without the cart. The domain is registered,
comes from another registrar, or is one of the account. Whoever visits it, or `www` below it, is sent on to the website, and
mail goes on to the same names there: to each mailbox and each forward that the website has on that day. Names that it gets
later are not among them.

- Both need their extra, which the order then has with its price. Visitors are only sent on at Namecheap, as wsctl
  knows no redirects of the others.
- wsctl sets it up once the domain is there. A domain that comes from elsewhere then uses the name servers of the registrar, so
  what the old ones said of it has no effect any more. The page says so, and proposes neither for such a domain.
- Of a domain of the account, the page first says which records and forwards go for that.
- If the website has ended by the day on which the domain is there, the domain stays as its registrar made it.

The activity log has every change of records with what they were before and after. Through [the API](api.md), a call can put
single records or forwards in the place of others and leaves the rest alone. If one of those that shall go is not there any
more as it was, wsctl refuses the call and changes nothing.

- **Namecheap** forwards mail only for domains that have no MX records.
- **ResellerClub** makes every record valid for at least two hours, and Namecheap for less than 17.

### Domains without a registrar

If an extension has no registrar, or wsctl cannot do what it takes, staff do it. Whether a name is free is then asked of
the registry itself: at the RDAP server that IANA lists for the extension, or at the server that you enter for it as
**Lookup server**. That is an RDAP server, or a WHOIS server together with what its answers say about a free name, such
as `No match for`. If the registry does not answer, or answers neither that the name is free nor with a record of it,
the name is shown as one that staff check, and the order is taken all the same.

Other names are proposed for such an extension too, as long as its registry tells which ones are free.

wsctl reaches these servers only at addresses on the internet. A name that leads into your own network is not asked, nor
an address that a server redirects to there.

When such a domain is paid, wsctl writes what is to be done into the **To-do list** of **Workbench → To do**, and who chooses **Domain work to do by hand** in their profile gets a mail. Register the domain, then choose **Edit domain** and
enter the status and the day when it expires. The to-do is done then. For a renewal that was paid, it comes back every
day until the new day is entered.

What a registrar has refused is in the same list, as somebody has to look after it in any case.

Customers can change the registrant and the name servers of such a domain as well. wsctl notes what they want, and the
entry that staff get is for them to have it done.

## Payment providers

They are in **Settings → Payments**, and how customers see them is in [Payment
methods](billing.md#how-customers-see-the-ways-to-pay). Switching one off ends new payments only. What was paid before
still arrives, and can be paid back.

| What it can do        | Stripe                                       | PayPal               | Mollie                                              | Authorize.net                                | GoCardless                                | Bank transfer    |
| --------------------- | -------------------------------------------- | -------------------- | --------------------------------------------------- | -------------------------------------------- | ----------------------------------------- | ---------------- |
| Pay an invoice        | in a form of Stripe, or on a page of it      | on a page of PayPal  | on a page of Mollie                                 | on a page of Authorize.net                   | by debit, after a mandate on a page of it | to your account  |
| Keep a payment method | cards and bank accounts, also without paying | the PayPal account   | what the first payment leaves, cards without paying | cards and bank accounts, also without paying | the mandate, also without paying          | no               |
| Pay back from wsctl   | yes                                          | yes                  | yes                                                 | cards                                        | yes, once you allow refunds there         | no, only note it |
| Tell its balance      | yes                                          | if the app may       | no                                                  | no                                           | no                                        | no               |
| Test environment      | keys of the test mode                        | **Test environment** | an API key of the test mode                         | **Test environment**                         | **Test environment**                      |                  |

wsctl never sees the number of a card. It books a payment only when the provider has confirmed it: by a signed
notification, or because wsctl asked. What cannot be booked although the money has moved, for example because it is in
another currency, is in **Operations → Status → Health**, and the staff get a mail. It stays there until somebody
has decided: **Try again** books it once the cause is gone, and **Dismiss** leaves it out of the books. The invoice that
was paid waits meanwhile. Nobody is reminded of it, or charged for it again.

A provider that takes only some currencies says which in its form once it is set up, and can be switched on only once one
of them is among yours. Customers see it for an invoice in another currency only if its way of payment converts to one that it takes.
When a provider tells later that a refund failed, the history of the account says so once, with the provider's reason, and
the staff get a mail. What was booked for the refund stays, and staff settle it.

### Stripe

1. Enter the **Secret key** of the test mode, which begins with `sk_` or `rk_`, and its **Publishable key**, which begins
   with `pk_`.
2. In Stripe, create a webhook endpoint with the address `https://my.example.com/api/gateways/stripe/notifications`, with
   your own `WSCTL_URL` in front. The form shows the address and these events:

   ```text
   checkout.session.completed
   checkout.session.async_payment_succeeded
   checkout.session.async_payment_failed
   payment_intent.processing
   payment_intent.succeeded
   payment_intent.payment_failed
   charge.refunded
   refund.created
   refund.updated
   refund.failed
   setup_intent.succeeded
   payment_method.automatically_updated
   mandate.updated
   charge.dispute.created
   charge.dispute.updated
   charge.dispute.closed
   charge.dispute.funds_withdrawn
   charge.dispute.funds_reinstated
   ```

3. Enter its **Webhook signing secret**, which begins with `whsec_`.
4. Decide whether to **Keep payment methods for renewals**, and switch on **Offer to customers**.

Customers can pay by whatever you have switched on in Stripe and Stripe offers for the amount and their country, not only by
card. With a publishable key, they pay in a form of Stripe on the page of the invoice, and keep a card or bank account there
as well. Without one, they go to a page of Stripe. Staff who add a payment method for a customer always go to a page of
Stripe, since the pages for staff load nothing from other makers.

A kept payment method that wsctl or staff charge is charged as one whose holder is not there to confirm it (`off_session`).
One that the customer pays an invoice with on its page is charged as theirs. If their bank wants them to confirm it, the
payment is declined, as the pages of wsctl cannot ask them to, and they pay in the form or on the page of Stripe instead.

The form is Stripe's own: its fields are frames of Stripe, and what is typed in them goes to Stripe alone. The pages for
customers let in the addresses of Stripe for it only while a publishable key is entered. Stripe documents that its page
(Checkout) as well as its form (Elements) qualify for the shortest self-assessment of the card industry, SAQ A, in
its [guide to PCI compliance](https://stripe.com/guides/pci-compliance). Which questionnaire you fill in is still yours
and your bank's to decide.

The clock of your server has to be right: a notification that is more than five minutes old is turned away.

#### Bank debits

SEPA Direct Debit and ACH Direct Debit come with Stripe once you switch them on there; the form of Stripe shows the mandate
and keeps the consent. Such a payment takes some days, during which the invoice shows **Payment under way**. If the bank
refuses it, the invoice is unpaid again and the customer gets a mail. Stripe tells of a debit that fails after it was paid,
and of one that the customer takes back at their bank, as a dispute that is lost at once, which [takes the payment
back](billing.md#disputes-and-payments-taken-back). When a mandate ends, the bank account is removed from the kept
payment methods, here and at Stripe.

### PayPal

1. In PayPal's developer dashboard, create an app and enter its **Client ID** and **Secret**.
2. In the same app, create a webhook with the address `https://my.example.com/api/gateways/paypal/notifications` and the
   events `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED`,
   `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.REFUND.FAILED`, `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED` and
   `CUSTOMER.DISPUTE.RESOLVED`.
   Enter its **Webhook ID**.
3. Decide whether to **Keep payment methods for renewals**, and switch on **Offer to customers**.

PayPal takes the money only when the customer comes back to wsctl. Who closes the window before that has not paid.

To keep PayPal accounts, PayPal has to let you first. In your business account, under Account Settings and Payment
Preferences, apply to save PayPal and Venmo payment methods. In the developer dashboard, Vault has to be among the
options of the app, and for live payments PayPal has to set up your account for billing agreements. wsctl tries it when you
save, and says so if PayPal does not let the app keep payment methods yet.

A customer then approves their account on a page of PayPal, from their page of payment methods, and PayPal keeps it for
you. wsctl charges it as you, the operator, for renewals and when staff charge it. When the customer pays an invoice
with it on its page, PayPal is told that the customer started the payment. PayPal wants data about the device of a
customer who is there, which its scripts collect in the page; the pages of wsctl do not let them in, so PayPal may
decline such a payment, and the customer then pays on a page of PayPal. wsctl does not keep cards at PayPal: its form
for cards needs scripts in the page as well.

PayPal refuses an invoice number that it has seen before. Two installations on one account, or an installation that was set
up anew, need different formats for their invoice numbers. It takes Hungarian forints, Japanese yen and Taiwan dollars in whole
units only.

### Mollie

1. In the Mollie Dashboard under Developers › API keys, copy the key and enter it as **API key**. One of the test mode,
   which begins with `test_`, makes payments that are only tried. Mollie tests in euros only.
2. Decide whether to **Keep payment methods for renewals**, and switch on **Offer to customers**.

There is no webhook to create: with each payment, wsctl tells Mollie to report to
`https://my.example.com/api/gateways/mollie/notifications`, with your own `WSCTL_URL` in front. Mollie has to reach that
address from outside, so it cannot be `localhost`. Mollie signs nothing that it sends: a notification only names a payment,
and wsctl asks Mollie how it stands.

Customers pay on a page of Mollie, in any way that you have switched on there for the currency and the amount. They mostly
come back before Mollie has told wsctl, so the invoice says that the payment is on its way until it arrives, which takes
seconds. A bank transfer at Mollie takes days, in which the invoice shows **Payment under way**. Mollie tells an API key no
fee for each payment, so payments are booked without one. wsctl does not capture what Mollie only authorizes, as for ways to
pay later: switch those off at Mollie, or their payments stay under way.

With **Keep payment methods for renewals**, every payment is the first of a series. Mollie then offers only the ways to
pay that it can charge again: cards, PayPal, and bank payments such as iDEAL that leave a mandate for SEPA Direct Debit,
if that is switched on at Mollie as well. Renewals and invoices that staff wrote are charged from the mandate as
recurring payments, and staff can charge it as well. Mollie charges a mandate only without the customer, so a customer
who pays an invoice by hand does so on a page of Mollie. A card can also be added without paying: Mollie checks it with
a payment of nothing. Each kept payment method has a customer of its own at Mollie, and its mandate is revoked when it
is removed.

A refund is booked when Mollie has paid it, some hours after it was asked for. A chargeback cannot be answered through
Mollie: it takes the payment back as a lost [dispute](billing.md#disputes-and-payments-taken-back), which is **Won** if
Mollie reverses it, and then the payment is back. Mollie tells balances only to an access token of an organization, not
to an API key, so **Billing → Credit and corrections → Payment providers** does not show them.

The card numbers are typed into the page of Mollie alone. Mollie does not name a self-assessment of the card industry for its
page. One to which customers are sent, as here, is what the shortest one, SAQ A, is made for; which one you fill in is still
yours and your bank's to decide.

### Authorize.net

1. In the Merchant Interface under Account › Settings › API Credentials and Keys, copy the **API login ID**, create a new
   **Transaction key**, and enter both. A sandbox account has credentials of its own, and works with **Test environment**
   switched on.
2. Choose the **Currency** of the account. Authorize.net takes one currency for each account, so invoices in another one
   are paid this way only if it [converts them](billing.md#payments-in-another-currency).
3. On the same page, create a **Signature Key**: Authorize.net sends no notifications without one, though wsctl does not
   use it. Then, in the Webhooks section of the Merchant Interface, add a webhook with the address
   `https://my.example.com/api/gateways/authorizenet/notifications`, with your own `WSCTL_URL` in front, and these events,
   which the form shows as well:

   ```text
   net.authorize.payment.authcapture.created
   net.authorize.payment.refund.created
   net.authorize.payment.void.created
   net.authorize.payment.fraud.held
   net.authorize.payment.fraud.approved
   net.authorize.payment.fraud.declined
   net.authorize.customer.deleted
   net.authorize.customer.paymentProfile.created
   net.authorize.customer.paymentProfile.updated
   net.authorize.customer.paymentProfile.deleted
   ```

A notification only names what has changed, and wsctl asks Authorize.net how it stands, so one that somebody else sends
tells nothing.

Customers pay by card, or from a bank account if eCheck is on for your account, on a page of Authorize.net. A short page
of wsctl hands them on, as Authorize.net wants its page asked for with a form; it holds for a quarter of an hour, as long
as the form does. After paying they see a receipt there, and **Continue** brings them back. The payment arrives with its
notification, mostly within seconds. One that your fraud filters hold is under way until you approve or decline it in the
Merchant Interface. Authorize.net tells no fee for each payment, so payments are booked without one.

With **Keep payment methods for renewals**, each customer has a profile at Authorize.net, its page offers to save what
they pay with, and renewals are charged from it as recurring payments. Each charge says who started it, as its guide to
stored payment methods asks: a renewal is recurring, an invoice that staff wrote and a charge by staff are started by
you without a schedule, and an invoice that the customer pays with it on its page is started by the customer. Customers
can also add a card or a bank account on a page of their profile without paying. A kept payment method is deleted from
the profile when it is removed in wsctl, and removed from wsctl when it is deleted at Authorize.net.

A card payment is paid back from wsctl once Authorize.net has settled it, which it does once a day. Until then it can
only be paid back as a whole, which voids it. A payment from a bank account is paid back in the Merchant Interface, and
booked when Authorize.net tells. Its API tells nothing of chargebacks, nor of bank payments that come back: book those
out with **Take out of the books** on the page of the payment, as described under [refunds](billing.md#refunds). It
tells no balances either, so **Billing → Credit and corrections → Payment providers** does not show them.

The numbers of cards and bank accounts are typed into the pages of Authorize.net alone. Authorize.net documents both, the
one for paying (Accept Hosted) and the one for saving payment methods (Accept Customer), as keeping you at the shortest
self-assessment of the card industry, SAQ A.

### GoCardless

1. In GoCardless, create an access token with read and write access, and enter it as **Access token**. One of the sandbox
   works with **Test environment** switched on.
2. Create a webhook endpoint there with the address `https://my.example.com/api/gateways/gocardless/notifications`, with
   your own `WSCTL_URL` in front, and enter its secret as **Webhook signing secret**. GoCardless sends all of its events
   there, so there are none to choose.
3. To pay back from wsctl, allow refunds in the dashboard of GoCardless, where they are off until you do.

Customers give a mandate for direct debits on a page of GoCardless, where they also enter their bank details, and come
back. wsctl then collects the invoice from it, which takes some days, in which the invoice shows **Payment under way**.
The mandate is kept as a payment method, and renewals are collected from it as from a kept card. GoCardless does not ask
who started a debit. GoCardless collects Australian, Canadian and US dollars, Danish and Swedish kronor, euros, pounds
and New Zealand dollars; customers choose the way of debit where their bank and the currency allow more than one.

A debit that the bank refuses is unpaid again, and the customer gets a mail. One that fails after GoCardless said it had
arrived, and one that the customer takes back at their bank, take the payment back as a lost
[dispute](billing.md#disputes-and-payments-taken-back), which nobody can answer. If the bank cancels such a chargeback
later, the dispute is **Won**, and the payment is back. A mandate that the customer cancels at their bank is
removed from the kept payment methods. A refund is booked when GoCardless has paid it.

### Providers in China

The plugins for China take payments where customers pay by scanning a code with their telephone, or in the app of their
bank or wallet. While a code is shown, the page of the invoice asks every few seconds whether it was paid, and shows the
invoice as paid once it is.

| What it can do        | Alipay               | Alipay through Antom                            | WeChat Pay                                            | UnionPay                                   |
| --------------------- | -------------------- | ----------------------------------------------- | ----------------------------------------------------- | ------------------------------------------ |
| For merchants         | in mainland China    | outside mainland China                          | in mainland China, and outside it                     | in mainland China                          |
| Pay an invoice        | on Alipay's page     | a code on computers, Antom's page on telephones | a code on computers, WeChat on telephones if allowed  | on UnionPay's page, or a code on computers |
| Currencies            | yuan                 | the settlement currency                         | yuan, and outside mainland China the pricing currency | yuan                                       |
| Keep a payment method | no                   | the Alipay account                              | no                                                    | no                                         |
| Pay back from wsctl   | yes                  | yes                                             | yes                                                   | yes                                        |
| Test environment      | **Test environment** | a client ID that begins with `SANDBOX_`         | none                                                  | **Test environment**                       |

Each checkout is a trade of its own. A new one for the same invoice closes the trades before it where the provider
allows, and a payment of any of them is still booked, once. None of them tells fees with a payment.

#### Alipay

For merchants in mainland China, with version 2 of the API of the Alipay Open Platform (支付宝开放平台).

1. Sign the products 电脑网站支付 and 手机网站支付, create a web app with both, and choose keys (密钥), not certificates,
   under 开发设置 › 接口加签方式.
2. Enter the **App ID**, the **App private key** that Alipay's key tool made, the **Alipay public key** that Alipay shows
   once the app public key is uploaded, and the **Partner ID**, which begins with 2088.

Each payment names its address for notifications, `https://my.example.com/api/gateways/alipay/notifications`, so there is
nothing to set up for them. Notifications for another account are refused.

#### Alipay through Antom

For merchants outside mainland China, through Antom of Ant Group. Customers in Hong Kong pay with AlipayHK.

1. In Antom Dashboard, generate the keys under Developer › Key configuration, and enter the **Client ID**, your **Private
   key** and the **Antom public key**, and the **Region** of the domain of the API that Antom gave you.
2. Choose the **Settlement currency** of your contract. It is the only one that the provider takes.
3. Under Developer › Notification URL, set `https://my.example.com/api/gateways/alipay-global/notifications` for
   **notifyRefund**, and for **notifyAuthorization** if you keep accounts.

With **Keep Alipay accounts**, which Antom must have activated, a customer authorises auto debit once in Alipay, and
renewals are charged to it. A code that is not paid ends after about 14 minutes, and the invoice offers a new one.

#### WeChat Pay

The plugin brings two providers: **WeChat Pay** for merchants in mainland China, and **WeChat Pay outside mainland China**
for merchants elsewhere, directly or as sub-merchants of an institution.

1. On the merchant platform at pay.weixin.qq.com, bind the AppID to the merchant ID, apply for the API certificate, and
   set the APIv3 key.
2. Enter the **AppID**, the **Merchant ID**, the serial number and the private key (`apiclient_key.pem`) of the API
   certificate, and the **APIv3 key**. In mainland China, also the WeChat Pay public key and its ID; outside it, the
   pricing currency of the merchant ID, which is the only one that the provider takes, and the merchant category code.
3. For telephones, apply for H5 payment and add the domain of your site there, and switch on **H5 payment approved**.
   Without it, a customer at a telephone sees the code, to be scanned with another device.

Each order names its address for notifications, so there is nothing to set up for them, but your site has to be reached
over HTTPS. Outside mainland China, a refund is booked when WeChat Pay tells how it ended.

#### UnionPay

For merchants in mainland China, with UnionPay's online payment (全渠道).

1. Take the key and the certificate out of the signing certificate (签名证书) that UnionPay's mail tells you to download,
   and paste each into **Signing key** and **Signing certificate**:

   ```sh
   openssl pkcs12 -in sign.pfx -nocerts -nodes | openssl pkey
   openssl pkcs12 -in sign.pfx -clcerts -nokeys | openssl x509
   ```

2. Enter the **Merchant number**, and switch on **Codes on computers** once UnionPay has opened 二维码支付 for you.

Every message of UnionPay is believed only if its certificate is UnionPay's, issued for the environment, and valid. The
certificates of UnionPay's authority come with the plugin and end in May 2031. A refund is booked when UnionPay tells
that the money went back.

### Bank transfer

Enter the account holder and the account number, which is an IBAN or whatever banks in your country ask for. The bank, the BIC
and **Further instructions**, in every language that your customers read, are for whoever needs them. An IBAN with a mistake
in it is not saved. The customer sees each of them with the amount and the number of the invoice as reference, and can copy each by
itself. For an amount in euros to an IBAN there is a QR code as well, which banking apps in Europe read.

With **Announce the transfer** the customer says that the money is on its way, and the invoice [waits for
it](billing.md#payments-that-take-some-days). When it is there, staff open the invoice and choose **Record payment**, or
upload what the bank tells and [match it with the invoices](billing.md#transfers-that-your-bank-tells-of). If one transfer
is for several invoices, record it in **Billing → Payments**.

### What the providers hold

**Billing → Credit and corrections → Payment providers** shows what Stripe and PayPal hold for you in each currency, and when it
goes to your bank account. It needs the permission **See the balances at payment providers**. Each provider is asked at
most once a quarter of an hour, and the time beside its name says when it last answered; **Refresh** asks at once. If a
provider does not answer, what it told the last time stays, and what it says instead is shown above it in its words.

| Column          | What it is                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| **Available**   | What can be paid out now                                                                                |
| **In transit**  | What customers have paid and what can be paid out only later                                            |
| **Held**        | At Stripe what open disputes have taken out of the balance, below zero. At PayPal what it withholds     |
| **Total**       | All of it                                                                                               |
| **Next payout** | The day on which Stripe next pays out by its schedule, or **Manual** if you take the money out yourself |

A dash stands where the provider does not tell. Under **In transit and held** is each payment at Stripe that cannot be paid
out yet and each dispute that holds money, with the fee and a link to it in wsctl. Whoever may not see disputes sees
of those only the reference.

A restricted key of Stripe has to be able to read the balance, its transactions, its settings and disputes. Without the
first there is no balance at all, and without one of the others only what comes from it is missing. To know what Stripe
[sends to your bank](billing.md#transfers-that-your-bank-tells-of), wsctl has to be able to read the payouts as well.
PayPal says that a balance can take up to three hours to appear, and tells it only to an app that may use its Transaction
Search API.

### If notifications do not arrive

Each notification that arrives is written into **Operations → Records → Module calls** with the payment and what wsctl has done: `Booked.`,
`Known already.` for one that the provider repeats, `Noted.` for what moves no money, and `Not booked.`, which has an entry of
its own with the reason. One that is about nothing in wsctl is written at most once an hour.

A notification that wsctl turns away, mostly because a secret is wrong, is written into **Operations → Records → Module calls** as
`notification`, at most once an hour. If nothing is there either, the provider does not reach you: look at its own list of
deliveries, and whether your web server lets the address through without a sign-in of its own.

## Tax authorities

They say whether the VAT number of a customer is valid. [Billing](billing.md#reverse-charge) says what wsctl makes of
the answer. Switch them on with **New connection** in **Settings → Tax**.

|                      | VIES                                                               | HMRC                                  |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------- |
| Knows the numbers of | the member states of the European Union, and Northern Ireland (XI) | the United Kingdom (GB)               |
| Needs                | nothing                                                            | an application, which is free         |
| Proves a question to | operators with a VAT number of the European Union or with XI       | operators with a VAT number of the UK |

VIES passes each question on to the member state. Some of them are away for hours now and then, and some do not tell the
name and the address that belong to a number.

The rates of the member states come from a third place, TEDB of the European Commission, which needs no account. wsctl
asks it only if a [tax rule follows them](billing.md#rates-of-the-european-union). Exchange rates come from the European
Central Bank, which needs none either, and only when you [take them](billing.md#several-currencies).

For HMRC, register at the [Developer Hub](https://developer.service.hmrc.gov.uk), add an application for production,
subscribe it to the API **Check a UK VAT number**, version 2, and enter its **Client ID** and **Client secret**. HMRC looks at
each application before it opens production to it. The **Test environment** only knows
invented numbers.

## Peppol access points

They deliver the [e-invoices](billing.md#delivery-through-peppol) of the accounts that receive through Peppol. Set one
up with **Settings → All connections → New connection**. There is one so far: [e-invoice.be](https://e-invoice.be), in Belgium, whose
API is documented in public.

At e-invoice.be, sign in to its app, open the company, and copy the key from **API settings**. Its Peppol IDs have to
include the **Peppol ID** in **Settings → E-invoices**, or it refuses each document. A sandbox company there has a key
of its own and sends each document by mail to its own address instead of through Peppol: try that first.

wsctl keeps the name that e-invoice.be gives a document before it sends it, so that it is never sent twice. If the
answer to handing it over gets lost, wsctl hands it over again, and an unsent copy stays at e-invoice.be. e-invoice.be
tells no reason when a delivery fails, so **Failed** says only that it did. Its app may know more.
