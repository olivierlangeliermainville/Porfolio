/**
 * Hero intro (Hero.astro): fits the name to its column, draws it in pixels cut out of the projects'
 * media, then plays the entrance (grid lines, band opening, name, texts) once the page is uncovered.
 * On desktop it then sets up the scroll handoff of the name to Work's band (handoff.js).
 * Depends on lib/pixelText, lib/mediaReel, lib/pageTransition and composables/useTypeIn.
 */
import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { createPixelText } from '@/lib/pixelText';
import { typeIn } from '@/composables/useTypeIn';
import { createMediaFill } from '@/lib/mediaReel';
import { onPageRevealed } from '@/lib/pageTransition';
import { createHeroHandoff } from './handoff';

gsap.registerPlugin(SplitText);

// Name fitting
// Smallest font-size change worth applying, in px. The letter boxes are measured in whole px:
// refitting on a fraction of a px would resize the name and refit it again, every frame
const MIN_FONT_SIZE_CHANGE = 0.5;

// Entrance timeline, in seconds
// Each grid line drawing from the top, and the delay between two lines
const GRID_LINE_DURATION = 1;
const GRID_LINE_STAGGER = 0.1;
// How early the band starts opening, before the grid lines finish
const BAND_OPEN_OVERLAP = 0.2;
// The band opening to its full height
const BAND_OPEN_DURATION = 0.4;
// When the texts start typing, after the name starts coming in
const TEXTS_DELAY = 0.6;
// Delay between two texts starting to type
const TEXT_STAGGER = 0.25;
// Name fade-in when there are no pixels (reduced motion)
const NAME_FADE_DURATION = 0.6;

// Where the name hands over to Work on scroll (handoff.js)
const HANDOFF_MEDIA_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';

export function initHero() {
  const name = document.querySelector('[hero-name-desktop]');
  const band = document.querySelector('[hero-container]');
  const initials = document.querySelector('[hero-initials]');
  const texts = document.querySelectorAll('[hero-data]');

  // The role, the intro and the location
  if (!name || !band || texts.length !== 3) return;

  // Split once the font is loaded, otherwise the letters are measured with the fallback font
  document.fonts.ready.then(() => {
    // Split before fitting: each letter in its own box loses the font's kerning, so the split name
    // is wider than the plain text and must be fitted as it is
    const { chars } = SplitText.create(name, { type: 'chars' });
    const firstChar = chars[0];
    const lastChar = chars.at(-1);
    const canvasContext = document.createElement('canvas').getContext('2d');

    // Scales the font so the name's ink spans its column exactly, whatever its length.
    // Measured on the letters' layout boxes, which ignore transforms (what's on screen would show
    // the pixel letters scaled down and blow up the font). The ink doesn't match the boxes: the
    // first letter's can start inside its box (side bearing), the last one's end before or past
    // it. The canvas measures by how much, and the first letter's margin lines the ink up
    // (not a text-indent: the letters, blocks, would each inherit it)
    const fitName = () => {
      // Hidden on mobile
      if (!name.clientWidth || !canvasContext) return;

      const style = getComputedStyle(name);
      const columnWidth = name.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const fontSize = parseFloat(style.fontSize);
      canvasContext.font = `${style.fontStyle} ${style.fontWeight} ${fontSize}px ${style.fontFamily}`;

      // Positive when the ink goes past the box
      const overhangLeft = canvasContext.measureText(firstChar.textContent ?? '').actualBoundingBoxLeft;
      const overhangRight =
        canvasContext.measureText(lastChar.textContent ?? '').actualBoundingBoxRight - lastChar.offsetWidth;
      const boxesWidth = lastChar.offsetLeft + lastChar.offsetWidth - firstChar.offsetLeft;
      const inkWidth = boxesWidth + overhangLeft + overhangRight;

      // In em: scales with the font-size
      firstChar.style.marginLeft = `${overhangLeft / fontSize}em`;

      const fittedFontSize = (fontSize * columnWidth) / inkWidth;
      if (Math.abs(fittedFontSize - fontSize) >= MIN_FONT_SIZE_CHANGE) name.style.fontSize = `${fittedFontSize}px`;
    };

    // Desktop: the name, drawn in pixels cut out of the projects' media. It comes in as pixels and
    // breaks into pixels again under the cursor. The real text stays, invisible, for layout
    const pixelName = createPixelText(name, chars, band, { fill: createMediaFill(name, band) });
    if (pixelName) gsap.set(name, { color: 'transparent' });

    // Mobile: the stacked initials, the same way. Each pixel text only draws while it's shown
    const pixelInitials =
      initials && createPixelText(initials, [...initials.children], band, { fill: createMediaFill(initials, band) });
    if (pixelInitials) gsap.set(initials, { color: 'transparent' });

    // Fitted before the letters are measured for pixels, then again (and the pixels redrawn) when
    // the column resizes
    fitName();
    const resizeObserver = new ResizeObserver(() => {
      fitName();
      pixelName?.build();
      pixelInitials?.build();
    });
    resizeObserver.observe(name);
    if (initials) resizeObserver.observe(initials);

    // The grid overlay's lines (UI/GridLines.astro), from left to right on screen
    const gridLines = [...document.querySelectorAll('[data-grid-lines] > *, [data-grid-center]')].sort(
      (lineA, lineB) => lineA.getBoundingClientRect().left - lineB.getBoundingClientRect().left
    );

    // Measured before the band is closed for the entrance
    const bandHeight = band.offsetHeight;
    const bandBorderWidth = getComputedStyle(band).borderTopWidth;

    // Built paused: the "from" states render right away, hiding everything until the page is
    // uncovered (lib/pageTransition)
    gsap.set(band, { overflow: 'hidden' });
    const timeline = gsap
      .timeline({ paused: true })
      // 1. The grid lines draw from the top. A clip, not a scale: the center ones are centered
      //    with a translate that a transform would override
      .fromTo(
        gridLines,
        { clipPath: 'inset(0% 0% 100% 0%)' },
        {
          clipPath: 'inset(0% 0% 0% 0%)',
          duration: GRID_LINE_DURATION,
          stagger: GRID_LINE_STAGGER,
          ease: 'expo.inOut',
          clearProps: 'clipPath'
        }
      )
      .addLabel('band', `-=${BAND_OPEN_OVERLAP}`)
      // 2. The band opens from nothing to its full height. Its borders too, or they'd show as a
      //    line at 0 height. Its content stays centered and clipped while it opens
      .fromTo(
        band,
        { height: 0, borderTopWidth: 0, borderBottomWidth: 0 },
        {
          height: bandHeight,
          borderTopWidth: bandBorderWidth,
          borderBottomWidth: bandBorderWidth,
          duration: BAND_OPEN_DURATION,
          ease: 'expo.out',
          clearProps: 'height,overflow,borderTopWidth,borderBottomWidth'
        },
        'band'
      )
      .addLabel('letters')
      // 3. The name comes in as big scattered pixels, from the screen center out, and resolves
      //    to sharp (lib/pixelText)
      .call(
        () => {
          pixelName?.reveal();
          pixelInitials?.reveal();
        },
        [],
        'letters'
      )
      // 4. Desktop: the name can now hand over to Work's band on scroll (handoff.js)
      .call(
        () => gsap.matchMedia().add(HANDOFF_MEDIA_QUERY, () => createHeroHandoff(band, pixelName)),
        [],
        'letters'
      )
      .addLabel('texts', `letters+=${TEXTS_DELAY}`);

    // 5. The texts type in after the name, one after the other (composables/useTypeIn)
    texts.forEach((text, index) => timeline.add(typeIn(text), `texts+=${index * TEXT_STAGGER}`));

    // Without pixels (reduced motion), the name simply fades in
    if (!pixelName) timeline.fromTo(name, { opacity: 0 }, { opacity: 1, duration: NAME_FADE_DURATION }, 'letters');

    onPageRevealed(() => timeline.play());
  });
}
