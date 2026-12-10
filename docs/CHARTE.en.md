# Interface guidelines

[Français](CHARTE.md) · **English** · [Español](CHARTE.es.md)

This document sets the look and layout of Librix Mail. Every change to the interface follows it.

## Principles

- **Tokens, not hard-coded values.** The look is a list of named values (colors, text sizes, spacing, corner radius). A theme is one set of values for these tokens. Components and style sheets use tokens only.
- **One set of guidelines on every system.** A theme looks the same on Linux, Windows and macOS. The system decides behavior (button order in a dialog, shortcuts, title bar), never appearance.
- **The system keeps control of what it draws** (window frame and buttons, notifications, file pickers) **and of accessibility** (text size, high contrast).
- **Never color alone.** A state can also be read from a text, an icon or a font weight.

## Themes

Three themes to choose from in Settings › Appearance, each in light and dark. The mode follows the system by default.

| Theme | Character | Font | Base radius | Avatars |
| --- | --- | --- | --- | --- |
| **Classic** (default) | Logo blue, light grays | System font | 4 px | Round |
| **Graphite** | Neutral grays, plain and dense | System font | 3 px | Round |
| **Mist** | Pale blues, soft and airy | System font | 12 px | Strongly rounded squares |

All three themes use the system font: text has the same size in all three.

## Colors

Every text reaches a contrast of at least 4.5:1 on its background.

### Light

| Role | Classic | Graphite | Mist |
| --- | --- | --- | --- |
| Content background | `#ffffff` | `#ffffff` | `#ffffff` |
| Folder pane background | `#f6f7f9` | `#ecece9` | `#e6eef7` |
| Sidebar and status bar background | `#eceff3` | `#e4e4e1` | `#dfe9f5` |
| Borders | `#e1e4e8` | `#d2d2ce` | `#cddaea` |
| Rules between rows | `#eceef1` | `#e4e4e1` | `#e3eaf3` |
| Text | `#242424` | `#15181c` | `#14263a` |
| Secondary text | `#5c6066` | `#53575d` | `#4b5f76` |
| Accent (links, unread, counter) | `#1663a9` | `#0b5cad` | `#1565c0` |
| Primary button: background / text | `#1a76c7` / white | `#111418` / white | `#1565c0` / white |
| "Reply" button: background / text | `#1a76c7` / white | `#0b5cad` / white | `#1565c0` / white |
| Selected row | `#e7f1fc` | `#e2ecf7` | `#dcebfb` |
| Active module in the sidebar | white background, accent text | white background, `#111418` text | `#1565c0` background, white text |
| Flag | `#b45f00` | `#8a4b00` | `#8a4b00` |

### Dark

| Role | Classic | Graphite | Mist |
| --- | --- | --- | --- |
| Content background | `#1d1e22` | `#202124` | `#18283a` |
| Folder pane background | `#18191c` | `#1a1b1e` | `#132131` |
| Sidebar and status bar background | `#121316` | `#1c1d20` | `#16263a` |
| Borders | `#2c2e33` | `#303236` | `#25384d` |
| Rules between rows | `#25272b` | `#2c2e32` | `#22354a` |
| Text | `#ffffff` | `#ececed` | `#e8f0f8` |
| Secondary text | `#a6a9b0` | `#a9acb2` | `#a3b6ca` |
| Accent | `#6cb1ef` | `#8ab8f0` | `#8cc8ff` |
| Primary button: background / text | `#1a76c7` / white | `#ececed` / `#151618` | `#7cc0ff` / `#06223d` |
| "Reply" button: background / text | `#1a76c7` / white | `#8ab8f0` / `#0d1c2e` | `#7cc0ff` / `#06223d` |
| Selected row | `#262b34` | `#263648` | `#1f3d5c` |
| Active module in the sidebar | `#262b34` background, accent text | `#2c2e33` background, white text | `#7cc0ff` background, `#06223d` text |
| Flag | `#f2b25c` | `#f2b25c` | `#f2b25c` |

**Data** colors do not depend on the theme: labels, calendars, avatars, file types, the text color palette of the composer. They are checked on a light and on a dark background.

When the system asks for **more contrast**, borders and rules reach 3:1, secondary text takes the text color, and the selection gets a frame in addition to its background. When the system **forces its own colors** (Windows high contrast), they replace the theme's; only data colors are kept, and whatever was conveyed by a background alone gets a frame.

## Text

Five sizes, written in a relative unit so that they follow the text size set in the system.

| Role | Size | Use |
| --- | --- | --- |
| Caption | 12 px | Dates, counters, section titles, status bar, sidebar labels |
| Preview | 13 px | Message preview in the list, and nothing else |
| Body | 14 px | Running text, folders, sender, subject, buttons, fields |
| Subtitle | 16 px | List title, titles of dialogs and of settings sections |
| Title | 20 px | Subject of the open message, window titles |

Three weights: regular, medium (sender, active folder), semibold (unread, titles).

## Spacing

| Token | Value | Typical use |
| --- | --- | --- |
| Very tight | 2 px | Between two lines of one block |
| Tight | 4 px | Between an icon and its text, between two buttons of a group |
| Compact | 8 px | Inner margins of buttons, between items of a row |
| Regular | 12 px | Inner margins of list rows and fields |
| Roomy | 16 px | Pane margins, between two groups |
| Wide | 24 px | Reading area margins, between two sections |
| Very wide | 32 px | Between the main areas |

Values of 6 and 10 px are tolerated in dense components (list rows), nowhere else.

A few values stay outside this scale on purpose: indents computed to align a text under the text of a row with an icon, one-pixel adjustments, and the text size of the message being written, which belongs to the message and not to the interface.

## Shapes

- **Base radius** from the theme: buttons, fields, rows, cards. **Small** (half): labels. **Large** (double): dialogs and flyouts. **Full**: counters and round items.
- **Borders** of 1 px, in the border color of the theme. No shadow, except on dialogs, menus and flyouts.
- **Heights**: 32 px for buttons and fields, 40 px for "New mail", 48 px for sidebar entries (an icon with its name below), 36 px for list avatars.

## Icons

- One set of line icons, [Lucide](https://lucide.dev) (ISC license), in all three themes. The icons ship inside the application.
- 16 px in lists and fields, 20 px in command bars and the sidebar.
- Text or secondary text color; a color of their own only for a state (flag, error).
- Screens name an icon by its role ("delete", "reply"), never by its name in the set.
- An icon alone always has an accessible name and a tooltip.

## States

| State | Rendering |
| --- | --- |
| Hover | Slightly tinted background; no change of size or position |
| Keyboard focus | 2 px frame in the accent color, visible on every background |
| Selection | "Selected row" background |
| Active (module, folder) | Distinct background and semibold weight |
| Disabled | Dimmed text, no hover, reason given in a tooltip |
| Unread | Semibold weight and the word "Unread" |
| Flag | A flag in the flag color, named "Flag" in its tooltip and for screen readers |
| Error | Error color, icon and text |

## Which component for which use

| Need | Component |
| --- | --- |
| Action | Button; one primary button per screen or dialog |
| On/off setting with immediate effect | Switch |
| Option in a form | Checkbox |
| Exclusive choice, up to 5 | Radio buttons |
| Exclusive choice, more than 5 | Drop-down list |
| Input | Field, its label above, its error message below |
| Blocking question | Dialog, always with a safe button |
| Lasting information (offline, account to reconnect) | Banner |
| Result of an action | Light notification, with "Undo" when the action is reversible |
| Commands of an item | Context menu, which holds all of them |
| Waiting | Progress indicator; none for a background task |

A reversible action (move to trash, move, archive) asks for no confirmation: it offers "Undo". A permanent action (empty a folder, delete a folder, remove a certificate) asks for a confirmation.

## Layout of the main window

Four areas, from left to right, then the status bar.

1. **Sidebar** (84 px): Librix Mail icon; modules named under their icon (Mail, Calendar, Contacts); accounts; at the bottom, "Sync", help, the light/dark switch and "Settings".
2. **Folder pane** (248 px): "New mail", then the folders under section titles ("Unified folders", one title per account); subfolders indented.
3. **Message list** (400 px): title, search, "Sort", "Filter"; messages grouped by day and separated by a rule. On hover, a row shows quick-access buttons (trash among them); the same commands are in the context menu and on the keyboard.
4. **Message** (the rest): command bar of buttons with text, subject, sender, body.

The window never goes below 1000 px wide. Help and the theme can also be set in the settings.

Two width classes: medium from 1000 to 1400 px, wide above. At medium width, nothing is cut off or wrapped: titles and day names are abbreviated, secondary buttons shrink to their icon with a tooltip, and commands that do not fit move into “More”. There is no stacked layout.
