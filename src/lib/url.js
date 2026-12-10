/**
 * Link helpers. Used by composables/useInteractiveTag.js to pick a link's target.
 */

/** `https://…`, `http://…` or protocol-relative `//…` */
const ABSOLUTE_URL = /^(https?:)?\/\//i;
/** `mailto:` and `tel:` links */
const MAIL_OR_PHONE_URL = /^(mailto|tel):/i;

/** True for links leaving the site: `https://other.com`, `mailto:`, `tel:` */
export function isExternalLink(url) {
  if (!url) return false;
  return ABSOLUTE_URL.test(url) || MAIL_OR_PHONE_URL.test(url);
}
