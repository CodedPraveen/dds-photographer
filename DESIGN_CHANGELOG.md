# Design Changelog

## Premium public-site palette — 2026-12-15

| Section | Files | Previous design | New design | Reason | Functionality preserved |
| --- | --- | --- | --- | --- | --- |
| Global tokens | `src/styles/tokens.css` | Conflicting white, black, yellow, and grey values | Central charcoal, ivory, muted gold, warm grey, dark text, and accent-on-light tokens with shared radius, shadow, motion, and type scales | Establish one accessible palette source of truth | Existing CSS variables, responsive breakpoints, and reduced-motion rules |
| Hero and navbar | `Hero.module.css`, `Navbar.module.css`, `page.module.css` | Mixed near-black, bright yellow, and local beige values | Charcoal/ivory hero, restrained gold viewfinder and CTA, charcoal blurred scrolled navbar | Improve premium rhythm and readability over light sections | 3D tunnel, scroll cues, navigation behavior, and animations |
| About | `About.module.css` | Warm beige with local dark/gold values | Ivory section with dark text and contrast-safe accent-on-light CTA | Match light-section map and contrast rules | Image, layout, CTA interaction, and responsive behavior |
| Portfolio | `Portfolio.module.css` | Multiple dark and white hard-coded values | Charcoal collection with ivory text and gold controls | Align collection with dark rhythm | Gallery wall, lightbox, keyboard controls, and reduced motion |
| Services | `Services.module.css` | Dark section with low-contrast translucent light text | Ivory section with dark text and decorative gold borders | Apply approved section map and improve contrast | Service selection, image deck, transitions, and responsive behavior |
| Contact and footer | `Contact.module.css`, `Footer.module.css` | Several local near-white/grey/rgb values | Charcoal sections with ivory/warm-grey text and gold accents | Complete the dark closing rhythm with consistent tokens | Contact links, newsletter presentation, footer links, and responsive layout |

No admin dashboard styles, gallery interactions, motion architecture, or protected
test assets were changed.

## Overall visual improvements — 2026-12-15

| Section | Files | Previous design | New design | Reason | Functionality preserved |
| --- | --- | --- | --- | --- | --- |
| Typography and spacing | Public section CSS modules | Mixed local padding, heading rhythm, and paragraph sizing | Existing type-scale/spacing tokens, shared section padding, readable line-height, and constrained copy widths | Create a calmer editorial hierarchy and consistent vertical rhythm | Section structure, responsive layout, and content unchanged |
| Buttons and focus | `Hero.module.css`, `About.module.css`, `Services.module.css`, `Contact.module.css`, `Footer.module.css` | Inconsistent CTA treatment and inherited focus styling | Gold primary CTA, outlined secondary CTA, and visible 2px token-based focus rings | Make actions predictable and keyboard-visible on dark and ivory sections | Links, buttons, forms, and existing interactions unchanged |
| Navbar | `Navbar.jsx`, `Navbar.module.css` | No active-section state | IntersectionObserver-backed `aria-current` gold state with gold hover | Clarify location in the long scrolling homepage | Mobile menu, links, scroll blur, and keyboard behavior preserved |
| Gallery/lightbox | `Portfolio.module.css` | Minimal hover/caption treatment and low-emphasis controls | Subtle lift/brightness treatment, editorial captions, rounded visible controls, and gold hover/focus | Improve gallery affordance without heavy shadow or motion | Gallery selection, Esc/arrows, lightbox behavior, and reduced motion preserved |
| Images and transitions | Hero, About, Portfolio, Services, Contact public CSS modules | Existing ratios and local transitions varied | Tokenized section rhythm, preserved cover/contain intent, and short transitions disabled by reduced-motion rules | Keep photography from stretching while making movement feel cohesive | Existing portrait/landscape assets, object-fit behavior, and responsive breakpoints preserved |
