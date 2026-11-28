# Colour (draft of package K)

## 2026-11-28: colour, researched: what award-level work does, six palettes, and a live picker

**Question.** The owner rejected two accent schemes on 28 Nov (a hue per project with 4 to 8 percent tints and gradient fills;
then one amber on near-black and a brown version of it on off-white) as "AI slop" and asked for "better crafted unsloped
awwwards best category winning color palettes", a "Nothing and Apple finish", "top 1% design". What do award-level and
finish-famous sites actually do with colour, and which complete palettes follow from it?

**Method.** WebFetch returns rendered text without CSS, so each homepage and its linked stylesheets were fetched raw and every
hex and rgb value counted; CSS custom properties and the `theme-color` meta were read for roles. **S** = the hex is in the page's
code (the role is read from the variable name or the frequency count). **E** = estimated (a value not found in code, or a role
assigned without a named variable). Accent share of the surface and ground chroma are estimates from the palettes and layouts,
not measured from screenshots. Awards are claimed only where a search result named them.

### The examples (22 sites, fetched 28 Nov 2026)

Ground / surface / ink / accent.

| # | Site | Year, award | Ground | Surface | Ink | Accent | Colours really used | Where the accent may appear | Why it does not look generated |
|---|---|---|---|---|---|---|---|---|---|
| 1 | [Nothing](https://nothing.tech) | live 2026; products won Red Dot and iF ([post](https://au.nothing.tech/blogs/news/red-dot-design-award)); no web award confirmed | `#F4F4F4` S (theme-color), dark blocks `#040404` S | `#FBFBFB` S | `#040404` S | red `#C8102E` S; yellow `#FFC700` S, navy `#002F6C` S (sparse) | 2 neutrals + 3 reserved hues | rare signal marks, one hue per moment | pure neutral grounds; the finish is type and spacing; colour rationed |
| 2 | [Linear](https://linear.app) | live 2026 | `#08090A` S | `#191D20` S (role E) | `#E2E4E7` S, muted `#9C9DA1` S | pastel status hues `#F79CE0` `#55CDFF` `#8FA4FF` `#FFC47C` `#89D196` S | 1 ground + 4 text steps + 5 label hues | labels, status, illustration; never a large surface | a cool near-black, not black; text a cool grey, not white |
| 3 | [Teenage Engineering](https://teenage.engineering) | live 2026 | `#F1F2F2` S | `#FFFFFF` S | `#0F0E12` S (`--te-black`, violet cast) | orange `#E1560D` S | 2 neutrals + orange + red | product marks, like a screen print | a cool light grey, a violet-tinted black, one saturated orange |
| 4 | [Raycast](https://www.raycast.com) | live 2026 | `#07080A` S | `#101111` `#18191A` `#313133` S (`--color-bg-100/200/300`) | `#F4F4F6` S | coral `#FF6363` S; blue `#56C2FF`, green `#59D499`, yellow `#FFC533` S | 4 ground steps + 4 ink steps + 4 hues | brand mark and hero highlight; the others semantic | four background steps make depth without a border |
| 5 | [Vercel](https://vercel.com) | live 2026 | `#FAFAFA` / `#000` S | `#FFFFFF`, `#0A0A0A` S | `#000` / `#FFF`, greys S | `#0070F3` S, 5 uses | two modes of pure neutrals | rare UI states | restraint is the identity; no tint, no gradient |
| 6 | [Stripe Press](https://stripe.press) | live 2026 | `#E8E7E0` S (`--surface-bg`, paper) | `#F7F7EF` S | `#191715` S (`--surface-fg`) | wheat `#DBC895` S | paper + ink + wheat | a few book and cover details | two surfaces swapped like a printed book |
| 7 | [Arc](https://arc.net) | live 2026 | white / `#0B0B0B` S | `#F4F4F4` S | `#1A1A1A` S | ultramarine `#3139FB` S (theme-color), coral `#FA4531` S | 2 neutrals + 2 ramps | chrome and the CTA; ramps for illustration | an electric ultramarine far from UI blue |
| 8 | [Klim Type Foundry](https://klim.co.nz) | live 2026 | `#000000` S, per specimen | `#1C1C1C` S | `#FFFFFF` S | `#FFCC01`, `#3C585F`, `#E4001C`, `#0000FF` S (roles E) | one ground + one accent per page | one accent per specimen | colour chosen per product, like a book cover |
| 9 | [Grilli Type](https://www.grillitype.com) | live 2026 | white (E) | tints (E) | dark (E) | mustard `#FFD500`, green `#007403`, violet `#6428FF`, red-orange `#EB4A26` S (`--color-brand-*`) | 4 spot hues with tints | spot colour on specimens | odd saturated pairings, not a tech blue |
| 10 | [Pangram Pangram](https://pangrampangram.com) | live 2026 | `#FFFFFF` S | hsl(0 0% 93%) S | black S | red hsl(11 100% 50%) S | neutral ramp + 4 full-chroma hues | primary red; others for specimens | flat full-chroma fills, no tint |
| 11 | [Mubi](https://mubi.com) | live 2026 | `#FFFFFF` S | `#F6F6F6` S | `#323232` S | cobalt `#001489` S, canary `#FEE300` S | white + ink + cobalt + yellow | cobalt for brand and nav, yellow for highlight | a coherent two-colour brand |
| 12 | [Are.na](https://www.are.na) | live 2026 | `#FFF` S | `#F7F7F7` `#EDEDED` `#DEDEDE` S | `#000` `#333` `#696969` S | semantic green `#238020`, blue `#00075F`, red `#B93D3D` S | 8 greys + 3 semantic hues | status only | colour belongs to the content |
| 13 | [A24](https://a24films.com) | live 2026 | `#000` / `#0E0E0D` S | `#F1F1F1` S | `#FFF` / `#000` S | `#8A38F5`, `#B48F0B` S (internal flags) | black, white, a grey ladder | almost nowhere | colour comes from the film stills |
| 14 | [Bang & Olufsen](https://www.bang-olufsen.com) | live 2026 | `#FCFAEE` S | `#FAFAFA` S | `#191817` S (113 uses, warm black) | crimson `#BF2839` S | cream + warm black + 1 red | sale tags and small cues | a warm black and one muted crimson |
| 15 | [Leica](https://www.leica-camera.com) | live 2026 | `#F2EFEB` S | `#D7D2CB` S | `#141414` S | `#0BF` S (role uncertain) | warm neutrals + 1 UI hue | a link hue | a warm stone off-white; the tint is the finish |
| 16 | [Rabbit](https://rabbit.tech) | live 2026 | `#000000` S | `#1C1C1C` S | `#B8BCC2` S, light `#EBE8E2` S | orange `#FF5C00` S (246 uses) | black + orange + 2 greys + cream | heavily, on fills | one hue and black, no gradient |
| 17 | [Basement Studio](https://basement.studio) | live 2026 | `#000` S | `#1A1A1A` S | `#FFF` S | vermilion `#FF4D00` S | black, white, grey, orange | links, hovers, marks | the Rabbit discipline with its own hue |
| 18 | [Pentagram](https://www.pentagram.com) | live 2026 | `#FFF` S | `#F2F2F2` S | `#1A1A1A` S | red `#E61428` S | white + ink + greys + red | hover and small marks | soft black on white and one signal red |
| 19 | [Lando Norris](https://landonorris.com) | **Awwwards Site of the Year 2025 and Users' Choice** ([winners](https://www.awwwards.com/annual-awards/winners), from the search result) | `#282C20` S (`--color--dark-green`) | `#3B3C38` `#535450` S | `#F4F4ED` S (`--color--white`) | lime `#D2FF00` S (`--color--lime`), `#B2C73A` S | green + off-white + black + lime, 4 green greys | CTAs and highlights | a deep olive ground with a green-tinted grey ladder and one lime |
| 20 | [Lusion](https://lusion.co) | Awwwards Site of the Year and Developer SOTY ([hall of fame](https://annuals.awwwards.com/hall-of-fame); year believed 2023, not confirmed) | `#F0F1FA` S / `#000` S | `#E4E6EF` S | `#000` S | `#C1FF00`, `#1A2FFB`, `#FF4C41` S | off-white + black + 4 hues | full fields per section | a lavender off-white and pure hues, no tints |
| 21 | [Apple](https://www.apple.com) | live 2026 | `#F5F5F7` S / `#000` S | `#FAFAFC` `#161617` S | `#1D1D1F` E | link blue `#0071E3` S | 2 neutrals + 2 greys + 1 blue | links and the buy key | colour belongs to the product photo |
| 22 | [Readymag](https://readymag.com) | live 2026 | `#FFF` S | `#FAFAFA` S | `#242424` S | blue `#0078FF`, vermilion `#FF4828` S | white + ink + 2 hues | the UI action | a clean pair on white |

Also by search: Awwwards Site of the Year 2024 is Igloo Inc ([trophy](https://www.awwwards.com/annual-awards-2024/site-of-the-year)),
Developer SOTY 2025 is Messenger; both are canvas pages with almost no CSS, so not sampled. Failed: dinamo.us, Braun, Commercial
Type, the Awwwards annual pages (script shells).

### What the strong ones share

1. **The ground has a temperature.** Linear `#08090A` and Raycast `#07080A` cool, Teenage Engineering's black violet, Bang & Olufsen
   `#191817` and Stripe Press `#191715` warm, Lando Norris `#282C20` olive. Light grounds `#E8E7E0`, `#FCFAEE`, `#F2EFEB`, `#F4F4ED`,
   `#F0F1FA`. Estimated chroma OKLCH 0.003 to 0.02. Pure neutral (Nothing, Vercel, A24) is a deliberate exception carried by type.
2. **One accent, high chroma, an unusual hue.** Lime `#D2FF00`, ultramarine `#3139FB`, canary `#FEE300` with cobalt `#001489`, orange
   `#FF5C00`, coral `#FF6363`. Never a default UI blue or violet.
3. **Rationed.** Under about 5 percent of the surface on Raycast, Linear, Nothing, B&O, Pentagram, Apple (estimate); 15 to 40 percent
   only on sites built around the colour (Rabbit, Basement, Arc, Lusion), which then hold everything else flat black or white.
4. **A second hue only for data or status** (Linear, Raycast, Are.na), never on the chrome.
5. **Grounds change, accents do not.** Stripe Press and Lando swap two or three grounds without adding a colour.
6. **Deliberate pairs of two or three colours**: green-black with lime, black with orange, cobalt with canary, cream with warm black.
7. **Depth from stepping the ground value**, 4 to 8 steps, not borders, not tinted panels, no gradient fills in the UI.

What did not transfer: five of nine accents sit at vermilion and orange (hue 15 to 25 degrees). Here FAULT is red (hue about 3
degrees), and an accent may never be mistaken for a fault, so none of the palettes below uses an orange or red accent. No oxblood or
navy-ink ground was found in an award source; the navy palette below comes from the owner's own design law, not from an award.


### The six palettes, as built

Source of every value: `app/ui/src/shell/v3/palettes.ts`; the stylesheet `app/ui/src/styles/design/v3/palettes.css` is written
from it by `shell/v3/palette-css.ts`; `src/__tests__/v3/palettes.test.ts` holds the two equal and recomputes every pair below. The
contrast pairs are WCAG 2 ratios on opaque layers, plus the frosted case (the ground at its glass alpha, .78 dark or .82 light,
over the worst desktop: white behind dark, black behind light; a tray at .94 / .95 over that). Floors: 4.5 for text, 3 for a mark,
a shape, a focus ring or the primary key against its tray.

| Palette | Idea | Lowest text pair, dark | Lowest text pair, light | Source of the idea |
| --- | --- | --- | --- | --- |
| **Moss** (default) | A green-black ground and one chartreuse signal: the colour is the ground, not a button. | 4.72 (ink 2, frosted ground, white desktop) | 5.13 (ink 3 on the well) | Lando Norris, Awwwards SOTY 2025 (`#282C20`, `#D2FF00`) |
| Steel | Cold graphite and one signal yellow, for every project: an instrument has no paper mode. | 4.68 (the same frosted case) | the same (one ground) | Linear `#08090A`, Raycast's four ground steps, Nothing's yellow `#FFC700` |
| Signal | True black, true white and one electric ultramarine. | 4.83 (the accent as text on the tray) | 5.43 (ink 3 on the well) | Arc `#3139FB`, Lusion `#1A2FFB`, Klim `#0000FF` |
| Navy | Navy ink and gold that swap places: gold on navy, navy on sand. | 4.68 (a key cap's label) | 5.33 (ink 3 on the well) | the owner's design law (`#0F172A`, `#C89B3C`, `#FAF7F2`); no award source found |
| Press | Warm paper, warm black and one viridian spot ink. | 4.66 (frosted ink 2) | 4.93 (frosted ink 2) | Stripe Press `#E8E7E0` / `#191715`, B&O `#191817` |
| Amber | The reset of 28 Nov, kept so nothing breaks. | 4.9 (section 1 of the design note) | 5.4 | the reset |

**Default: Moss.** It answers the four rejections at once: not grey with an orange button (the ground is the colour on both
grounds), not everything white (sage paper, green-black), not a stock hue (chartreuse, the SOTY 2025 signal), and the widest
signal margins of the five (13.4 to 1 as text on the dark tray, 70 degrees of hue from the fault red). A judgement from the
pictures; the owner chooses.

**What the pictures changed.**
- The first Moss build kept the chartreuse as the fill of the primary key on the light ground and put the marks in a deep moss.
  Day / Today showed the views paint their primary key with `--accent` itself ("Start a 10-minute block" came out dark olive under
  a dark label). So each palette has ONE accent per ground, which must hold 4.5 to 1 as text AND carry its label as a fill; on a
  light ground that excludes the pale signals (chartreuse, yellow), so there the colour is a deep one of the palette's own.
- Steel's yellow cannot be text on paper at all, so Steel keeps one graphite ground for every project (its light block is its dark
  set, with `color-scheme: dark`). Its first pictures of Day and Study showed the light ground's .85 white top rim on every tray;
  `--edge` is now restated per ground.
- Aankhen's "Start ESP32" label inherited the ink in every palette: the shell's `.s3 button { color: inherit }` (0,1,1) beat the
  view's `.js-primary { color: var(--accent-on) }` (0,1,0); 1.3 to 1 on the chartreuse key. The colour reset is now a `:where()`.

**Measured.** `e2e/palettes.spec.ts` on the real app (sandbox), for each of the six palettes on Core / Talk, Senses / Presence, Day
/ Today and Study / Papers at 1366 x 768: ink on the ground, ink 2 on the ground, ink and ink 2 on a tray, ink on a raised key and
the label on the primary key, all from computed colours, all at 4.5 or more; the ground and every tray carry no background image
and are exactly the palette's colour (within 1 per channel). The picker applies a palette with no reload (a marker set on
`window` survives every press), the arrows walk the radio group, and the choice survives a new load.

**Not verified.**
- The desktop host's frosted window: the frosted pairs are computed, never measured on the real translucent window.
- `window.jarvisHost.setPalette` does not exist yet (asked of the engine lane); the choice is kept in localStorage only.
- Views not pictured (Console, Memory, Tree, Career, Setup, Room, Sound, the phone layout) under the five new palettes: they read
  the same tokens, and the unit suite passes, but nobody has looked at them in each palette.
- Award attributions beyond Lando Norris (SOTY 2025, from the search result) and Lusion (hall of fame, year unconfirmed) are not
  claimed; the roles of several sampled colours are estimates (marked E in the table above).
- High contrast (`data-contrast='high'`) falls back to the neutral amber look under every palette, by design; not pictured.

**What it changed.** The System has six palettes behind `data-palette`, a live picker in More, and Moss as the default
(`docs/design/design-reset-1128.md`, section 9).

### Every value and every pair

### Moss: A green-black ground and one chartreuse signal: the colour is the ground, not a button.

| Role | Dark ground | Light ground |
| --- | --- | --- |
| Ground | `#0f130d` | `#e3e7d9` |
| Tray (one surface) | `#171c14` | `#f0f3e9` |
| Raised / hover | `#20261c` / `#272e22` | `#f6f8f1` / `#fbfcf8` |
| Lit (selected key) | `#313a2b` | `#ffffff` |
| Well | `#0a0d08` | `#d8ddcc` |
| Popover | `#1b2118` | `#f3f5ee` |
| Ink | `#eef1e4` | `#12160e` |
| Ink 2 | `#b3baa5` | `#3e4636` |
| Ink 3 | `#8f9882` | `#525b48` |
| Accent (marks, live, the primary key) | `#c8f23a` | `#4a6a00` |
| Primary key pressed | `#b6df2c` | `#3f5c00` |
| Label on the accent | `#121804` | `#f6fae8` |
| Key cap / its label | `#7f9e1a` / `#0e1303` | `#2c4000` / `#eef7d6` |
| Data (charts only) | `#8fc2ff` | `#2f5fb8` |
| Fault | `#ff6b5e` | `#b3261e` |

| Contrast pair | Dark | Light |
| --- | --- | --- |
| ink on ground | 16.4 | 14.6 |
| ink2 on ground | 9.4 | 7.8 |
| ink on tray | 15.1 | 16.3 |
| ink2 on tray | 8.6 | 8.8 |
| ink3 on tray | 5.8 | 6.3 |
| ink3 on well | 6.5 | 5.1 |
| ink on raised | 13.5 | 17.1 |
| ink2 on raised | 7.7 | 9.2 |
| ink on raised hover | 12.2 | 17.8 |
| ink on lit | 10.4 | 18.3 |
| ink2 on lit | 5.9 | 9.8 |
| ink on popover | 14.4 | 16.7 |
| ink2 on popover | 8.2 | 9.0 |
| accent text on tray | 13.4 | 5.6 |
| accent mark on ground (floor 3) | 14.5 | 5.0 |
| accent mark on raised (floor 3) | 12.0 | 5.9 |
| label on primary key | 14.0 | 5.9 |
| label on pressed key | 11.7 | 7.2 |
| primary key on tray (non-text) (floor 3) | 13.4 | 5.6 |
| cap label on cap | 6.1 | 10.3 |
| fault shape on ground (floor 3) | 6.7 | 5.2 |
| fault text on tray | 6.2 | 5.8 |
| data mark on tray (floor 3) | 9.3 | 5.4 |
| focus ring on its gap (floor 3) | 16.4 | 14.6 |
| frosted: ink on ground, worst desktop | 8.2 | 9.6 |
| frosted: ink2 on ground, worst desktop | 4.7 | 5.2 |
| frosted: ink2 on tray, worst desktop | 8.4 | 8.6 |
| frosted: ink3 on tray, worst desktop | 5.6 | 6.2 |

Lowest text pair: dark frosted: ink2 on ground, worst desktop 4.72; light ink3 on well 5.13.

### Steel: Cold graphite and one signal yellow, for every project: an instrument has no paper mode.

| Role | Dark ground | Light ground |
| --- | --- | --- |
| Ground | `#0b0d10` | the same (one ground) |
| Tray (one surface) | `#14171c` | the same (one ground) |
| Raised / hover | `#1d2128` / `#242931` | the same (one ground) |
| Lit (selected key) | `#2d333c` | the same (one ground) |
| Well | `#07090b` | the same (one ground) |
| Popover | `#1a1e24` | the same (one ground) |
| Ink | `#e8ecf1` | the same (one ground) |
| Ink 2 | `#a9b2bd` | the same (one ground) |
| Ink 3 | `#8a94a1` | the same (one ground) |
| Accent (marks, live, the primary key) | `#ffd23f` | the same (one ground) |
| Primary key pressed | `#f0c22c` | the same (one ground) |
| Label on the accent | `#161204` | the same (one ground) |
| Key cap / its label | `#6e5608` / `#fff8dc` | the same (one ground) |
| Data (charts only) | `#7fc7ff` | the same (one ground) |
| Fault | `#ff5f57` | the same (one ground) |

| Contrast pair | Dark | Light |
| --- | --- | --- |
| ink on ground | 16.4 | same |
| ink2 on ground | 9.1 | same |
| ink on tray | 15.1 | same |
| ink2 on tray | 8.4 | same |
| ink3 on tray | 5.8 | same |
| ink3 on well | 6.5 | same |
| ink on raised | 13.6 | same |
| ink2 on raised | 7.5 | same |
| ink on raised hover | 12.3 | same |
| ink on lit | 10.7 | same |
| ink2 on lit | 5.9 | same |
| ink on popover | 14.1 | same |
| ink2 on popover | 7.8 | same |
| accent text on tray | 12.4 | same |
| accent mark on ground (floor 3) | 13.5 | same |
| accent mark on raised (floor 3) | 11.2 | same |
| label on primary key | 13.0 | same |
| label on pressed key | 11.1 | same |
| primary key on tray (non-text) (floor 3) | 12.4 | same |
| cap label on cap | 6.6 | same |
| fault shape on ground (floor 3) | 6.5 | same |
| fault text on tray | 6.0 | same |
| data mark on tray (floor 3) | 9.9 | same |
| focus ring on its gap (floor 3) | 16.4 | same |
| frosted: ink on ground, worst desktop | 8.5 | same |
| frosted: ink2 on ground, worst desktop | 4.7 | same |
| frosted: ink2 on tray, worst desktop | 8.2 | same |
| frosted: ink3 on tray, worst desktop | 5.7 | same |

Lowest text pair: dark frosted: ink2 on ground, worst desktop 4.68; light same.

### Signal: True black, true white and one electric ultramarine: nothing else is allowed a colour.

| Role | Dark ground | Light ground |
| --- | --- | --- |
| Ground | `#050505` | `#efefed` |
| Tray (one surface) | `#101010` | `#fafaf9` |
| Raised / hover | `#191919` / `#202020` | `#ffffff` / `#ffffff` |
| Lit (selected key) | `#2a2a2a` | `#ffffff` |
| Well | `#000000` | `#e4e4e1` |
| Popover | `#151515` | `#fcfcfb` |
| Ink | `#f3f3f1` | `#0b0b0b` |
| Ink 2 | `#b0b0ad` | `#444442` |
| Ink 3 | `#8c8c89` | `#5a5a57` |
| Accent (marks, live, the primary key) | `#6271ff` | `#2b39e0` |
| Primary key pressed | `#6a78ff` | `#2330c4` |
| Label on the accent | `#03041a` | `#ffffff` |
| Key cap / its label | `#2a35b0` / `#eef0ff` | `#18228f` / `#eef0ff` |
| Data (charts only) | `#c8ff3a` | `#4f7a00` |
| Fault | `#ff5f57` | `#b3261e` |

| Contrast pair | Dark | Light |
| --- | --- | --- |
| ink on ground | 18.3 | 17.1 |
| ink2 on ground | 9.4 | 8.5 |
| ink on tray | 17.1 | 18.8 |
| ink2 on tray | 8.8 | 9.3 |
| ink3 on tray | 5.6 | 6.6 |
| ink3 on well | 6.2 | 5.4 |
| ink on raised | 15.8 | 19.7 |
| ink2 on raised | 8.1 | 9.8 |
| ink on raised hover | 14.7 | 19.7 |
| ink on lit | 12.9 | 19.7 |
| ink2 on lit | 6.6 | 9.8 |
| ink on popover | 16.4 | 19.2 |
| ink2 on popover | 8.4 | 9.5 |
| accent text on tray | 4.8 | 7.3 |
| accent mark on ground (floor 3) | 5.2 | 6.6 |
| accent mark on raised (floor 3) | 4.5 | 7.6 |
| label on primary key | 5.1 | 7.6 |
| label on pressed key | 5.5 | 9.2 |
| primary key on tray (non-text) (floor 3) | 4.8 | 7.3 |
| cap label on cap | 8.3 | 11.1 |
| fault shape on ground (floor 3) | 6.8 | 5.7 |
| fault text on tray | 6.4 | 6.3 |
| data mark on tray (floor 3) | 16.1 | 4.9 |
| focus ring on its gap (floor 3) | 18.3 | 17.1 |
| frosted: ink on ground, worst desktop | 9.9 | 11.3 |
| frosted: ink2 on ground, worst desktop | 5.1 | 5.6 |
| frosted: ink2 on tray, worst desktop | 8.6 | 9.1 |
| frosted: ink3 on tray, worst desktop | 5.5 | 6.5 |

Lowest text pair: dark accent text on tray 4.83; light ink3 on well 5.43.

### Navy: Navy ink and gold that swap places: gold signals on navy, navy signals on sand.

| Role | Dark ground | Light ground |
| --- | --- | --- |
| Ground | `#0a1120` | `#efeae0` |
| Tray (one surface) | `#111a2c` | `#faf7f1` |
| Raised / hover | `#19233a` / `#1f2a43` | `#fdfbf7` / `#ffffff` |
| Lit (selected key) | `#28354f` | `#ffffff` |
| Well | `#060b16` | `#e4ded2` |
| Popover | `#152036` | `#fbf9f4` |
| Ink | `#f2ede3` | `#0f172a` |
| Ink 2 | `#bcb8ae` | `#3a4356` |
| Ink 3 | `#9a978f` | `#4f586b` |
| Accent (marks, live, the primary key) | `#d9ad52` | `#1d3b7c` |
| Primary key pressed | `#c99d43` | `#172f66` |
| Label on the accent | `#0c1322` | `#f6f1e6` |
| Key cap / its label | `#8a6a26` / `#fff6e0` | `#0f2350` / `#f6f1e6` |
| Data (charts only) | `#8cc0ff` | `#8a6416` |
| Fault | `#ff6a5f` | `#b3261e` |

| Contrast pair | Dark | Light |
| --- | --- | --- |
| ink on ground | 16.2 | 14.9 |
| ink2 on ground | 9.5 | 8.3 |
| ink on tray | 14.9 | 16.7 |
| ink2 on tray | 8.8 | 9.3 |
| ink3 on tray | 6.0 | 6.7 |
| ink3 on well | 6.7 | 5.3 |
| ink on raised | 13.4 | 17.3 |
| ink2 on raised | 7.9 | 9.6 |
| ink on raised hover | 12.2 | 17.9 |
| ink on lit | 10.5 | 17.9 |
| ink2 on lit | 6.2 | 9.9 |
| ink on popover | 13.9 | 17.0 |
| ink2 on popover | 8.2 | 9.4 |
| accent text on tray | 8.3 | 10.0 |
| accent mark on ground (floor 3) | 9.0 | 8.9 |
| accent mark on raised (floor 3) | 7.5 | 10.3 |
| label on primary key | 8.9 | 9.5 |
| label on pressed key | 7.4 | 11.4 |
| primary key on tray (non-text) (floor 3) | 8.3 | 10.0 |
| cap label on cap | 4.7 | 13.5 |
| fault shape on ground (floor 3) | 6.7 | 5.5 |
| fault text on tray | 6.2 | 6.1 |
| data mark on tray (floor 3) | 9.2 | 5.0 |
| focus ring on its gap (floor 3) | 16.2 | 14.9 |
| frosted: ink on ground, worst desktop | 8.2 | 9.8 |
| frosted: ink2 on ground, worst desktop | 4.8 | 5.5 |
| frosted: ink2 on tray, worst desktop | 8.5 | 9.1 |
| frosted: ink3 on tray, worst desktop | 5.8 | 6.5 |

Lowest text pair: dark cap label on cap 4.68; light ink3 on well 5.33.

### Press: Warm paper, warm black and one viridian spot ink: two colours and a stamp, like a printed book.

| Role | Dark ground | Light ground |
| --- | --- | --- |
| Ground | `#161412` | `#e6e2d7` |
| Tray (one surface) | `#1f1c19` | `#f3f0e8` |
| Raised / hover | `#282521` / `#2f2b27` | `#f8f6f0` / `#fdfcf8` |
| Lit (selected key) | `#38342f` | `#ffffff` |
| Well | `#0f0d0b` | `#dbd6c9` |
| Popover | `#24211d` | `#f5f2ea` |
| Ink | `#ede7da` | `#1a1712` |
| Ink 2 | `#c0b8aa` | `#4a443a` |
| Ink 3 | `#958d80` | `#5c564b` |
| Accent (marks, live, the primary key) | `#5ecfa0` | `#0b6a4c` |
| Primary key pressed | `#4fbf91` | `#095c42` |
| Label on the accent | `#04140d` | `#f3fbf6` |
| Key cap / its label | `#2a7a5a` / `#effbf5` | `#063d2c` / `#e6f7ee` |
| Data (charts only) | `#9aa8ff` | `#2f45b5` |
| Fault | `#ff6359` | `#b3261e` |

| Contrast pair | Dark | Light |
| --- | --- | --- |
| ink on ground | 14.9 | 13.8 |
| ink2 on ground | 9.3 | 7.4 |
| ink on tray | 13.8 | 15.7 |
| ink2 on tray | 8.6 | 8.5 |
| ink3 on tray | 5.2 | 6.4 |
| ink3 on well | 5.9 | 5.0 |
| ink on raised | 12.4 | 16.5 |
| ink2 on raised | 7.8 | 8.9 |
| ink on raised hover | 11.4 | 17.4 |
| ink on lit | 10.0 | 17.9 |
| ink2 on lit | 6.3 | 9.6 |
| ink on popover | 13.0 | 16.0 |
| ink2 on popover | 8.1 | 8.6 |
| accent text on tray | 8.8 | 5.8 |
| accent mark on ground (floor 3) | 9.5 | 5.1 |
| accent mark on raised (floor 3) | 7.9 | 6.1 |
| label on primary key | 9.8 | 6.3 |
| label on pressed key | 8.3 | 7.6 |
| primary key on tray (non-text) (floor 3) | 8.8 | 5.8 |
| cap label on cap | 4.9 | 11.0 |
| fault shape on ground (floor 3) | 6.3 | 5.1 |
| fault text on tray | 5.8 | 5.7 |
| data mark on tray (floor 3) | 7.6 | 7.0 |
| focus ring on its gap (floor 3) | 14.9 | 13.8 |
| frosted: ink on ground, worst desktop | 7.4 | 9.1 |
| frosted: ink2 on ground, worst desktop | 4.7 | 4.9 |
| frosted: ink2 on tray, worst desktop | 8.4 | 8.3 |
| frosted: ink3 on tray, worst desktop | 5.0 | 6.2 |

Lowest text pair: dark frosted: ink2 on ground, worst desktop 4.66; light frosted: ink2 on ground, worst desktop 4.93.
