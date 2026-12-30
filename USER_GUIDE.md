# Novalude Studio — User Interface Guide & Handbook

Welcome to the **Novalude Studio User Interface Handbook** (formerly *Chronicle Studio*). Novalude — from *nova* + *prelude*, "a new opening" — is a unified, local-first authoring, worldbuilding, and publishing suite for novelists, storytellers, and long-form prose writers, with optional editorial AI tools.

This handbook details how to navigate the studio, customize your writing environment, switch between **Studio**, **Minimalist**, and **Typewriter Zen** modes, construct multi-strand narrative timelines, analyze cast heatmaps, and produce publication-ready books.

---

## Table of Contents
1. [Chapter 1: Getting Started](#chapter-1-getting-started)
2. [Chapter 2: The Studio Interface & Navigation](#chapter-2-the-studio-interface--navigation)
3. [Chapter 3: Distraction-Free Modes: Studio, Minimalist & Typewriter Zen](#chapter-3-distraction-free-modes-studio-minimalist--typewriter-zen)
4. [Chapter 4: Settings, Themes & Workspace Customization](#chapter-4-settings-themes--workspace-customization)
5. [Chapter 5: Visual Narrative Timeline Studio](#chapter-5-visual-narrative-timeline-studio)
6. [Chapter 6: Presence Grid](#chapter-6-presence-grid)
7. [Chapter 7: Worldbuilding Codex (Characters & Locations)](#chapter-7-worldbuilding-codex-characters--locations)
8. [Chapter 8: Reading Mode, Offline Neural TTS & Book Cover Designer](#chapter-8-reading-mode-offline-neural-tts--book-cover-designer)
9. [Chapter 9: Publication & Multi-Format Export Hub](#chapter-9-publication--multi-format-export-hub)
10. [Chapter 10: Keyboard Shortcuts & Power-User Workflows](#chapter-10-keyboard-shortcuts--power-user-workflows)
11. [Chapter 11: Optional Editorial Desk](#chapter-11-optional-editorial-desk)
12. [Chapter 12: Musical Studio Foundation](#chapter-12-musical-studio-foundation)

---

## Chapter 1: Getting Started

### Local-First Architecture & Optional AI
* **Zero Telemetry**: Novalude collects no metrics, has no trackers, and maintains no remote database.
* **Optional AI, Disabled by Default**: Deterministic editorial tools require no model. Semantic search and the local ghostwriter each require their own explicit feature and model opt-ins. Threads uses deterministic lexical signals, not a generative language-model review.
* **Local by Default, Optional Cloud Providers**: **Settings → AI** lets you choose local ONNX, Google Gemini, OpenRouter, or a custom OpenAI-compatible endpoint for the ghostwriter. Cloud generation requires per-provider consent and exact destination/body acknowledgment for every request. Semantic search and deterministic analysis remain on-device. API keys and derived data stay in local browser storage rather than project files, WebDAV sync, or publication exports.
* **No Cloud Lock-in**: Your work is saved in the open `.chronicle` format (a standard ZIP archive containing plain JSON and raw XHTML).
* **Optional Private Sync**: Sync directly to your own self-hosted WebDAV server (Nextcloud, ownCloud, Fastmail) with end-to-end credential storage.

### Creating or Loading Manuscripts
1. **Starting with the Sample Manuscript**:
   When launching Novalude, click **"Open Sample Project"** on the welcome dialog to load a complete pre-configured edition of *Alice's Adventures in Wonderland*, populated with chapters, character profiles, narrative timeline beats, and cast heatmaps.
2. **New Blank Book**:
   Click **"New Project"** to initialize a clean manuscript structure with an initial chapter.
3. **Importing Existing Books**:
   Drag and drop any standard `.epub` or `.chronicle` file anywhere into the studio window, or press `Ctrl+O` to open the file browser.

---

## Chapter 2: The Studio Interface & Navigation

![Novalude Studio Interface](docs/assets/guide/01-studio-mode.png)
*Figure 2.1: The default Studio Mode workspace featuring the Top View Switcher tabs, Chapter Binder on the left, WYSIWYG writing canvas in the center, and live session word telemetry at the bottom.*

The workspace is organized into four main areas:

### 1. Top Navigation Bar & 3 Core Workspaces
Novalude consolidates the authoring journey into **3 Primary Workspaces**, each paired with a dedicated contextual sub-navigation bar:

* **`✍️ Write` (Creative Authoring Workspace)**:
  * **Editor**: Manuscript drafting with the WYSIWYG rich text canvas, HTML source editor, and chapter binder.
  * **Reader**: Distraction-free reader view for proofreading flow, pagination, and offline Kokoro neural TTS playback.
  * **Inspector**: Deep EPUB package validator, manifest explorer, and spine hierarchy inspector.
* **`🗺️ Knowledge Base` (Worldbuilding & Narrative Intelligence)**:
  * **Timeline**: Multi-strand chronological and manuscript-order narrative timeline plotting.
  * **Musical**: Optional acts, existing chapters as scenes, and linked musical numbers.
  * **Presence Grid**: Chapter-by-chapter character presence density matrix and dialogue heatmaps.
  * **Characters**: Character dossiers, psychological traits, archetypes, and relationship maps.
  * **Locations**: Location Codex for world geography, sensory atmosphere notes, and scene settings.
* **`📚 Publish` (Production & Packaging)**:
  * **Cover Studio**: Built-in graphic vector book cover designer with typography presets.
  * **Styles & CSS**: Direct CSS stylesheet editor for custom EPUB and reader typography.
  * **Table of Contents**: Hierarchical TOC manager with chapter nesting and re-ordering.
  * **Metadata**: Dublin Core publication attributes (Title, Author, ISBN, Publisher, Series, Description).
  * **Assets**: Media gallery for embedded illustrations, font files, and cover artwork.
  * **Export Hub**: Quick one-click trigger for Word (Shunn DOCX), Vector PDF, EPUB, Markdown, and plain text exports.

### 2. The Chapter Binder Sidebar
* **Organize Scenes**: Reorder chapters by dragging and dropping them vertically in the binder list.
* **Add Chapters**: Click the `+` button in the binder header to create a new scene.
* **Chapter Word Counts**: Each chapter card displays live word count statistics.
* **Quick Toggle**: Press `Ctrl+\` to collapse or expand the chapter binder.

### 3. WYSIWYG Manuscript Canvas
* Clean, distraction-free rich-text editing with customizable margins, typography, and line spacing.
* Select any passage to attach dual-view author notes and review comments.

### 4. Bottom Status Bar
* Live session velocity telemetry (`+X words today`).
* Active chapter word count and total manuscript progress.
* Estimated reading time and selected text metrics.

---

## Chapter 3: Distraction-Free Modes: Studio, Minimalist & Typewriter Zen

Writing requires different mental states depending on whether you are structuring scenes, reviewing comments, or drafting prose in deep flow. Novalude provides three calibrated focus tiers:

| Mode | Shortcut | Best For | Key Features |
| :--- | :--- | :--- | :--- |
| **Studio Mode** | Default | Structuring, Outlining, Codex | Full multi-pane workspace with binder, toolbars, and status telemetry |
| **Minimalist Mode** | `Alt+M` | Drafting with quick tab access | Conceals sidebars and status bars; keeps view switching one click away |
| **Typewriter Zen Mode** | `Alt+Z` (Exit with `Esc`) | Deep-work flow state writing | Zero window chrome, eye-level typewriter scroll, 35% focus dimming, Ghost HUD |

### Minimalist Mode (`Alt+M`)
Conceals the chapter binder, secondary toolbars, and status bar, presenting an expansive manuscript canvas while preserving top view switching tabs.

![Minimalist Mode](docs/assets/guide/02-minimalist-mode.png)
*Figure 3.1: Minimalist Mode active with hidden toolbars, distraction-free canvas, and an unobtrusive Exit Minimalist button.*

### Typewriter Zen Mode (`Alt+Z`)
Zen Mode is Novalude's ultimate deep-work environment. It completely unmounts all window borders, headers, toolbars, and menus for a 100% distraction-free writing flow.

![Typewriter Zen Mode](docs/assets/guide/03-zen-mode.png)
*Figure 3.2: Zen Mode active. Pure zero UI while typing, centered typewriter eye-level lock, and surrounding paragraph dimming.*

#### The 4 Core Zen Mechanics:
1. **Typewriter Scrolling**:
   Keeps the active typing line vertically centered on screen at natural eye level. As you write, text scrolls upwards underneath your cursor, preventing neck and back strain.
2. **Paragraph Focus Dimming**:
   Spotlights your active thought by illuminating the cursor's paragraph at 100% opacity while softly fading all surrounding paragraphs to 35% opacity.
3. **The Ghost HUD (Zero UI)**:
   Pure zero UI while writing. The moment you move your mouse, a faint, frosted-glass capsule appears showing your session word count (`+X words today`), active chapter, and an interactive chapter navigator to change scenes without leaving Zen mode.
4. **Hide Comments & Highlights**:
   Conceals margin comment cards and highlighted spans so editorial review notes do not disrupt drafting momentum.

> **Tip: Auto-Switch on Typing**  
> In `Settings > Appearance`, enable **"Switch to Zen Mode on typing"**. Novalude will automatically transition into Zen mode the moment you begin typing in the manuscript, and return to Studio mode when you press `Esc`.

---

## Chapter 4: Settings, Themes & Workspace Customization

Press `Ctrl+,` or click the gear icon in the header to open the expanded Settings dialog.

![Settings Appearance Tab](docs/assets/guide/04-settings-appearance.png)
*Figure 4.1: The Appearance Settings section with workspace mode options, Zen mechanics toggles, and shortcut references.*

### Decoupled UI Themes vs. Manuscript Canvas Paper Tones
Novalude decouples your studio application chrome theme from your writing canvas paper tone:

![Settings Themes Tab](docs/assets/guide/05-settings-themes.png)
*Figure 4.2: The Themes Settings section featuring live UI theme previews and manuscript paper tone presets.*

* **Application UI Themes**:
  * **Classic Dark (Default)**: Nocturnal sanctuary aesthetic with warm candlelight gold accents.
  * **Classic Light**: Crisp literary alabaster and clean manuscript aesthetic with rich cognac gold accents.
  * **ModernX Dark**: Deep obsidian graphite with violet neon accents.
  * **ModernX Light**: Crisp porcelain and slate surfaces with vibrant violet accents.
  * **Glass Dark**: Cinematic frosted glass with specular highlights and luminous cyan accents.
  * **Glass Light**: Translucent pearlescent glassmorphism with luminous azure glow.
* **Manuscript Canvas Paper Tones**:
  * **Light**: Crisp warm white book paper with dark charcoal typography.
  * **Sepia**: Warm antique cream paper with soft amber-sepia text.
  * **Dark**: Muted charcoal backdrop with gentle off-white text.
  * **Obsidian**: True pitch-black canvas with clean high-contrast lettering.

### Automatic First Save for New Manuscripts (Desktop)
Every explicit **New Book** action first opens **Create New Manuscript**. Enter the manuscript name, then choose whether to save immediately. On desktop, **Default location** uses the configured folder; **Another location** selects a one-time folder for this manuscript without changing Settings. Turn off **Save immediately** to keep the new manuscript unsaved. The browser asks for the name but always requires manual **Save**.

Confirmed desktop manuscripts can immediately receive their first `.chronicle` file. This applies only to new blank manuscripts: imports and existing manuscripts keep their current behavior. Closing the last open manuscript returns to the welcome screen instead of silently creating an unnamed replacement.

Open **Settings → Editor → Automatic first save for new manuscripts** to configure:

* **Enabled**: On by default in the desktop app; the browser version always requires manual **Save**.
* **Manuscript folder**: Leave empty for the native `Documents\Chronicle` directory, or enter/browse to an absolute custom directory.
* **Filename pattern**: The default is `{title}-{date}-{time}-{unique}`. Available tokens are `{title}` (sanitized manuscript title), `{date}` (`YYYY-MM-DD`), `{time}` (`HH-MM`), and `{unique}` (a random unique suffix). If you omit `{unique}`, Novalude appends a unique suffix automatically. The `.chronicle` extension is added exactly once.

Novalude checks the destination before writing and uses an exclusive create operation, so two manuscripts with the same title receive different files and an existing file is never overwritten. If the first save fails, the new manuscript remains open and marked as unsaved; use **Save** to choose another location after correcting the folder or permissions.

### Private WebDAV Cloud Storage
Configure automatic synchronization to your own self-hosted Nextcloud, ownCloud, Fastmail, or custom WebDAV server with zero monthly cloud fees and end-to-end credential privacy.

---

## Chapter 5: Visual Narrative Timeline Studio

Click the **"Timeline"** tab to open the multi-strand narrative plotting matrix.

![Timeline Studio](docs/assets/guide/06-timeline-studio.png)
*Figure 5.1: Timeline Studio displaying narrative segments (Day 1, Day 2), parallel track lanes, and character-linked event cards.*

### How to Create & Manage Narrative Timelines:
1. **Create Narrative Segments**:
   Click **"+ New Segment"** to establish narrative containers (e.g., *Act I: The Rabbit Hole*, *Day 2: The Queen's Realm*). Each segment defines a temporal container with its own timescale (hours, days, months) and zero-hour calibration.
2. **Add Plot Events**:
   Click **"+ Add Event"** to place a story beat card on the canvas. Configure start time, duration, track lane (0, 1, 2, ...), title, description, and color palette.
3. **Assign Participating Characters**:
   Tag characters from your Codex who participate in the event. Character tags render with their designated theme colors directly on the timeline card.

![Timeline Event Edit Modal](docs/assets/guide/07-timeline-event-modal.png)
*Figure 5.2: Story Event editing dialog showing title, duration, track lane assignment, narrative description, and linked characters.*

> **Continuity & Collision Prevention**:  
> By distributing parallel plotlines across multiple horizontal lanes, Novalude makes impossible character overlaps instantly visible—such as a character appearing in two distant places at the same time.

---

## Chapter 6: Presence Grid

Click the **"Presence Grid"** tab to inspect character screen-time balance across chapters.

![Presence Grid](docs/assets/guide/08-cast-presence-grid.png)
*Figure 6.1: Presence Grid with chapter columns along the horizontal axis, character profiles along the vertical axis, and density heat nodes.*

### Key Capabilities:
* **Audit Screen Time**: Circular color nodes visually demonstrate where each character appears and how frequently they speak or are mentioned.
* **Identify Missing Character Arcs**: Quickly notice if a major protagonist or villain disappears for multiple consecutive chapters.
* **Display Toggles**: Switch between *Glow* (vibrant heat bubbles), *Counts* (exact in-text mention numbers), and *Dots* (compact presence indicators).
* **Click-to-Inspect Dialogue**: Click any node to read dialogue excerpts and scene snippets, with a one-click button to jump straight into that chapter.
* **Export Matrix**: Click *Export CSV/TSV* to save the matrix to a spreadsheet for editorial analysis.

---

## Chapter 7: Worldbuilding Codex (Characters & Locations)

Click the **"Characters"** or **"Locations"** tab within the Knowledge Base to manage your novel's worldbuilding details.

![Worldbuilding Codex](docs/assets/guide/09-worldbuilding-codex.png)
*Figure 7.1: Character Codex profile drawer displaying archetype, role, physical appearance, psychological traits, and goals checklist.*

* **Character Profiles**:
  * Role (Protagonist, Antagonist, Supporting, Mentor).
  * Archetype, age, occupation, and aliases.
  * Physical appearance description and psychological motivation.
  * Interactive Trait & Goal Checklist that tracks completed character milestones.
* **Sensory Location Dossiers**:
  * Sights, sounds, smells, atmospheric weather, and temperature.
  * Historical lore, societal significance, and environmental hazards.
  * Interactive Landmark Checklist for tracking explored locations.

---

## Chapter 8: Reading Mode, Offline Neural TTS & Book Cover Designer

### 1. Reader Mode (`Read` Tab)
Publication-accurate reading view with customizable column widths (560px to 1080px), adjustable book typefaces, and reading progress indicators.

![Reader Mode](docs/assets/guide/10-read-mode.png)
*Figure 8.1: Reader Mode showing comfortable margins, warm sepia paper tone, and chapter progress indicators.*

### 2. Offline Kokoro Neural Audio Proofreading
Catch clumsy phrasing, dialogue cadence hitches, and typos by listening to your prose read aloud by state-of-the-art Kokoro neural voice models running directly in your browser via WebGPU and WebAssembly. No text is ever transmitted over the network.

### 3. Built-In Graphic Book Cover Designer
Click the **"Cover"** tab to design publication-grade ebook covers directly inside Novalude without external graphics tools.

![Book Cover Designer](docs/assets/guide/11-cover-designer.png)
*Figure 8.2: Built-in Book Cover Designer showing title typography controls, genre emblems, color palettes, and high-resolution export.*

---

## Chapter 9: Publication & Multi-Format Export Hub

Click **"Export Hub"** in the header toolbar to generate bookstore-ready files:

![Export Hub](docs/assets/guide/12-export-hub.png)
*Figure 9.1: The Export Hub dialog with one-click publication targets for PDF, EPUB 3, Shunn DOCX, and Project Backups.*

* **Print PDF Typesetter**: Formatted for physical print-on-demand (6x9, 5.5x8.5, A4, Letter). Features automated mirror margins, running headers, Roman numeral front matter, scaled drop caps, full chapter illustration support (with aspect-ratio preservation and captions), and clean vector data tables (with automatic column width distribution, header repeats across page breaks, and cell borders).
* **Standard EPUB 3**: Verified, reflowable EPUB 3 ebooks passing EpubCheck validation for Amazon Kindle, Apple Books, and Kobo.
* **William Shunn DOCX**: Submission-ready Word document adhering strictly to the industry-standard William Shunn manuscript guidelines required by literary agents and traditional publishers.
* **Novalude Project (`.chronicle`)**: Comprehensive portable ZIP package containing all drafts, codex dossiers, timelines, covers, and author comments.

### Configurable Print PDF Settings & Layout Setup
Clicking **"Print-Ready Vector PDF (.pdf)"** launches the **PDF Book Typesetting & Print Setup** modal. Every setting is automatically saved to your workspace preferences:

1. **Include Cover Page** (`includeCover`):
   Toggle whether your manuscript's graphic book cover (designed in the Cover tab or imported) is rendered as the first page of the printed book.
2. **Automatically Add Chapter Titles** (`includeChapterTitles`):
   When enabled, Novalude automatically typesets standardized chapter headings (e.g., *Chapter 1: Down the Rabbit Hole*) at the head of each chapter page. If your chapter drafts already contain custom stylized titles in the manuscript body, disable this option to prevent duplicate headings.
3. **Include `~ • ~` Decorative Ornament** (`includeOrnament`):
   Controls whether the classic ornamental flourish (`~ • ~`) is displayed beneath chapter titles and at scene break dividers.
4. **Include Publish Date** (`includePubDate`):
   Toggle the display of the publication year and publisher imprint line on the title and copyright front matter page.
5. **Table of Contents Position** (`None` / `Start` / `End`):
   Configure where the manuscript Table of Contents is typeset:
   * **None**: Suppresses TOC generation entirely for short fiction, novellas, or minimal layouts.
   * **Start (Front Matter)**: Inserts the TOC before Chapter 1 with elegant dot leaders (`. . . . .`) and exact Arabic chapter page numbers, calibrated so Chapter 1 begins at Page 1.
   * **End (Back Matter)**: Places the TOC at the end of the manuscript as back matter.
* **Trim Sizes & Book Typefaces**: Choose between 6" × 9" Trade Paperback, 5.5" × 8.5" Digest, A4, or US Letter, with a choice of Times Roman serif or Helvetica sans-serif.
* **Export Actions**: Choose **"Print Preview"** to review page geometry in a native browser print window, or **"Export Vector PDF"** to compile a print-on-demand vector PDF document.

> **Zero-Leakage Export Guarantee**:  
> All author review comments, editorial notes, and temporary highlights are automatically stripped during publication exports, guaranteeing that your published PDF, EPUB, or DOCX files are pristine.

---

## Chapter 10: Keyboard Shortcuts & Power-User Workflows

| Shortcut | Action | Scope |
| :--- | :--- | :--- |
| <kbd>Alt+M</kbd> | Toggle Minimalist Mode (conceals toolbars and status bar) | Global |
| <kbd>Alt+Z</kbd> | Toggle Typewriter Zen Mode (zero UI deep-work immersion) | Global |
| <kbd>Esc</kbd> | Quick Exit from Zen Mode / Close any open modal dialog | Global |
| <kbd>Ctrl+S</kbd> | Save Manuscript & Project Backup (Local / Cloud) | Global |
| <kbd>Ctrl+O</kbd> | Open File / Import EPUB or Novalude Project | Global |
| <kbd>Ctrl+,</kbd> | Open Settings & Preferences Dialog | Global |
| <kbd>Ctrl+\</kbd> | Toggle Chapter Binder Sidebar Visibility | Write View |
| <kbd>Ctrl+B</kbd> | Bold text formatting | Editor |
| <kbd>Ctrl+I</kbd> | Italic text formatting | Editor |
| <kbd>Ctrl+Z</kbd> | Undo text edit | Editor |
| <kbd>Ctrl+Y</kbd> | Redo text edit | Editor |

---

## Chapter 11: Optional Editorial Desk

Open **Editorial desk** from the editor toolbar. The first screen explains the privacy choices. Enabling the deterministic tools does not download a model and does not transmit manuscript text.

### Manuscript Search
* Enter words, names, places, or a natural-language query.
* **Relevance** ranks matching passages; **Manuscript order** sorts matches by chapter and position.
* Every result includes an excerpt and an **Open source** action. Source highlighting is temporary and does not alter chapter HTML.

### Story Check
Run the deterministic rules to review possible eye-color conflicts, shared names or aliases, and overlapping timeline events. Each finding includes its rule version, confidence, and supporting manuscript, codex, or timeline evidence. Dismissing a finding only hides it for the current session; it does not modify the project.

### Threads
Choose **Analyze story threads** to review two conservative, deterministic candidate types: explicit promise/setup language without a later matching payoff, and codex characters with a configurable number of consecutive narrative chapters without a unique name or alias match. Chapter headings and shared aliases are not treated as proof of presence. This is not a full AI understanding of plot or character arcs.

Every candidate has a confidence level and supporting source passages. **Dismiss** only hides the candidate for the session and never changes the book. To save a note, edit it and choose **Make comment**. Novalude requires an exact, unambiguous source match, then uses the normal comment action to add the note and highlight without changing the readable prose. Deterministic comment IDs prevent duplicate creation.

### Codex Review
Generate extractive candidates for characters, locations, aliases, and timeline events. Edit the proposed fields, then explicitly **Accept** or **Reject** each item. Rejecting never changes the book. Accepting uses the normal character, location, or timeline actions and is saved with the project.

### Optional Local Semantic Model
Semantic search is disabled until you choose **Download & enable semantic search**. Novalude then downloads the pinned `Xenova/multilingual-e5-small` revision in q8 form, approximately 135 MB including the tokenizer, from Hugging Face. This request is for model files only; manuscript text is not included. Inference uses WebGPU when available and WASM otherwise. Subsequent loads use the browser cache when available.

Derived embeddings are stored separately in IndexedDB and are never included in `.chronicle` files or publication exports. **Delete model & local indexes** removes the downloaded model and derived indexes after confirmation; accepted codex entries are not removed.

### AI Provider Settings
Open **Settings → AI** (or press `Ctrl+,` and choose **AI**) to choose the ghostwriter provider. **Local ONNX** is the default. **Google Gemini** uses the Gemini `generateContent` API with your Google AI Studio key. **OpenRouter** uses its chat-completions API with your OpenRouter key. **Own endpoint** accepts a full OpenAI-compatible chat-completions URL and model ID; its API key is optional for a local server.

Saving settings only stores the configuration in this browser and makes no network request. API keys are kept in browser-local storage, are never shown in payload previews, and are not included in `.chronicle` files, WebDAV sync, or publication exports. Custom remote endpoints must use HTTPS; HTTP is allowed only for `localhost`, `127.0.0.1`, or `::1`. Browser endpoints must permit CORS, while the desktop app uses its native HTTP client.

Each cloud provider has a separate consent checkbox. Consent allows Novalude to send only the exact payload you subsequently acknowledge in the Ghostwriter tab; optional chapter context can contain manuscript text. Semantic search, Story Check, Threads, and Codex Review always remain on-device.

### Ghostwriter
The **Ghostwriter** tab is separately disabled by default. Enabling the tab downloads nothing and contacts no provider. With **Local ONNX** selected, choose **Download & enable local ghostwriter** to opt in to the pinned `onnx-community/SmolLM2-135M-Instruct-ONNX` revision `b8a5c0f183b78c55955a5364f610c36668b5e681`, in q8 form at approximately 140 MB. The download request contains model/runtime files only, not your instruction or manuscript. Inference uses WebGPU when available and WASM otherwise. With a cloud provider selected, Novalude uses the model, endpoint, and consent saved in **Settings → AI**.

1. Enter an instruction and optionally include the current chapter as context. Novalude uses at most the latest 12,000 context characters; you can exclude chapter context entirely.
2. Open **Review exact request payload** and acknowledge the exact destination and body. For cloud providers, the preview includes the endpoint, model, credential type, and exact `bodyJson`, but never the API key. Editing the instruction, context, or provider settings revokes that acknowledgment. Generation remains disabled until the provider is configured, its required opt-in/consent is present, and the exact acknowledgment matches.
3. Generate, then edit or clear the plain-text preview. Local generation uses local files only and does not fetch model/runtime files during inference. Cloud generation sends only the acknowledged body to the acknowledged endpoint, with the API key confined to its authorization header. Nothing is inserted automatically, and generated text is HTML-escaped when converted to editor paragraphs.
4. Choose **Insert into chapter** explicitly. **After current paragraph** preserves a non-collapsed selection and inserts after the current block; **At chapter end** appends instead. Invalid or outside selections fall back to chapter end. Insertion uses the normal chapter-update action and never nests generated paragraphs inside an existing paragraph or comment highlight.

**Disable ghostwriter** clears its separate feature settings and generation state; disabling all AI tools also resets it. **Delete local model** requires confirmation and removes only local ghostwriter model/runtime cache data, not provider settings, semantic-search indexes, or manuscript content.

---

## Chapter 12: Musical Studio Foundation

Open **Knowledge Base → Musical** to plan a musical without changing the manuscript's normal chapter editor. Musical mode is opt-in for each book; ordinary novels keep their existing views and file format.

1. **Enable musical mode**. Novalude creates a first act and registers the existing chapters as scenes. It does not copy or replace chapter text.
2. **Organize acts**. Add and rename acts, then use each scene's act selector to assign it. Deleting an act keeps its scenes and numbers but marks the scenes as unassigned.
3. **Open a scene**. Use the pencil button beside a chapter to jump directly to that chapter in the normal editor.
4. **Add musical numbers**. Give a number a title and optionally link it to a scene. Its act badge follows the scene's assignment. If a linked chapter is deleted, the number is preserved but becomes unassigned.
5. **Turn musical mode off and on again** without losing acts, scene assignments, or numbers.

New chapters appear as unassigned scenes automatically. When you save a `.chronicle` project, musical data is stored in `writer/musical.json`; older projects without this optional file continue to load unchanged. Lyrics, character/cue links, and libretto or cue-sheet exports are later increments and are not part of this foundation.

---

*Novalude is open-source under the AGPLv3 License. Built for writers who stay in control of their words.*
