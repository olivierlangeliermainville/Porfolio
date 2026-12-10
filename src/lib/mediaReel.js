/**
 * The reel shown through the very large titles (the hero's name, the Contact title): every image
 * and video of the projects and trials, cut on a staccato rhythm, each cut cropped somewhere else.
 * lib/pixelText draws it through the letters (its `fill` option). Used by Home/Hero and Home/Contact.
 *
 * One reel for the whole page: every title shows the same media at the same time, each in its own
 * box. Nothing loads until a title first draws (never with reduced motion or a hidden title). Then
 * the media load one after the other, shuffled, and join the reel once ready. Until the first one
 * is ready, the letters keep their color.
 *
 * @example
 * createPixelText(title, chars, band, { fill: createMediaFill(title, band) });
 */
import gsap from 'gsap';
import { projects, trials } from '@/data/projects';
import { isVideo, resolveImage } from '@/lib/image';

// How long each media stays, in seconds, looped: bursts of quick cuts, then a hold
const CUT_RHYTHM = [0.22, 0.22, 0.22, 2.4, 0.3, 0.3, 3.6, 0.18, 0.18, 0.18, 0.18, 2.8];
// How much each cut zooms in past the cover fit, at most (0.25 = up to 125%)
const MAX_EXTRA_ZOOM = 0.25;

// Every media url of the projects and trials, once each. The svgs are placeholders: left out
const SOURCES = [
  ...new Set(
    [...projects, ...trials.items]
      .flatMap((project) => project.media ?? [])
      .map((media) => resolveImage(media)?.src)
      .filter((src) => typeof src === 'string' && !src.endsWith('.svg'))
  )
];

// The loaded media (<img> or <video>), in play order
const reel = [];
let currentMedia = null;
// The current cut's crop, shared by every title: its zoom, and where it sits in what overflows the
// box (0 = left/top edge, 1 = right/bottom edge)
const crop = { zoom: 1, x: 0.5, y: 0.5 };
let isStarted = false;
let cutCount = 0;

// Shows the next media of the reel with a new crop, then waits for the next beat of the rhythm
const cutToNextMedia = () => {
  const previousMedia = currentMedia;
  // The next one, never the same twice in a row
  currentMedia = gsap.utils.wrap(reel, reel.indexOf(previousMedia) + 1);
  if (previousMedia instanceof HTMLVideoElement && previousMedia !== currentMedia) previousMedia.pause();
  if (currentMedia instanceof HTMLVideoElement) currentMedia.play().catch(() => {});
  Object.assign(crop, { zoom: 1 + Math.random() * MAX_EXTRA_ZOOM, x: Math.random(), y: Math.random() });
  gsap.delayedCall(gsap.utils.wrap(CUT_RHYTHM, cutCount++), cutToNextMedia);
};

// Loads `sources[index]`, adds it to the reel once ready, then loads the next one
const loadFrom = (sources, index) => {
  const src = sources[index];
  if (!src) return;
  const media = isVideo(src)
    ? Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto' })
    : new Image();
  const onReady = () => {
    reel.push(media);
    if (reel.length === 1) cutToNextMedia();
    loadFrom(sources, index + 1);
  };
  // A broken one is skipped
  const onError = () => loadFrom(sources, index + 1);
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
      loadFrom(gsap.utils.shuffle([...SOURCES]), 0);
    }

    const isVideoFrame = currentMedia instanceof HTMLVideoElement;
    const mediaWidth = isVideoFrame ? currentMedia.videoWidth : currentMedia?.naturalWidth;
    const mediaHeight = isVideoFrame ? currentMedia.videoHeight : currentMedia?.naturalHeight;
    if (!mediaWidth || !mediaHeight) return null;

    const targetBox = target.getBoundingClientRect();
    const containerBox = container.getBoundingClientRect();
    // Cover fit, then the cut's zoom
    const scale = Math.max(targetBox.width / mediaWidth, targetBox.height / mediaHeight) * crop.zoom;
    const drawnWidth = mediaWidth * scale;
    const drawnHeight = mediaHeight * scale;
    return {
      source: currentMedia,
      x: targetBox.left - containerBox.left + (targetBox.width - drawnWidth) * crop.x,
      y: targetBox.top - containerBox.top + (targetBox.height - drawnHeight) * crop.y,
      width: drawnWidth,
      height: drawnHeight
    };
  };
}
