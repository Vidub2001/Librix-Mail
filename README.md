<div align="center">

<img src="docs/img/icon.png" width="104" height="104" alt="">

# Librix Mail

**All your mail accounts in one inbox, with calendar and contacts.**<br>
Free desktop email client for Linux and Windows, built with Rust and Tauri.

*Vortex Mail is now called Librix Mail.*

[![Release](https://img.shields.io/github/v/release/Vidub2001/Librix-Mail?color=1976d2)](https://github.com/Vidub2001/Librix-Mail/releases/latest)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-3cc48a)](LICENSE)
![Linux | Windows](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-0b2545)
![Rust | Tauri 2](https://img.shields.io/badge/Rust-Tauri%202-ef5a5f)

[**Download**](https://github.com/Vidub2001/Librix-Mail/releases/latest) · [Website](https://librixmail.fr) · [FAQ](https://librixmail.fr/faq.html) · [Guides](https://librixmail.fr/guides/) · [Build guide](docs/COMPILATION.en.md) · [Threat model](docs/MODELE-MENACE.en.md)

[Français](README.fr.md) · **English** · [Español](README.es.md)

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp"><img src="docs/img/hero-light.webp" alt="Librix Mail: unified inbox with an open message" width="100%"></picture>

</div>

## Why Librix Mail

- **One inbox for every account.** Gmail, Outlook.com, personal O365 accounts and any IMAP server, unified or side by side.
- **File across accounts.** Drag a message from one account to a folder of another, or let rules do it. Moves are journaled: nothing is lost or duplicated if the network drops.
- **Calendar and contacts.** Google, Outlook.com, CalDAV and CardDAV, plus local calendars and address books. Answer invitations straight from the message.
- **Private by design.** No Librix Mail server, no ads, no telemetry. Messages are shown without scripts, remote images wait for your approval, the local cache is encrypted.
- **S/MIME.** Sign and encrypt your messages, check the signatures you receive.
- **Works the way you do.** Offline mode, rules, reminders, powerful search, a portable Windows version and an interface in French, English and Spanish.

<table>
<tr>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/agenda-dark.webp"><img src="docs/img/agenda-light.webp" alt="Week calendar with events from several accounts"></picture><br><sub>Calendar</sub></td>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/fiche-dark.webp"><img src="docs/img/fiche-light.webp" alt="Event details in the calendar"></picture><br><sub>Invitations</sub></td>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/redaction-dark.webp"><img src="docs/img/redaction-light.webp" alt="Compose window"></picture><br><sub>Writing</sub></td>
</tr>
</table>

## Download

Releases are built from this repository by GitHub Actions. Each one comes with `SHA256SUMS` to check the files.

| System | File |
|---|---|
| Ubuntu, Debian | `.deb` package |
| Any Linux distribution | `AppImage` |
| Any Linux distribution, sandboxed | `.flatpak` (on Flathub soon) |
| Ubuntu and distributions with snapd | Snap Store: `sudo snap install librixmail` |
| Windows 10 and 11 | `.exe` installer |
| Windows, no installation | portable `.zip` |

Windows files are not signed yet, so Windows may show a warning on first install.

Flatpak: `flatpak install --user ./Librix.Mail_x86_64.flatpak`. Snap: then connect the keyring,
`sudo snap connect librixmail:password-manager-service`.
Flatpak and Snap data are kept apart from the `.deb` installation: to switch, export a backup
(Settings › Backup) and import it into the new installation.

> **Status:** version 0.8.1, used every day by its author. Feedback and bug reports are welcome.

## Features

<details>
<summary><strong>Full feature list</strong></summary>

**Mail**
- IMAP/SMTP accounts: SSL/TLS or STARTTLS; password or OAuth2 sign-in (Outlook.com, O365 personal
  accounts, Gmail).
- Unified folders (Inbox, Sent, Drafts…) or separate accounts, in the order you choose; full
  folder management (create, rename, move, delete, empty).
- **Conversations**: messages from the same discussion grouped in the list (your replies
  included), expandable, and listed under the subject in the reading pane; flat if you prefer,
  everywhere or per folder.
- Reading: sandboxed HTML with no scripts, remote images blocked by default (always shown for a trusted, authenticated sender), attachments (open,
  save), calendar invitations added, updated or
  removed (cancellation) in one click; reply to the organizer (Accept, Maybe, Decline), sent or
  not, as you choose.
- Received S/MIME signatures checked: trusted signer, sender's address, message changed after
  signing flagged; certificate details. System authorities reserved for mail, or ones placed in
  the `smime/autorites` folder of the settings.
- S/MIME-signed messages: per-account certificate imported from a .p12 file (key kept in the
  keyring), “Sign” button when writing, signing by default as an option.
- S/MIME-encrypted messages: read with the same certificate, decrypted in memory (nothing in
  plain text on disk); sent encrypted with the “Encrypt” button, using the correspondents'
  certificates kept from their signed messages; AES-256-GCM for correspondents who can read it,
  AES-CBC otherwise.
- Writing: HTML or plain text (default format configurable), up to five signatures per account (formatted and plain text), message templates,
  **undo send** and **send later**, reply and forward, drag-and-drop attachments, automatic draft saving, recipient suggestions,
  **forgotten-attachment warning**.
- Keyboard shortcuts (reply, forward, read, flag, archive, next message…), listed with the “?” key
  or F1; F1 also opens the help in the calendar, the contacts and the message window.
- **Command palette** (Ctrl+K): type a few letters, pick a command, and it runs on the current
  message; each command shows its shortcut, and a command that cannot apply right now stays listed
  with the reason.
- **Everything from the keyboard**: F6 moves from one pane of the window to the next, L from one
  link to the next in the open message (its real address is shown before it opens), and every item
  has its context menu: messages, folders, contacts, appointments, attachments.
- **Accessibility**: text contrast measured in the three themes, light and dark; the system's
  increased-contrast and high-contrast modes honoured; the system's text size followed; nothing
  conveyed by colour alone.
- **Labels**: Thunderbird's five (Important, Work, Personal, To do, Later) and your own (name,
  colour), stored as IMAP keywords on the server, so Thunderbird sees them too; shown in the list
  and the reading pane, searchable with `label:`, usable in rules, keys 1 to 9.
- **Remind me later**: a message is set aside in a “Later” folder on the server and comes back to
  the Inbox, unread, at the chosen time.
- **Read receipts** (RFC 8098): requested when writing; requests you receive are answered on
  demand (default), always or never.
- **Printing** a message (Ctrl+P), with its header (sender, recipients, date, attachments).
- **Unsubscribe** from mailing lists: in one click (RFC 8058), by email or through the list's page,
  only for an authenticated sender.
- **Attachment preview**: images and PDFs shown in a separate window, without scripts or network
  access.
- **Follow-ups**: “Remind me if no reply” on a sent message; when it is due, a notification and the
  “Follow up” folder.
- **Search folders**: a saved search sits in the folder pane and runs again in one click.
- **Out-of-office reply**: written on the server (Sieve, or Outlook.com through its API), which
  replies even when Librix Mail is closed; for a server without a responder, Librix Mail replies
  itself while it is open, once per sender and only to your correspondents.
- Moving and deleting across accounts, with a journal: an interrupted move (network loss, app
  closed) is resumed at next start-up, without duplicates or loss. Right-click › “Move”: recent
  folders, search across the folders of every account, or a new folder in the chosen account.
- Message import and export: one message as `.eml`, a folder as `.mbox` (Downloads); `.eml` and `.mbox` files (including those exported by other mail software) imported into the chosen folder.
- Calendar (`.ics`) and address book (`.vcf`) import and export, without duplicates when imported twice.
- Search across every folder of every account, message bodies included, with criteria: `from:`, `to:`, `subject:`, `before:2026-11-16`, `after:`, `is:unread`, `is:flagged`, `has:attachment`, `"exact phrase"`, `-word` to exclude. The content of messages kept on the computer is indexed in the encrypted cache; results arrive page by page, with no limit.
- **Large folders**: the list only draws what you can see; a folder of tens of thousands of
  messages opens and scrolls at once, with a year bar to jump to a given year. Selection, Ctrl+A
  and moving many messages work across the whole folder.
- **Junk mail**: “Report as junk” and “Not junk” (Shift+J), with Undo. A local filter learns from
  your reports (or from your folders, on request), with no AI and no request to a third party,
  and files new junk after 20 reports each way; never a contact, an address you have written to,
  or a message with a verified signature. Your rules run first.
- **Emoji** in the composer: a picker (Ctrl+Shift+E) with search, recent emoji and skin tone;
  `:)`, `<3` or `lol` typed in the body become emoji.
- Real-time new mail (IMAP IDLE) and desktop notifications; configurable automatic sync,
  incremental on CONDSTORE / QRESYNC servers (fast on large folders).
- **Rules**: conditions (sender, recipients, subject, start of the body, has attachment) and actions
  (move to a folder of any account, mark as read, flag, delete); run on new mail or on demand;
  create a rule straight from a message (right-click).
- **Background**: closing the window keeps Librix Mail in the notification area (configurable in
  Settings › General); mail, rules and reminders keep running. New-mail notifications come after
  the rules (none for a message they delete), two rules that send a message back and forth no
  longer bounce it, and reminders missed while the app was closed are summarised at startup.
- **Desktop notifications** (Linux and Windows): one per account, adding up new messages. A click
  opens the window on what it announces: the message when there is only one, the account's inbox
  when there are several, the calendar on the day of the appointment for a reminder or an
  invitation. The notification goes away by itself once its messages are read, deleted or moved,
  in Librix Mail or elsewhere. “Do not disturb” is the system's own mode: Librix Mail plays no
  sound itself.
- Offline: full local cache; actions are queued and replayed when the network is back. Downloading
  message contents can be turned on or off for each account.
- New versions are announced, at most once a day (can be turned off in Settings › General), or
  checked on demand in Settings › About.

**Calendar and contacts**
- Gmail (Google OAuth2, CalDAV/CardDAV), Outlook.com, Mailo/Netcourrier and any CalDAV/CardDAV
  server; plus local "On this computer" calendars and address books.
- Week, month and year views; per-calendar colours; week numbers (ISO 8601, week containing
  January 1st, or first full week); configurable first day of the week and grid scale; week view
  as a working day (8 a.m. – 8 p.m.) or the whole day.
- **Events moved with the mouse** in the week and month views, keeping their length; for a series,
  the single occurrence or the entire series.
- Events: recurrence (including custom rules: weekdays, interval, day of month, end), **reminders**
  (desktop notifications, synchronised with the servers).
- **Tasks** (CalDAV): quick add, tick to complete, due date, priority, notes, choice of list.
- **Calendar column** next to the messages: month with week numbers, the week's events and the
  open tasks; shown or hidden from the toolbar.
- Contacts per account, with given and family names (display order configurable): address books
  and groups on the left, the open card next to them, all contacts in a grid sorted by letter on the right.
- **Contact groups**: picked in “To”, “Cc” or “Bcc”, they are replaced by their members' addresses;
  synchronised over CardDAV, or kept on this computer.

**Settings**
- Interface and error-message language (French, English, Spanish), three themes (Classic, Graphite,
  Mist), each light, dark or following the system, date
  and time formats, reading pane layout (right, bottom, hidden).
- Encrypted **backup** of the whole configuration (accounts, passwords, settings, rules, local
  calendars and contacts) to move Librix Mail to another machine.
- **Portable mode** for Windows: all data next to the executable, protected by a master password.

**Security**
- No password or token is ever written to a plain file: everything lives in the system keyring
  (GNOME Keyring / Secret Service on Linux, the Windows credential store), or in the encrypted
  vault in portable mode.
- Encrypted backups (PBKDF2-HMAC-SHA256, ChaCha20, HMAC).
- Automated checks before every merge (`make audit`): dependencies (cargo-deny, npm audit), Semgrep
  rules drawn from the code reviews, strict Clippy with the project's rules, formatting, tests (including
  interface walkthroughs in Chromium) and a corpus of booby-trapped mails; fuzzing of the parsers (MIME, IMAP, HTML, iCalendar, network
  responses…). See the [threat model](docs/MODELE-MENACE.en.md), the [checks](docs/AUDIT.en.md)
  and [fuzzing](fuzz/README.en.md).

</details>

## Getting started

Requirements: Rust (stable), Node.js 18+ and the Tauri 2 system dependencies for your platform
(WebKitGTK on Linux, WebView2 on Windows).

```bash
git clone https://github.com/Vidub2001/Librix-Mail.git librixmail
cd librixmail
npm install
npm run tauri dev
```

The first run compiles every Rust dependency (a few minutes); later runs are fast.

To work on the interface only, without Rust, with instant reload in a browser:

```bash
npm run dev
# then open http://localhost:1420 (a JavaScript mock replaces the backend)
```

Tests and checks:

```bash
cargo test --workspace   # Rust: core logic, IMAP against a fake server, application
npm test                 # interface: calendar, links, rules, reminders
make ui-test             # interface walkthroughs in Chromium (npx playwright install chromium)
make audit               # every check (see docs/AUDIT.en.md)
```

Release builds, installers, the Windows portable ZIP and troubleshooting are covered in
**[docs/COMPILATION.en.md](docs/COMPILATION.en.md)**.

## Adding an account

Settings (gear icon) → Accounts → "Add account". Your name and address are enough: Librix Mail
looks up the settings (known providers, a built-in copy of Mozilla's provider database, the
domain's DNS, the file published by the domain, then usual names checked without a password),
shows where they came from, and tests the account before adding it. No request goes to a third-party
service, and servers outside your domain are flagged. "Edit by hand" opens the full form,
pre-filled. Proton Mail goes through Proton Mail Bridge: its certificate, specific to your computer,
is read, confirmed once, then required on every connection. Connection types:

| Choice   | IMAP | SMTP | How it works |
|----------|------|------|--------------|
| SSL/TLS  | 993  | 465  | encrypted from the start |
| STARTTLS | 143  | 587  | plain connection upgraded to TLS |
| Auto     |      |      | SSL/TLS on ports 993/465, otherwise STARTTLS |
| None     | 143  | 25   | password sent in clear, not recommended |

"Test settings" checks IMAP and SMTP without saving anything.

**OAuth2 (Gmail, Outlook.com):** Librix Mail does not ship with built-in OAuth client credentials.
Register your own application (Google Cloud console for Gmail, the Outlook.com developer portal for Outlook.com), then enter its client ID (and secret
for Google) in the account settings; they are stored in the keyring and never displayed again.

## Data locations

| | Linux | Windows |
|---|---|---|
| Accounts (`accounts.json`, no passwords) | `~/.config/fr.librixmail.app/` | `%APPDATA%\fr.librixmail.app\` |
| Mail, calendar and contacts cache (`cache.sqlite`) | `~/.local/share/fr.librixmail.app/` | `%APPDATA%\fr.librixmail.app\` |
| Passwords and tokens | keyring, service `librixmail` | Windows credential store |
| Portable mode | — | `data\` folder next to the executable |
| Flatpak | `~/.var/app/fr.librixmail.Client/` (`config/` and `data/`, subfolder `fr.librixmail.app`) | — |
| Snap | `~/snap/librixmail/current/` (`.config/` and `.local/share/`, subfolder `fr.librixmail.app`) | — |

The cache can be deleted safely: it is rebuilt from the servers. Installations made by earlier
versions are taken over automatically on first start.

## Project layout

<details>
<summary><strong>Show the project layout</strong></summary>

```
crates/imap-lite/        dependency-free IMAP client: protocol, literals, UTF-7, IDLE, dates
crates/mail-core/        business logic, UI-free (tested on its own)
  src/model.rs           accounts, folders, messages
  src/backend.rs         MailBackend trait (implemented by the demo and by the IMAP router)
  src/ops.rs             same-account and cross-account moves + journal
  src/compose.rs         message building (MIME, attachments, inline images)
  tests/                 move tests
src-tauri/               Tauri layer (Rust)
  src/router.rs          IMAP accounts behind MailBackend, sync, search
  src/transport.rs       TCP, SSL/TLS, STARTTLS, IMAP and SMTP authentication, sending
  src/cache.rs           SQLite cache (folders, headers, bodies, calendars, contacts)
  src/journal.rs         offline actions and moves to resume
  src/idle.rs            real-time new mail (IMAP IDLE)
  src/tray.rs            notification area
  src/diag.rs            diagnostic log (sanitised messages)
  src/oauth.rs           Outlook.com OAuth2 (mail)
  src/o365.rs            Outlook.com calendar and contacts
  src/endpoints.rs       technical service addresses
  src/google.rs          Google OAuth2 (Gmail mail, calendar, contacts)
  src/dav.rs, pim.rs     CalDAV / CardDAV, calendar and contact sync
  src/pimfmt.rs          iCalendar and vCard
  src/secrets.rs         passwords and tokens in the keyring (or portable vault)
  src/crypto.rs          backup encryption
  src/backup.rs          configuration export / import
  src/migrate.rs         takeover of earlier installations
  src/portable.rs        portable mode (portable.txt marker, data folder)
  src/windows.rs         window creation
  src/i18n.rs, locales/  language of messages produced by the backend (tr! macro)
  src/commands.rs        commands called by the interface
src/                     React + Fluent UI interface
  App.tsx, Popup.tsx     main window, message and compose windows
  api.ts                 backend calls (or mock outside Tauri)
  i18n.ts, locales/      languages (French is the source language; en.ts and es.ts)
  general.ts, settings.ts  settings
  rules.ts               mail rules
  calendar.ts, recurrence.ts, reminders.ts  calendar: occurrences, recurrence, reminders
  components/            panes, lists, compose, calendar, contacts, settings
docs/COMPILATION*.md     Linux and Windows build guide (French, English, Spanish)
docs/AUDIT*.md           checks (make audit); MODELE-MENACE*.md: threat model
docs/CHARTE*.md          interface guidelines (themes, colors, layout)
fuzz/, tests/            fuzzing, regression corpus, interface tests
```

</details>

## Roadmap

<details>
<summary><strong>Done so far</strong></summary>

- ~~Persistent cross-account move journal; search across all folders.~~
- ~~IDLE notifications (real-time new mail).~~
- ~~Writing and sending (SMTP), reply and forward.~~
- ~~Attachments: list, open, save.~~
- ~~Outlook.com OAuth2.~~
- ~~Calendar and contacts (Gmail, Outlook.com, Mailo, CalDAV/CardDAV).~~
- ~~Configuration backup and restore; Windows version.~~
- ~~General settings, rules, reminders, attachment warning, three-language interface.~~
- ~~CONDSTORE / QRESYNC incremental sync for large folders.~~
- ~~Google OAuth2 for Gmail mail.~~
- ~~Error messages translated into English and Spanish.~~
- ~~Windows portable version (data next to the executable, master password).~~
- ~~Fixes from the November 2026 code review (security, data safety, calendar time zones),
  fuzzing, threat model, Rust coding rules.~~
- ~~Background operation: notification area, rules and notifications, missed reminders.~~
- ~~Follow-up of the November 2026 audit: faster large mailboxes, grouped background operations,
  lighter calendar and contacts sync, server search with a time limit, address suggestions from the
  people you wrote to, hardening.~~

</details>

Next:
1. O365 work and school accounts, if the need arises (today: personal Outlook.com / O365 accounts
   only).
2. Automatic updates, if the need arises (today: new versions are announced, with a link to the
   release page).

## Known limitations

- Google sign-in uses your own OAuth app; while that app is in Google's "testing" status, Gmail
  tokens expire after 7 days and a one-click reconnect banner appears.
- Reminders, rules, follow-ups and the out-of-office reply sent by Librix Mail only run while
  Librix Mail is running (window open or icon in the notification area).
- A click on a notification is only followed while Librix Mail is running. A notification whose
  message was read elsewhere is only removed at the next sync. On Linux, depending on the desktop,
  the system may flag the window instead of bringing it to the front.
- On GNOME without the AppIndicator extension (enabled by default on Ubuntu), the notification-area
  icon does not show, yet closing the window still hides it: launch Librix Mail again to bring it
  back, or turn the setting off in Settings › General.
- The interface's automated tests cover its logic (calendar, links, rules, reminders), not yet the
  display.

## Contributing

Issues and pull requests are welcome. Any new or changed interface text must go through `t()`
with entries in `src/locales/en.ts` and `src/locales/es.ts`; texts produced by the Rust backend go
through `tr!` with entries in `src-tauri/src/locales/`.

## Development with AI

Librix Mail is developed with substantial help from generative AI: much of the code and documentation is written with Claude (Anthropic), and the commits concerned carry a `Co-Authored-By: Claude` line. The maintainer decides what is built, splits the work into small batches, reviews and tests each batch before merging it, and answers for the result. Every change goes through the same automated checks (`make audit`: tests, Clippy, Semgrep, dependency audit) and the parsers are fuzzed; the [threat model](docs/MODELE-MENACE.en.md) and the [checks](docs/AUDIT.en.md) are public.

## Downloads and code signing

Releases are built from this repository by GitHub Actions and published on the Releases page, with the SHA-256 checksums of every file (`SHA256SUMS`), signed by the "Librix Mail (versions)" GPG key ([`docs/cle-versions.asc`](docs/cle-versions.asc), fingerprint `3AA4 3687 38D2 5560 D38F  FA8C AECA 22C8 CA23 A542`): `gpg --verify SHA256SUMS.asc SHA256SUMS`. Windows files are not signed yet. Once the SignPath Foundation application is accepted: free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/). See the [code signing policy](CODE_SIGNING.md).

## Thanks

Thanks to Vincent Corlaix for testing Proton Mail support (through Proton Mail Bridge), and for the idea of the selection menu in the message list.

## Author

Librix Mail is developed by Fabrice Joffre: [joffre.me](https://joffre.me).

## License

Librix Mail is free software, released under the GNU General Public License, version 3 or
(at your option) any later version: see [LICENSE](LICENSE). Third-party licences are listed in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
