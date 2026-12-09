import gsap from 'gsap';
import { projects, trials } from '@/data/projects';
import { isVideo, resolveImage } from '@/lib/image';

/**
 * The reel of the very large titles (the hero's name, the contact's title): every image and video
 * of the projects and trials, one after the other on a staccato rhythm, each time cropped
 * somewhere else. Drawn through their letters by lib/pixelText (its `fill`).
 *
 * One reel for the whole page: the titles show the same media at the same time, each in its own
 * box. Nothing loads until a title first draws (not with reduced motion, nor a hidden title): then
 * the media load one after the other, shuffled, and join the reel once ready. Until the first one,
 * the letters keep their color.
 *
 * @example
 * createPixelText(title, chars, band, { fill: createMediaFill(title, band) });
 */

// How long each media stays, in seconds, played in a loop. Bursts of quick cuts then a hold
const RHYTHM = [0.22, 0.22, 0.22, 2.4, 0.3, 0.3, 3.6, 0.18, 0.18, 0.18, 0.18, 2.8];
// How much each cut zooms past the cover fit, at most
const ZOOM = 0.25;

// Not the svgs, the placeholders
const SOURCES = [
  ...new Set(
    [...projects, ...trials.items]
      .flatMap((project) => project.media ?? [])
      .map((media) => resolveImage(media)?.src)
      .filter((src) => typeof src === 'string' && !src.endsWith('.svg'))
  )
];

const reel = [];
let current = null;
// Shares of what overflows the box, the same for every title
const crop = { zoom: 1, x: 0.5, y: 0.5 };
let isStarted = false;
let beat = 0;

const cut = () => {
  const previous = current;
  // The next one, never the same twice in a row
  current = reel[(reel.indexOf(previous) + 1) % reel.length];
  if (previous instanceof HTMLVideoElement && previous !== current) previous.pause();
  if (current instanceof HTMLVideoElement) current.play().catch(() => {});
  Object.assign(crop, { zoom: 1 + Math.random() * ZOOM, x: Math.random(), y: Math.random() });
  gsap.delayedCall(RHYTHM[beat++ % RHYTHM.length], cut);
};

const load = (sources, index) => {
  const src = sources[index];
  if (!src) return;
  const media = isVideo(src)
    ? Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto' })
    : new Image();
  const onReady = () => {
    reel.push(media);
    if (reel.length === 1) cut();
    load(sources, index + 1);
  };
  // A broken one is skipped
  const onError = () => load(sources, index + 1);
  media.src = src;
  if (media instanceof HTMLVideoElement) {
    media.addEventListener('loadeddata', onReady, { once: true });
    media.addEventListener('error', onError, { once: true });
  } else {
    media.decode().then(onReady, onError);
  }
};

/**
 * A `fill` for createPixelText: the reel's current media covering `target`'s box, then zoomed and
 * moved within what overflows it, in `container`'s px
 */
export function createMediaFill(target, container) {
  return () => {
    if (!isStarted) {
      isStarted = true;
      load(gsap.utils.shuffle([...SOURCES]), 0);
    }

    const width = current instanceof HTMLVideoElement ? current.videoWidth : current?.naturalWidth;
    const height = current instanceof HTMLVideoElement ? current.videoHeight : current?.naturalHeight;
    if (!width || !height) return null;

    const box = target.getBoundingClientRect();
    const origin = container.getBoundingClientRect();
    const scale = Math.max(box.width / width, box.height / height) * crop.zoom;
    return {
      source: current,
      x: box.left - origin.left + (box.width - width * scale) * crop.x,
      y: box.top - origin.top + (box.height - height * scale) * crop.y,
      width: width * scale,
      height: height * scale
    };
  };
}
