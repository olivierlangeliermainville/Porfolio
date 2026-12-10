# Portfolio

One-page portfolio built with [Astro](https://docs.astro.build), Vue 3 islands, Tailwind CSS 4 and GSAP. It's a static site: all the content lives in `src/data/`, with no CMS and no fetching.

## Getting started

Requires Node 22 (see `.nvmrc`).

```sh
nvm use
yarn install
yarn dev       # http://localhost:4321
```

| Command        | Action                  |
| -------------- | ----------------------- |
| `yarn dev`     | Dev server              |
| `yarn build`   | Static build to `dist/` |
| `yarn preview` | Serves the last build   |

## Editing the content

| File                   | What's in it                                                               |
| ---------------------- | -------------------------------------------------------------------------- |
| `src/data/site.js`     | SEO, your name/role/intro, every section's labels, socials, nav         |
| `src/data/projects.js` | The featured `projects` (in display order) and the `trials` list           |

To add a project, copy an object in `projects.js`:

```js
{
  title: 'My project',            // shown very large
  year: 2026,
  link: { label: 'https://my-project.com', to: 'https://my-project.com' }, // optional
  stack: 'Nuxt, Vue.js',          // optional
  media: [{ src: '/projects/my-project/home.jpg', alt: 'Homepage of My project', ar: '16/9' }]
}
```

Media can be a file in `public/` (`'/projects/my-project/x.jpg'`, one folder per project), an imported file
(`import cover from '@/assets/images/x.jpg'`), or either one wrapped as `{ src, alt }`.
Each project and trial has its folder in `public/projects/`, named after its title. Put its images and videos there.

## Structure

```
src/
├── data/            # site.js and projects.js: the content
├── pages/           # index.astro, 404.astro, and trials/[slug].astro (a page per trial)
├── layouts/         # Layout.astro: head, nav, the paper sheet, grid lines, page cover
├── components/
│   ├── Common/      # Base components: Button, Text, Image, Icon, Clock
│   ├── UI/          # Site chrome: Head, Nav, GridLines, Grain, PageCover, MediaViewer
│   └── Home/        # One folder per section of the home page, in page order:
│       ├── Hero/          # Name, role, intro band; scripts/handoff.js hands the name over to Work
│       ├── Work/          # Featured projects: band, names, media, mobile list, WebGL tape
│       ├── Trials/        # Experiments list; scripts/tape.js is reused by trials/[slug]
│       ├── Capabilities/  # The ledger that rolls up like a sheet (roll.js = CSS, canvas.js = WebGL)
│       ├── DarkSections/  # The black after Capabilities: face.js (grid on black), edge.js (rising black)
│       ├── About/
│       ├── Contact/
│       └── shared/        # Used by several sections: NameRow, ProjectInfo, invert.js, rowEntrance.js
├── composables/     # Page-wide behaviors: useFade, useSmoothScroll, useInteractiveTag,
│                    # useScrollOut, useTypeIn
├── lib/             # Helpers: pixels (grey, pixelated media), pixelText (pixelated type),
│                    # mediaPlane (WebGL media + the pixel break shader), mediaReel,
│                    # pageTransition, motion, format, url, image, hasSlotContent
├── styles/          # Tailwind theme: colors, fonts, spacing, grid
└── assets/icons/    # svg icons used by <Icon name="..."/>
```

### How a section is built

Every section follows the same pattern, so you only have to learn it once:

```
Home/Capabilities/
├── Capabilities.astro   # Markup only. Ends with: <script> import { initCapabilities } from './scripts'; initCapabilities(); </script>
└── scripts/
    ├── index.js         # export function initCapabilities(): finds the DOM, wires the parts
    └── roll.js, ...     # One file per effect, each with a short header (what, where, depends on)
```

- Tunable numbers (durations, eases, distances, ScrollTrigger starts) are named constants at the top of each script, with their unit.
- Animations use GSAP: `gsap.to/timeline`, `ScrollTrigger`, `gsap.ticker` for per-frame drawing, `gsap.matchMedia` for desktop/mobile, `gsap.utils` (`clamp`, `mapRange`, `normalize`, `interpolate`, `wrap`) for the math.
- A function is extracted only when it's used from two places or more; otherwise the code stays inline.
- Scripts talk to the markup through `data-*` attributes, never through classes.

## Conventions

- **Imports** use the `@/` alias for `src/`.
- **Design tokens** live in `src/styles/`: colors (`bg-ink`, `text-mid`: paper, light, ghost, mid, ink, accent), spacing (`p-s`, `gap-xl`, `py-section`), text sizes (`text-mono`, used through `<Text size="mono"/>`; `size="display"` is the very large type, sized by its parent in `cqw`), the grid (`md:grid-layout-12`, `container-page`) and durations (`duration-(--duration-slow)`). To re-theme, change the values in `colors.css` and `fonts.css` (plus the local fonts in `astro.config.mjs` and the Google Fonts URL in `UI/Head.astro`).
- **Alignment**: all text starts 4px inside its grid line. Free text uses `px-cell` / `mx-cell`. White ledger rows sit 1px in from the lines (`mx-px`) with `p-xxxs` (info rows) or `row-title` (name rows and the empty lines between them). Use only the named spacing tokens, no raw Tailwind numbers (`px-1`, `gap-10`).
- **Animations**: put `data-fade` on an element to fade it in on load, add `data-scroll` to wait until it's in view, `data-delay="0.2"` to stagger. Put `data-scroll-out` on a text to slide it up out of its box as the scroll takes it toward the top of the screen (scrubbed, see `useScrollOut.js`). Put `data-type-in` on a short text (label, caption, eyebrow) to type it in a character at a time when it comes into view (see `useTypeIn.js`, its `typeIn()` also works in a timeline, like the hero's texts). JS animations check `prefersReducedMotion()` from `src/lib/motion.js`. Don't use `data-fade` inside a hydrated Vue island (it re-renders without the fade).
- **Vue components** are islands (`client:visible`) only when they need interactivity (none do at the moment). Otherwise they render to static HTML.
- **Icons**: drop an svg drawn with `currentColor` in `src/assets/icons/` and use it by file name.
