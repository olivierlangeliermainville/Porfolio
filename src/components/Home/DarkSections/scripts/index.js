import { createDarkEdge } from './edge';
import { createDarkFace } from './face';

/**
 * The dark sections (see DarkSections.astro): the grid's dark face over the black (face.js), and
 * the edge where the black rises over the end of Capabilities (edge.js, canvas in Capabilities.astro).
 */
export function initDarkSections() {
  const fill = document.querySelector('[data-dark-fill]');
  if (!fill) return;

  const faceCanvas = document.querySelector('[data-dark-face]');
  if (faceCanvas) createDarkFace(faceCanvas, fill);

  const edgeCanvas = document.querySelector('[data-dark-edge]');
  if (edgeCanvas) createDarkEdge(edgeCanvas, fill);
}
