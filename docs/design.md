# Design system

GAB is a terminal for an investigation: a black control surface where the data is the only thing allowed to carry colour. The chrome copies the Factory style exactly (Obsidian canvas, Geist at weight 400 with negative tracking, Geist Mono uppercase labels, square corners, 1px hairlines, a faint grid on the About page, no shadows). The graph, the map, the detail panels and the animated report extend that style; they never bring a style of their own.

## Principles

1. **The canvas is black, the figure is bright.** Every screen sits on `background`. The only bright object is the selection (`ring`) or one `figure` card. Depth comes from contrast and spacing, never from blur, glow or shadow.
2. **Colour is data, never chrome.** Buttons, tabs, headers and panel edges are neutral. Hue appears only on entity glyphs, relation lines, data states and the one highlighted series of a chart.
3. **Shape before hue.** Every entity type has a glyph shape and every relation family has a dash pattern. A reader who sees no colour still reads the type and the family.
4. **Filled is evidence, hollow is machine.** A promoted fact is a filled glyph. A candidate is the same glyph, hollow, with the word CANDIDATE. This is the one state rule on every surface.
5. **Two voices.** Geist says what a thing is. Geist Mono uppercase says that you look at an instrument: eyebrows, column heads, status tags, units.
6. **Still and precise.** State changes take 150 to 200ms. The report animates step by step, not with scroll effects.

## Content

- Voice: factual, short, attributed. State the finding, then the source and the date. "43% of the fleet changed insurer within six months of designation. Source: GAB graph, counted 2025-10-01."
- Sentence case for every title, button and label in Geist. UPPERCASE only in Geist Mono `caption`.
- No emoji, no exclamation marks, no "Welcome", no friendly empty-state illustration. An empty state says what is missing and the one action that fills it.
- Numbers: tabular figures in `data`; thousands with a comma; dates ISO (`2024-06-24`); coordinates `60.12 N · 27.48 E`.
- A name or a value wraps; it is never cut with an ellipsis.

## Colour

Two themes: **Obsidian** (dark, the Factory original, the default) and **Bone** (light, for print and daylight reading). Bone is not an inversion: every value is measured on its own ground.

| Role | Token | Use |
| --- | --- | --- |
| Ground | `background` | Every page and report section. |
| Raised chrome | `surface` | Rail, detail panel, popover, legend. One level only. |
| Filled action | `surface-secondary` | Secondary button, hovered or selected row. |
| Bright figure | `figure`, `on-figure` | The one key card per screen or chapter. |
| Text | `foreground`, `muted-foreground`, `label` | Names and values; prose and secondary values; mono labels. |
| Lines | `divider`, `border`, `input` | Row hairlines; panel and card outlines; control edges (3:1). |
| Action | `primary`, `primary-foreground` | The one committing button. Neutral. |
| Focus and selection | `ring` | 2px solid, 2px offset; the selection ring on canvases. |
| Live, unverified | `signal`, `candidate` | Candidate data, live pulse, active step, highlighted series. |
| Gain | `positive`, `added` | Added fact, rise in evidence. |
| Stop | `dissent`, `destructive` | Agent disagreement, destructive control (text and edge only). |

- Keep the raw Factory palette (`obsidian-canvas` … `metric-green`) behind the semantic tokens; components read the semantic names.
- Never fill a button, a card or a large area with `signal`, `positive` or an entity hue.
- `signal` and `dissent` are both warm: they differ in lightness (5.7:1 and 8.6:1 on Obsidian) and `dissent` always carries a `!`.

### Data colours

- Entity types: `entity-vessel`, `entity-port`, `entity-facility`, `entity-company`, `entity-bank`, `entity-person`, `entity-state-body`, `entity-legal-act`, `entity-military-unit`, `entity-event`, `entity-unknown`. Each reads at 8:1 or more on Obsidian and 4.5:1 or more on Bone. Shapes in `EntityGlyph` below.
- Relation families: `relation-ownership` (neutral, solid), `relation-designation` (signal, long dash), `relation-operation` (green, short dash), `relation-transfer` (blue, dash-dot), `relation-other` (grey, dotted). Patterns in `RelationLine` below.
- `entity-event` and `relation-designation` share `signal` on purpose: a claim and a sanction are the two things the reader must notice.
- Charts: `chart-neutral` for context, one highlight in `signal` or `positive`, `chart-grid` and `chart-axis` for the frame.
- Map: `map-water`, `map-land`, `map-boundary`, `map-label`. The basemap stays monochrome so markers carry the colour.
- Sigma and MapLibre read colour strings, not CSS variables: resolve the tokens to hex with `getComputedStyle` on every theme change and repaint without moving the camera.

## Type

- Families: `sans` (Geist) and `mono` (Geist Mono), from Google Fonts. Weight 400 for everything; 500 only in `body-sm-strong`. Never 600 or bold.
- Report scale: `display` 72px (the cover only), `heading-lg` 44px (chapter), `heading` 36px (step title, metric value), `body` 16px (prose, 64ch).
- Interface scale: `heading-sm` 24px (entity name in a panel), `body-sm` 14px (rows, buttons, links).
- Instrument: `caption` 12px mono UPPERCASE; `data` 12px mono for identifiers, coordinates, dates and counts; `data-lg` 14px mono for a key identifier.
- Tracking tightens with size: -2.88px at 72px, -1.1px at 44px, -1.12px at 36px, -0.24px at 12px mono. Line height never above 1.5.
- No serif, no display face, no third family.

## Space, shape, layout

- 8px base: `spacing-8` … `spacing-120`. Working screens add `spacing-4` and `spacing-12` for dense rows.
- Radii: every radius token holds `0px`. The names stay so that a shadcn class still emits a rule. Nothing is rounded.
- Shadows: `shadow-none` everywhere; `shadow-hairline` only for a popover over a canvas.
- App layout: `SiteHeader` (56px) on top; `FilterRail` (296px) left; the canvas in the middle at full bleed; `DetailPanel` (400px) right. No sidebar menu, no nested cards.
- Report layout: `page-max-width` 1200px, `ReportSection` grid 5/7, steps 80px apart, chapters 96px apart.

## Motion

- Interface: 150ms, `cubic-bezier(0.4, 0, 0.2, 1)`, on colour, background, border and stroke together. No scale, no spring, no bounce.
- Asciify marks (the loading mark and the 404 numerals): characters on the GPU, inked from `--ascii-ink` and its four state names, with the words in HTML. They hold still under reduced motion. No other surface uses them.
- Canvas focus: when the selection changes, non-neighbours fade to 30% in 200ms.
- Report: a step change re-states the figure in 200ms; one entrance per figure (bar growth or line draw) in 600ms. No parallax, no scroll-scrubbed zoom, no word-by-word text.
- `prefers-reduced-motion`: show the final state at once.

## Iconography

- Entity glyphs (`EntityGlyph`) are the main icon set: 14px geometric shapes centred on 0,0, filled or hollow.
- The military unit uses the NATO hostile diamond, with echelon and domain marks from APP-6.
- Interface icons: 14px line icons, 1.25px stroke, `currentColor`. An icon is never the only label of a destructive or unclear action.
- No logo file exists: the wordmark is `GAB` in `caption` style. No emoji, no illustration, no avatar.

## Do not

- No gradient but the faint grid of the About page; no glass, blur, glow or drop shadow.
- No blue-purple accent, no coloured left-border card, no rounded pill card, no stat cards with invented numbers.
- No hue in the chrome, no second highlight colour in a chart, no colour as the only mark of a state.
- No card inside a card, no panel inside a panel.
- No component with its own palette: the graph, the map and the report charts read the same tokens as the panels.

## Components

The code of each mark is in `src/shared/entity-glyph.tsx`, `src/shared/relation-line.tsx` and `src/features/graph/glyphs.ts`.

### Button

A flat control with square corners that commits an action; the fill is always neutral, never a data colour.

#### Variants
- `gab-btn--primary`: `primary` fill, `primary-foreground` text. One per surface, for the step that commits (promote, save, export).
- `gab-btn--secondary`: `surface-secondary` fill (Factory dark filled button, #1f1d1c). Every other action.
- `gab-btn--destructive`: transparent, `destructive` text and 1px inset edge. Never a red fill.
- `gab-btn--icon`: square, 32px. Give it an `aria-label`. Never the only label of a destructive action.

#### Rules
- Height `control-height` (32px), padding 0 14px, `body-sm` text at weight 400.
- Never fill a button with `signal`, `positive` or an entity hue. Colour is data, not chrome.
- A shortcut hint sits inside the button as `gab-kbd`.
- Transitions: 150ms, `cubic-bezier(0.4, 0, 0.2, 1)`, colour only. No scale, no shadow.
- Focus: 2px solid `ring`, 2px offset.

### DetailPanel

The right-hand panel that explains one selected entity: who it is, what is proven, how it connects and where each fact comes from.

#### Structure, top to bottom
1. Header: `caption` eyebrow (glyph, type, main identifier), the name in `heading-sm`, then status tags (`gab-tag--figure` for the one key fact, `--candidate` for machine facts).
2. Identity: a two-column list. Key in `caption` style and `label`, value in `body-sm`; dates, counts and identifiers in `data`.
3. Relations: rows grouped by family, each with the `RelationLine` sample, the target glyph, the name and a short qualifier on the right.
4. Sources: a `GhostLink` per document, with domain and date in `data` `muted-foreground`.
5. Footer: one `primary` action, the rest `secondary`.

#### Rules
- Width `panel-width` (400px), `surface` fill, 1px `border` on the side that faces the canvas. Square corners.
- Sections are separated by `divider` hairlines and a `caption` title. No card inside the panel.
- A name or a value wraps; it is never cut with an ellipsis.
- Every fact row can show its source on hover or focus; a candidate fact shows the hollow glyph and the dashed tag.

### EntityGlyph

The mark of one entity type: a geometric shape AND a hue, the same on the graph, the map, the rail, the panel and the report.

| Type | Shape | Hue token |
| --- | --- | --- |
| Vessel | triangle | `entity-vessel` |
| Port | notched square | `entity-port` |
| Facility | square | `entity-facility` |
| Company | circle | `entity-company` |
| Bank | portico | `entity-bank` |
| Person | hexagon | `entity-person` |
| State body | pentagon | `entity-state-body` |
| Legal act | folded sheet | `entity-legal-act` |
| Military unit | NATO hostile diamond | `entity-military-unit` |
| Event | four-point burst | `entity-event` (= `signal`) |
| Unknown | dashed circle | `entity-unknown` |

#### Rules
- The shape carries the type; the hue confirms it. A reader who cannot see the hue still reads the type.
- Filled = promoted evidence. Hollow with a 1.5px edge = candidate. Never a third state by colour alone.
- Size `glyph-size` (14px) in lists. On a canvas the size follows the degree of the node (8px to 28px).
- Entity hues never enter the chrome: no button, tab, heading or panel edge in an entity hue.
- The consumer provides the type key; the glyph paths are in `src/shared/entity-glyph.tsx` (14px box centred on 0,0).
- A Sigma or MapLibre canvas cannot read a CSS variable: resolve the token to hex once per theme change.

### FigureCard

The one bright card on the dark ground: `figure` fill (Bone on Obsidian, inverted in the light theme) that holds the single finding a screen or a chapter is about.

- `radius-lg`, 24px padding, no shadow, no border.
- Eyebrow `caption` in `on-figure`; the finding in `heading` (36px); a `data` source line; at most one button, `on-figure` fill with `figure` text.
- One per screen or report chapter. Two figure cards side by side cancel each other.
- Never put an entity hue or `signal` as a fill here; the pulse dot is the only chromatic mark.

### FilterRail

The left rail that narrows the graph and the map: search, then one row per entity type and per relation family, each with its mark and its count.

- Width `rail-width` (296px), `surface` fill, 1px `border` on the canvas side.
- Section head: `caption` title left, `caption` total right.
- Row: `row-height` 32px, toggle, glyph or line sample, label in `body-sm`, count in `data` right aligned (`gab-count`).
- An off row keeps its mark at full colour and greys only the text (`aria-disabled`), so the reader still sees what they hid.
- Hover and selection: `surface-secondary` fill; the selected row adds a 2px `ring` bar on its left edge (inset, not a coloured border card).
- The same row component serves the map layers and the graph filters. One rail, two canvases.

### GhostLink

A typographic link: `foreground` text on a 1px `border` underline that turns `foreground` on hover; no fill ever appears.

- Use for "read more", a source, a legal act, a jump to the graph or the map.
- Radius `radius-0`. An arrow `→` marks a link that leaves the current view.
- Inside report prose, the link keeps `body` size and the same underline.

### GraphCanvas

The network view: entity glyphs joined by relation lines on the plain `background`, where the selection is the only bright object.

#### Layers, bottom to top
1. Ground: `background`. No grid, no gradient, no vignette.
2. Edges: `RelationLine` styles. 1px at rest, 2px when the edge touches the selection.
3. Nodes: `EntityGlyph` shapes, filled (evidence) or hollow (candidate). Size from the degree, 8px to 28px.
4. Selection: a 2px `ring` circle, 6px outside the node. Never a glow, never a halo of colour.
5. Labels: Geist 12px `muted-foreground`; the selected node 14px `foreground`. Labels show for the selection and its one-hop neighbours only.
6. Chrome over the canvas: a `caption` status bar (top left), the legend (bottom left, `surface` with 1px `border`), zoom buttons (bottom right).

#### Focus rule
- Selection and one-hop neighbours at full opacity; every other node and edge at 30% (edges 25%). Hue never changes on dim.
- Two-hop neighbours may stay at 60% when the reader asks for "2 hops".

#### Legend
- Lists only the types and families present in the view, in the order of `EntityGlyph` and `RelationLine`.
- Counts in `data` style, right aligned.

#### Consumer provides
Nodes (`id`, `type`, `label`, `degree`, `status`), edges (`source`, `target`, `family`), the selection. Sigma reads hex: resolve the tokens per theme with `getComputedStyle` and repaint on theme change, keeping camera and selection.

### HoverCard

A small popover that names what the pointer is over, on the graph and the map, with three facts at most.

- `surface` fill, 1px `border`, `radius-sm`, `shadow-hairline`. Width 280px.
- Head: `caption` eyebrow with the glyph, type and main identifier; the name in `body-sm`.
- Up to two rows: key in `muted-foreground`, value in `data`.
- Opens after 120ms of hover, closes at once. A click opens the `DetailPanel`, not a bigger card.

### MapCanvas

The geographic view: a quiet monochrome basemap that lets entity glyphs, tracks and transfers carry all the colour.

#### Basemap
- Water `map-water`, land `map-land`, coast and borders `map-boundary` at 1px (disputed or internal borders dashed 3 3).
- Place names Geist 12px `map-label`; sea names `caption` style with 2px tracking. No road layer, no relief shading, no satellite tint by default.
- Imagery (Sentinel-2) is an opt-in layer, shown in greyscale at 60% so markers keep their contrast.

#### Marks
- Points: `EntityGlyph` shapes, 12px to 18px, with a `map-water` halo of 2px where they sit on land edges.
- Military unit: the NATO hostile diamond with its echelon and domain marks in `entity-military-unit`.
- Vessel tracks: 1.5px `entity-vessel` at 60%; the last known position is the glyph.
- Ship-to-ship transfer: a `RelationLine` transfer stroke between the two vessels.
- Event: the burst glyph with one thin `signal` ring. The ring does not animate on the working map; the report may animate it once.
- Selection: 2px `ring` circle, as on the graph.

#### Chrome
- Layer chips top left: 28px, `surface` when on, transparent when off, with the glyph and a count.
- Scale bar bottom left (`caption`), cursor coordinates bottom right (`data`).

#### Consumer provides
Features with `type`, `status`, geometry; the selection; the visible layers. MapLibre reads colour strings: resolve the tokens per theme.

### MetricTile

One number with its label and a 40px sparkline, set in a row of tiles split by hairlines; the Factory dashboard tile.

- No fill. 1px `divider` between tiles, 20px padding.
- Label: `caption`, `label`. Value: `heading` (36px, weight 400, -1.12px). Unit: `caption` after the value.
- Sparkline: 1px stroke. `signal` for the series the text is about, `positive` for a gain in evidence, `chart-neutral` for context.
- Every number states its date and source in the text next to it or in the chart note. No filler stats.

### RelationLine

The stroke of one relation family: a dash pattern AND a hue, the same on the graph, the map (flows, transfers) and the legends.

| Family | Pattern | Hue token |
| --- | --- | --- |
| Ownership | solid | `relation-ownership` (neutral: the structure) |
| Designation | 12 5 | `relation-designation` (signal: the sanction) |
| Operation | 5 4 | `relation-operation` |
| Ship-to-ship transfer | 12 4 2 4 | `relation-transfer` |
| Other | 2 5 | `relation-other` |

- The dash pattern carries the family alone where hues are hard to tell apart.
- Width 1px at rest, 2px when the edge touches the selection. Arrow heads 6px, same colour.
- A dimmed edge drops to 25% opacity. Never a second colour for "dimmed".

### ReportChart

A report figure where everything is `chart-neutral` except the one series the sentence is about, which takes `signal`.

#### Rules
- Caption above: `caption` figure number and title, then one `body` sentence in `muted-foreground` that states the finding.
- Gridlines `chart-grid` 1px, horizontal only. Axis labels `data` style in `chart-axis`. No chart border, no background box.
- One highlight colour per chart: `signal` (or `positive` for a gain in evidence). Categories by entity type take the `entity-*` tokens and the legend repeats their glyphs.
- Annotations: a 1px `foreground` leader and a `caption` label. Never a coloured callout box.
- Source line below in `data` `muted-foreground`, with the date the data was counted.
- Bar and line marks are flat: no rounded bar tops, no gradient, no shadow.

#### Motion in the report
- A chart enters once when its step becomes active: bars grow from the baseline or the line draws, 600ms, `cubic-bezier(0.4, 0, 0.2, 1)`, 40ms stagger at most.
- Under `prefers-reduced-motion` the final state shows at once.

### ReportSection

One step of the animated report: a text column on the left and a sticky figure on the right that changes when the step becomes active.

#### Layout
- Grid 5/7 inside `page-max-width`, 56px gap. Steps are 80px apart (`spacing-80`), chapters 96px (`spacing-96`).
- Text column: `caption` eyebrow with chapter and step (`Step 03 / 06`), title in `heading-lg`, prose in `body` `muted-foreground` at 64ch, key words in `foreground` (weight 400, never bold), a step meter (2px bars, active ones `signal`), a `GhostLink` to the live graph or map.
- Figure: a frame with `radius-2xl` and a 1px `divider`, or a `FigureCard` for one key number. Inside it the figure reuses `GraphCanvas`, `MapCanvas` or `ReportChart` marks; never a separate chart style.
- The report cover alone uses `display` (72px).

#### Motion
- Scroll moves between steps; it does not drive continuous effects. No parallax, no scroll-scrubbed zoom, no spring.
- On step enter: the figure changes state in 200ms (`cubic-bezier(0.4, 0, 0.2, 1)`), new marks fade in, highlighted marks switch to full opacity, the rest drops to 30%, exactly as the focus rule of the graph.
- One entrance per figure at most (bar growth or line draw, 600ms). Text does not animate word by word.
- `prefers-reduced-motion`: every step shows its final state, no transition.

#### Consumer provides
The step list (`id`, eyebrow, title, prose, figure state), the figure component, the link target.

### SiteHeader

The single top bar of every screen: wordmark, the views, search and the live state; no sidebar menu, no mega menu.

- Height `header-height` (56px), transparent on `background`, `divider` hairline below.
- Wordmark: `GAB` in `caption` style, `foreground`, 1.2px tracking. No logo file exists yet: the wordmark is plain type.
- Views: `body-sm` links, `muted-foreground`; the current view `foreground` on `surface-secondary`, `radius-sm`.
- Search field on the right with the `/` hint. A live pulse shows when extractions run.

### StatusTag

A 20px mono uppercase tag that states the status of a fact, with an optional 6px pulse for a live state.

| Variant | Token | Mark | When |
| --- | --- | --- | --- |
| default | `label` on `border` | none | promoted evidence: the normal state carries no hue |
| `--candidate` | `candidate` dashed edge | the word CANDIDATE | machine layer, not promoted |
| `--added` | `added` | `+` | an addition on the review surface |
| `--dissent` | `dissent` | `!` | agents disagree |
| `--figure` | `figure` fill, `on-figure` text | none | the one fact the screen is about (SANCTIONED) |

- A hue is never the only mark: each status also has a word or a sign.
- The pulse (`gab-pulse`) sits before a `caption` label. It does not animate on working screens.
