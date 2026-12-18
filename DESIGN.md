---
name: Need to Know
description: Share a rare plant without its address.
colors:
  ground: "oklch(0.925 0.009 155)"
  ground-sunk: "oklch(0.885 0.011 155)"
  sheet: "oklch(0.975 0.004 155)"
  ink: "oklch(0.21 0.016 155)"
  ink-2: "oklch(0.40 0.018 155)"
  ink-3: "oklch(0.52 0.016 155)"
  rule: "oklch(0.80 0.012 155)"
  rule-strong: "oklch(0.62 0.014 155)"
  tape: "oklch(0.70 0.24 358)"
  tape-hi: "oklch(0.78 0.20 358)"
  tape-ink: "oklch(0.47 0.21 358)"
  alu: "oklch(0.87 0.006 230)"
  alu-hi: "oklch(0.955 0.004 230)"
  alu-lo: "oklch(0.70 0.008 230)"
  stamp-ink: "oklch(0.30 0.01 230)"
  wire: "oklch(0.55 0.01 230)"
  ok: "oklch(0.42 0.09 155)"
typography:
  display:
    fontFamily: "Archivo, 'Arial Narrow', sans-serif"
    fontSize: "clamp(2.6rem, 1rem + 5.4vw, 6rem)"
    fontWeight: 820
    lineHeight: 0.9
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 64"
  headline:
    fontFamily: "Archivo, 'Arial Narrow', sans-serif"
    fontSize: "clamp(2rem, 1.3rem + 3vw, 3.6rem)"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 66"
  title:
    fontFamily: "Archivo, 'Arial Narrow', sans-serif"
    fontSize: "clamp(1.45rem, 1.2rem + 1.1vw, 2.3rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.015em"
    fontVariation: "'wdth' 70"
  caption:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.45rem, 1.2rem + 1.1vw, 2.3rem)"
    fontWeight: 500
    lineHeight: 1.42
    letterSpacing: "-0.012em"
    fontVariation: "'wdth' 96"
  lede:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.2rem, 1.1rem + 0.45vw, 1.45rem)"
    fontWeight: 400
    lineHeight: 1.45
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1rem, 0.97rem + 0.15vw, 1.08rem)"
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(0.8rem, 0.78rem + 0.1vw, 0.86rem)"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.74rem"
    fontWeight: 700
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 85"
  button:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1rem, 0.97rem + 0.15vw, 1.08rem)"
    fontWeight: 750
    letterSpacing: "0.005em"
    fontVariation: "'wdth' 90"
  journal:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "clamp(1.2rem, 1.1rem + 0.45vw, 1.45rem)"
    fontWeight: 400
    lineHeight: 1.45
  journal-title:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "clamp(1.9rem, 1.3rem + 2vw, 2.9rem)"
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: "-0.01em"
  stamp:
    fontFamily: "'Martian Mono', ui-monospace, monospace"
    fontSize: "0.86rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.02em"
    fontVariation: "'wdth' 100"
  data:
    fontFamily: "'Martian Mono', ui-monospace, monospace"
    fontSize: "0.72rem"
    fontWeight: 400
    letterSpacing: "-0.01em"
    fontFeature: "'tnum' 1"
    fontVariation: "'wdth' 87.5"
rounded:
  hair: "2px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
spacing:
  hair: "0.35rem"
  tight: "0.6rem"
  snug: "0.9rem"
  base: "1.2rem"
  loose: "1.4rem"
  gutter: "clamp(1.1rem, 0.6rem + 2.4vw, 3rem)"
  section: "clamp(3rem, 8vw, 6.5rem)"
components:
  button-primary:
    backgroundColor: "{colors.tape}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.lg}"
    padding: "0.85rem 1.2rem"
    height: "3rem"
  button-primary-hover:
    backgroundColor: "{colors.tape-hi}"
  button-plain:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    typography: "{typography.button}"
    rounded: "{rounded.lg}"
    padding: "0.85rem 1.2rem"
    height: "3rem"
  button-plain-hover:
    backgroundColor: "oklch(0.32 0.016 155)"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.lg}"
    padding: "0.85rem 1.2rem"
    height: "3rem"
  field-input:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0.65rem 0.75rem"
  tape:
    backgroundColor: "{colors.tape}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    padding: "0 0.3em"
  tape-medium:
    backgroundColor: "color-mix(in oklch, oklch(0.70 0.24 358) 45%, oklch(0.975 0.004 155))"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    padding: "0 0.3em"
  tag:
    backgroundColor: "{colors.alu}"
    textColor: "{colors.stamp-ink}"
    typography: "{typography.stamp}"
    padding: "0.7rem 1rem 0.75rem 0.85rem"
    width: "15rem"
  tag-picked:
    backgroundColor: "{colors.alu-hi}"
  locked-tag:
    backgroundColor: "{colors.alu}"
    textColor: "{colors.ink}"
    padding: "1.15rem 1.3rem 1.2rem 2.9rem"
  drop-zone:
    backgroundColor: "{colors.ground-sunk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "1rem"
    height: "9.5rem"
  verdict:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.small}"
    rounded: "{rounded.md}"
    padding: "0.8rem 0.9rem"
  clean-caption:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.lede}"
    rounded: "{rounded.lg}"
    padding: "1rem 1.1rem"
  proof:
    backgroundColor: "{colors.ink}"
    textColor: "oklch(0.9 0.01 155)"
    typography: "{typography.data}"
    rounded: "{rounded.md}"
    padding: "0.8rem 0.9rem"
  sheet:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "1.2rem"
  nav-link:
    textColor: "{colors.ink}"
    typography: "{typography.small}"
    padding: "0.4rem 0"
---

# Design System: Need to Know

## Overview

**Creative North Star: "The Field Survey Kit"**

Need to Know looks like the gear a botanist carries on a survey: a weathered aluminum-grey ground, graphite ink, a roll of fluorescent flagging tape and a bundle of stamped aluminum plant tags on tie wire. The caption a photographer is about to post is the main matter of the page, set large on the ground with no field box around it. Words that give the spot away are tied off with a strip of pink tape; each one hangs a tag that says what the word names, from which source, and how far away it is.

The system is quiet everywhere the tape is not. Everything structural (ground, sheets, rules, text) sits on one cool grey-green hue at 155, kept near-neutral, so the single saturated pink reads as a field flag at any distance. The aluminum family is a second, colder hue at 230 that belongs only to the tag material and the wire. Depth is almost absent: surfaces are flat tonal steps, and the only lifted objects are the pink action button and the sign-in sheet.

Density is editorial rather than dashboard: a two-line condensed headline across the full width, then a bench of the caption stage and a narrow rail, then a results band and explainer sections separated by hairline rules. Confirmed rejections from the direction contract: no shield icon, no split hero, no three feature cards; this is not the generic privacy-tool page.

**Key Characteristics:**
- One saturated hue (flagging pink) that means "this leaks" or "act here", nothing else.
- Archivo at three widths: heavily condensed for headings, near-normal for the caption and body.
- Martian Mono for every quantity and every stamped value, tabular, with its unit.
- Aluminum tags with clipped corners and a real punched hole, wired to the word they describe.
- Flat tonal layering; hairline and 2px ink rules drawn inside the gutter mark structure.

## Colors

A near-neutral field-gear palette on one grey-green hue, one cold aluminum family, and a single fluorescent pink.

### Primary
- **Flagging Pink** (oklch(0.70 0.24 358)): the tape strip behind leaking caption words, the severity bar on each tag, the caption-named pins on the cell map, the "leak" cells in the evidence chart, and the primary button. Its presence on screen is proportional to how much the caption leaks.
- **Flagging Pink, Sunlit** (oklch(0.78 0.20 358)): primary button hover, text selection, and the key highlight in the database proof readout.
- **Flagging Pink, Ink Strength** (oklch(0.47 0.21 358)): the pink that must pass as text or a line: the underline on taped words, the textarea caret, the focus ring, error messages, the "Sensitive here" verdict heading, the failed-step dot and the drop-zone hover border.

### Secondary
- **Tag Aluminum** (oklch(0.87 0.006 230)): the sheet of every finding tag and the locked exact-spot tag.
- **Polished Aluminum** (oklch(0.955 0.004 230)): a tag that is hovered, focused or picked.
- **Punched-Hole Rim** (oklch(0.70 0.008 230)): the thin rim drawn around each tag's punched hole.
- **Stamped Steel** (oklch(0.30 0.01 230)): the mono text stamped onto tags and the exact coordinates on the locked tag.
- **Tie Wire** (oklch(0.55 0.01 230)): the wire that hangs a picked tag from its taped word.

### Tertiary
- **Survey Green** (oklch(0.42 0.09 155)): the "done" status dot and the clean-caption confirmation dot only.

### Neutral
- **Weathered Aluminum Ground** (oklch(0.925 0.009 155)): the page ground and the cell map's square.
- **Sunk Ground** (oklch(0.885 0.011 155)): the photo drop zone and the empty image well.
- **Field Sheet** (oklch(0.975 0.004 155)): lifted surfaces that hold content: the rewritten caption, verdict, inputs, cell map frame, sign-in sheet.
- **Graphite Ink** (oklch(0.21 0.016 155)): all primary text, the 2px structural rules, the plain button, the proof readout background.
- **Soft Graphite** (oklch(0.40 0.018 155)): lede, secondary copy, hints, mono metadata.
- **Faded Graphite** (oklch(0.52 0.016 155)): the quiet second half of the headline and fine print.
- **Hairline Rule** (oklch(0.80 0.012 155)): section and footer hairlines, input borders, empty evidence cells, map grid lines.
- **Strong Rule** (oklch(0.62 0.014 155)): ghost button stroke, drop-zone dashed border, link underlines at rest, map place dots.

### Named Rules
**The Flagging Tape Rule.** Pink marks a leak or the one action that fixes it. Never use it for decoration, section accents, icons or links at rest.

**The Two Signals Rule.** Severity is never carried by colour alone: high leaks get a solid tape and solid bar; "worth a look" leaks get a paler tape with a dashed underline, an outlined bar and the words "(worth a look)".

**The Two Metals Rule.** Hue 155 is the field (ground, ink, rules); hue 230 is the tag hardware (aluminum, stamp, wire). Do not mix the aluminum family into page surfaces or the field family into tags.

## Typography

**Display Font:** Archivo, variable width 62 to 125 (with Arial Narrow, sans-serif)
**Journal Font:** Newsreader 400, 400 italic and 600 (with Georgia, serif): the field journal's entries and the journal card only
**Body Font:** Archivo (with system-ui, sans-serif)
**Label/Mono Font:** Martian Mono, variable width 75 to 112.5 (with ui-monospace, monospace)

**Character:** One grotesque at three widths does all the talking: crushed to 64-70% and set at weight 800+ it is a survey stencil; near 96% it is a readable caption. Martian Mono is the stamp press, used for anything measured or stamped. Both fonts are self-hosted woff2 with latin and latin-ext subsets.

### Hierarchy
- **Display** (820, clamp(2.6rem to 6rem), 0.9, width 64%): the home headline only, two sentences with the second in Faded Graphite. Balanced wrap below 1100px.
- **Headline** (800, clamp(2rem to 3.6rem), 0.95, width 66%): explainer section headings, max 20ch. The find page title uses the same voice at width 70% and up to 3.8rem.
- **Title** (800, step 2, 1.0, width 70%): results band headings ("Post this instead", "The file").
- **Caption** (500, step 2, 1.42, width 96%): the editable caption on the stage. It is the largest running text on the page on purpose.
- **Lede** (400, step 1, 1.45): the intro paragraph (max 58ch) and the rewritten caption panel.
- **Body** (400, step 0, 1.55): running text; explainer paragraphs cap at 62ch in Soft Graphite.
- **Small** (step -1): nav, status rows, verdicts, checks list. Fine print is 0.8rem in Faded Graphite, max 70ch.
- **Label** (700, 0.74rem, 0.06em, uppercase, width 85%): field labels and the caption stage head.
- **Stamp** (Martian Mono 600, 0.86rem, 0.02em, uppercase): the leaking word on each tag and the exact coordinates on the locked tag.
- **Data** (Martian Mono 400, tabular, width 87.5%): distances, coordinates, counts, file names, the proof readout.

### Named Rules
**The Measured-In-Mono Rule.** Every quantity (km, metres, decimals, counts, coordinates) is set in Martian Mono with tabular figures and its unit.

**The Stencil Rule.** Condensed heavy Archivo is for headings and the wordmark only; running text never goes below width 87.5%.

## Layout

A single centred column capped at 88rem with a fluid gutter (clamp(1.1rem, 0.6rem + 2.4vw, 3rem)). The home page runs: header (wordmark left, small nav right), lede, the bench, the results band, explainer sections, footer.

The bench is a two-column grid: the caption stage (fluid) and a rail of 17-22rem that is sticky at 1rem from the top on desktop. Inside the stage, findings sit in a second grid of tags (fluid) and the cell map (14-17rem). The results band and explainer sections are two equal or near-equal columns. The find page is a 1.15 : 1 split with the photo, public caption and map left and the name, locked tag and invites right.

Structure is drawn with rules rather than boxes. Working areas (the stage head and results band) open with a 2px Graphite Ink rule; explainer sections and the footer open with a 1px Hairline Rule. Both rules are painted inset to the gutter so they align with content, not the viewport edge.

Breakpoints: at 1100px the findings grid stacks; at 860px the bench, band, explainer columns and find page collapse to one column and are re-ordered (headline, caption, rail, findings on home; title, photo, public, secret, delete on find), and the rail stops being sticky; at 640px the nav hides the signed-in email and evidence rows wrap; at 480px the "How it works" link hides and the wordmark shrinks. The phone target is 390px.

Spacing is a loose rhythm rather than a strict scale: hairline gaps of 0.35rem inside fields, 0.6-0.9rem between controls, 1.1-1.4rem between blocks, and section padding of clamp(3rem, 8vw, 6.5rem).

## Elevation & Depth

The system is flat by default and conveys depth by tonal steps: Sunk Ground sits below the ground, Field Sheet sits above it, and tags are a separate metal. Only two objects cast shadows: the primary button (a 1px pink lip plus a soft pink drop, so it reads as a strip of tape lifted off the page) and the sign-in sheet (a soft graphite ambient shadow, since it interrupts a flow). Other uses of box-shadow are lines, not elevation: the editor's 2px ink underline on focus, the nav's 2px inset underline for the current page, the ghost button's 1.5px inset stroke, and the tag's 2px inset ink ring on keyboard focus.

### Shadow Vocabulary
- **Tape lift** (`box-shadow: 0 1px 0 var(--tape-shadow), 0 8px 18px -10px var(--tape-shadow)`): primary button only.
- **Sheet ambient** (`box-shadow: 0 1px 2px oklch(0.3 0.01 155 / 0.15), 0 16px 32px -20px oklch(0.3 0.01 155 / 0.45)`): the sign-in sheet only.

### Named Rules
**The Flat Field Rule.** Cards, panels, tags, verdicts and the map are flat. A shadow means either "press this" (the pink button) or "this sheet is on top of the flow" (sign-in).

## Shapes

Two shape families. Field surfaces have gently rounded corners: 10px for buttons, the drop zone, the rewritten caption, the cell map and photos; 8px for inputs, verdicts, the suggestion list and the proof readout; 12px for the sign-in sheet; 6px for inner items (suggestion rows, the photo thumbnail); 2px for evidence cells; full circles for status dots.

Tag hardware has no radius. Finding tags and the locked tag are clipped polygons with the two corners at the hole end cut at 45 degrees (0.8rem on finding tags, 1.1rem on the locked tag) and a real punched hole masked through the metal with a thin darker rim. Tape strips have square ends cut on the bias (a 100-degree diagonal at each end), clone across line breaks, and carry a 2px ink-strength underline.

## Components

### Buttons
Confident and tactile; the primary one is a strip of tape.
- **Shape:** gently rounded (10px), min height 3rem, padding 0.85rem 1.2rem, icon 1.1rem with a 0.55rem gap.
- **Primary:** Flagging Pink with Graphite Ink text and the tape-lift shadow. Used for exactly one action per view ("Check a photo", "Download clean photo").
- **Plain:** Graphite Ink with Field Sheet text, for committing actions that are not the leak fix ("Use this caption", "Sign in", "New invite link").
- **Ghost:** transparent with a 1.5px inset Strong Rule stroke that turns Graphite Ink on hover. Secondary and reversible actions.
- **Hover / Focus:** primary rises 1px and brightens to Sunlit pink; plain lightens slightly; focus is the global 2.5px Ink Strength pink outline at 3px offset. Disabled drops to 55% opacity.

### Cards / Containers
- **Corner Style:** 8-12px as listed in Shapes.
- **Background:** Field Sheet on the ground; Sunk Ground for the drop zone.
- **Shadow Strategy:** flat, see Elevation & Depth.
- **Border:** none, except the drop zone's 1.5px dashed Strong Rule.
- **Internal Padding:** 0.8-1.2rem.
- **Verdict:** a small Field Sheet note under the species field; the "hot" variant turns its bold heading Ink Strength pink ("Sensitive here", "Treated as sensitive").

### Inputs / Fields
- **Style:** Field Sheet fill, 1.5px Hairline Rule border, 8px radius, padding 0.65rem 0.75rem, with an uppercase Label above and a 0.8rem hint below.
- **Focus:** border shifts to Graphite Ink; hover shifts it to Strong Rule.
- **Error:** inline Ink Strength pink text at weight 600, announced with role="alert".
- **Suggestions:** a Field Sheet list with the same border, rows highlight in Weathered Ground; scientific names in italics.

### Navigation
Wordmark left (condensed Archivo 800 at 1.35rem beside a small aluminum-tag-and-tape mark), links right at the Small size, weight 600, no underline. The current page carries a 2px Graphite Ink inset underline. The signed-in email shows in mono Soft Graphite and hides under 640px.

### Caption Stage (signature)
The caption is a transparent textarea laid over a painted copy of the same text, so it edits like plain text while leaking words wear tape. A ruled stage head sits above it: a 2px Graphite Ink rule, the uppercase "Caption" label left and the mono source note right. When flags appear the tapes unroll from the middle out (0.55s, staggered 90ms per tape). Picking a tag dims every other tape to 35% opacity and 40% saturation.

### Aluminum Tag (signature)
One button per flag: the stamped mono word with its severity bar, a sentence saying why it leaks, and a mono facts line (source, kind, distance). At rest it hangs straight; on hover it swings 1.5 degrees about its hole; when picked it swings 3 degrees, brightens to Polished Aluminum, dims its siblings to 50%, and a 1.25px Tie Wire is drawn from under the taped word, down the stage's left margin, into the tag's hole.

### Locked Tag (signature)
The find page's exact spot lives on a larger aluminum tag. Locked, it shows a lock icon and who may read it; unlocked, it shows the coordinates in Stamped Steel mono. Under it, a ghost button runs the "ask the database as a stranger" check and prints the raw response in the Graphite Ink proof readout, with keys highlighted in Sunlit pink.

### Cell Map
An SVG of the public 0.2 degree square on a Field Sheet frame: Weathered Ground fill, a 1.5px ink border, quarter grid lines in Hairline Rule, place dots in Strong Rule, caption-named places as pink pins with ink outlines and condensed labels haloed in ground colour, corner coordinates in Martian Mono. Labels are pushed apart vertically so they never overprint.

### Status and Evidence
Lookup progress is a list of small dots (grey waiting, pulsing Soft Graphite running, Survey Green done, Ink Strength pink failed) each followed by words, never the dot alone. The evidence chart is a row of 0.7rem squares per photo, pink for "leads to the spot", Hairline Rule otherwise, with a mono count on the right.

### Icons
One stroke family: 1.6px round-capped strokes on a 24 grid, inline SVG in currentColor.

### Share Cards (signature, up4)
Drawn on a canvas from the public half only, in three styles and three sizes (forum 1200 × 900, chat 1080 × 1350, square 1080 × 1080). No pink on a card: the cards carry the find, not the tool.
- **Photo:** the picture edge to edge, a graphite scrim measured to the text block, the name in condensed Archivo 800 in Field Sheet, the Latin name in Newsreader italic, the clean caption in Archivo 500, a mono foot (credit, the public square's edges and size) and the wordmark.
- **Fog map:** the picture on one side (left on forum, top otherwise), the text column on Weathered Ground, and the fog map: OpenStreetMap tiles around the square (desaturated as on the site), everything outside the square under a ground-coloured fog, the square in a 2px ink rule, "Somewhere in this square" with its edges and size in mono. The tiles depend only on the square.
- **Field journal:** a field-paper page (oklch(0.955 0.008 115)) with faint ruled lines, a 2px ink rule under the running head (journal title left; entry number and date in mono right). The photo is mounted on a Field Sheet border; the name in Newsreader 600, the Latin name in its italic, the caption in Newsreader 400, every line set on a rule; the fog map mounted small beside it.
Exported PNGs keep only IHDR, PLTE, tRNS, IDAT and IEND.

### Card Studio
The card at its true aspect on a Sunk Ground well, beside a rail: Style and Size as chips (1.5px Strong Rule stroke; the chosen one Graphite Ink with Field Sheet text), Download PNG (plain), Share… and Copy image (ghost), one fine line on what the card holds. It opens with a 2px ink rule like the other working areas.

### Field Journal Page
A display headline (the journal's title), a lede with the count in mono, then one entry per find separated by hairline rules (the first by a 2px ink rule): photo and text side by side (alternating sides on wide screens, stacked under 860px), mono "No. 01 · date", the name in Newsreader 600, the caption in Newsreader, a small tile map of the square with the exact point only for members and the keeper. The keeper's panel (name and address; journal invites) follows the entries.

## Do's and Don'ts

### Do:
- **Do** keep Flagging Pink for leaks and the one action that fixes them (the Flagging Tape Rule).
- **Do** set every distance, coordinate, count and file name in Martian Mono with tabular figures and a unit.
- **Do** pair every colour signal with a second one: solid vs dashed tape, solid vs outlined bar, words like "(worth a look)", a word after every status dot.
- **Do** draw structure with rules inset to the gutter: 2px Graphite Ink for working areas, 1px Hairline Rule between explainer sections.
- **Do** put stamped data on aluminum tags with clipped corners and a punched hole, and connect a picked tag to its source with the tie wire.
- **Do** dim the unpicked when one finding is picked (tapes to 35%, tags to 50%) so a selection isolates its evidence.
- **Do** keep motion on the ease-out curve (cubic-bezier(0.16, 1, 0.3, 1)) at 0.2-0.55s, and honour prefers-reduced-motion.

### Don't:
- **Don't** add a second accent hue, or use pink for headings, icons, borders at rest or decoration.
- **Don't** round the tags or tape; the metal and the tape are cut, not moulded.
- **Don't** give cards, tags or panels drop shadows; only the primary button and the sign-in sheet lift.
- **Don't** set running text in the condensed display widths, or headings in the caption width.
- **Don't** use a shield icon, a split hero or a row of three feature cards.
