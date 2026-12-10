import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { createMediaFill } from '@/lib/mediaReel';
import { createPixelText } from '@/lib/pixelText';

/**
 * The Contact section (see Contact.astro): the big title comes in as pixels like the hero's name
 * (lib/pixelText, its letters filled with the projects' media from lib/mediaReel) and fits the page
 * width on mobile; the copy button copies the email and confirms for a moment.
 * Uses GSAP ScrollTrigger and SplitText.
 */

gsap.registerPlugin(ScrollTrigger, SplitText);

// Where the title's reveal starts: the band's top at this point of the screen (ScrollTrigger start)
const REVEAL_START = 'top 85%';
// How long the copy button shows its "copied" label, in ms
const COPIED_DURATION = 2000;

export function initContact() {
  // ─── Title ────────────────────────────────────────────────────────────────────────────────────
  const band = document.querySelector('[data-contact-band]');
  const title = document.querySelector('[data-contact-title]');
  if (band && title) {
    // Split once the font is loaded, otherwise the chars are measured with the fallback font
    document.fonts.ready.then(() => {
      const { chars } = SplitText.create(title, { type: 'chars' });
      const pixelTitle = createPixelText(title, chars, band, { fill: createMediaFill(title, band) });

      // Mobile: scale the font so the title fills its row (the row's width minus its padding).
      // Measured at the shared display size first: the title's width grows with its font size
      const titleRow = title.parentElement;
      const isMobile = matchMedia('(max-width: 767px)');
      new ResizeObserver(() => {
        title.style.fontSize = '';
        if (isMobile.matches) {
          const { paddingLeft, paddingRight } = getComputedStyle(titleRow);
          const rowWidth = titleRow.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
          const fontSize = parseFloat(getComputedStyle(title).fontSize);
          title.style.fontSize = `${(fontSize * rowWidth) / title.offsetWidth}px`;
        }
        pixelTitle?.build();
      }).observe(titleRow);
      if (!pixelTitle) return;

      // Hidden until its pixels come in
      gsap.set(title, { color: 'transparent' });
      ScrollTrigger.create({ trigger: band, start: REVEAL_START, once: true, onEnter: () => pixelTitle.reveal() });
    });
  }

  // ─── Copy email ───────────────────────────────────────────────────────────────────────────────
  document.querySelectorAll('[data-copy]').forEach((button) => {
    const labelElement = button.querySelector('[data-copy-text]');
    // Screen reader announcement
    const statusElement = button.closest('section')?.querySelector('[data-copy-status]');
    const defaultLabel = labelElement?.textContent ?? '';
    let resetTimeout;

    const setLabels = (buttonLabel, statusLabel) => {
      if (labelElement) labelElement.textContent = buttonLabel;
      if (statusElement) statusElement.textContent = statusLabel;
    };

    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy ?? '');
      } catch {
        // No clipboard access (http, permissions): the mailto button is still there
        return;
      }

      const copiedLabel = button.dataset.copiedLabel ?? '';
      setLabels(copiedLabel, copiedLabel);
      clearTimeout(resetTimeout);
      resetTimeout = setTimeout(() => setLabels(defaultLabel, ''), COPIED_DURATION);
    });
  });
}
