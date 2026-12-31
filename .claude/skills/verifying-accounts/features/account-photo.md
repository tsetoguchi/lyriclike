# Account photo

A signed-in person picks a photo for their account, sees it first, and saves
it or backs out. They can remove it later.

## Sub-features

- `photo-pick` shows the picked photo in the circle, not saved yet.
- `photo-cancel` puts the old circle back.
- `photo-save` saves it and draws it on the account button too.
- `photo-remove` goes back to the initial.

## How to get to it (user POV)

- On a desktop, open the settings window, pick Account
  (`#settings-tab-account`) and click "Change photo"
  (`#account-photo-change`). On a phone, open the account page and tap the
  big circle (`#account-page-avatar`).

## Driving it with Playwright MCP

Preconditions:

- Logged in as Pat, who has no photo, with the Account section open
  (`#account-settings-btn`, then `#settings-tab-account`).

Both open the system's file picker. Skip it
and hand the file to the hidden input:

```js
const png = await page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 300; c.height = 200;
  const pen = c.getContext('2d'); pen.fillStyle = 'teal'; pen.fillRect(0, 0, 300, 200);
  return c.toDataURL('image/png'); });
const file = { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') };
await page.setInputFiles('#account-photo-input', file);
```

- **Pick.** `#account-photo-confirm` shows Cancel and Save photo, and the
  circle holds an `img`. The account button has no `img` yet, and
  "Change photo" is hidden.
- **Cancel.** Click `#account-photo-cancel`: the initial is back.
- **Save.** Pick again, click `#account-photo-save`. The buttons go, the
  circle and `#account-settings-btn` both hold an `img`, and
  `#account-photo-remove` ("Remove photo") shows. `/api/me` has an
  `avatar_url` starting `data:image/jpeg`.
- **Remove.** Click `#account-photo-remove`: the initial is back in both
  places. It does not ask first.
- **Proof.** Screenshots to `.playwright-mcp/account-photo/`.

## Gotchas

- "Remove photo" shows only for a photo picked here, not a Google one.
