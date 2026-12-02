/**
 * The five faces of the site: one character per idea, so that a reader learns
 * "cap means easy, glasses mean technical" once and then sees it everywhere.
 * Flat fills, one signature accessory each, drawn to stay crisp down to 20px.
 */

export type FaceId = 'sahl' | 'tiqni' | 'daqiq' | 'mawthuq' | 'mutah';

/** The face each idea belongs to. */
export const FACE_NAMES: Readonly<Record<FaceId, string>> = {
  sahl: 'ease of use',
  tiqni: 'the technical core',
  daqiq: 'money and exact data',
  mawthuq: 'reliability and audit',
  mutah: 'accessibility and reach',
};

/** The sprite, written once at the top of every page. */
export const FACE_SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<symbol id="sahl" viewBox="0 0 120 120">
 <path d="M14 120C14 98 34 91 60 91s46 7 46 29z" fill="#e0a030"/>
 <rect x="50" y="80" width="20" height="16" rx="6" fill="#d9a673"/>
 <ellipse cx="60" cy="58" rx="32" ry="34" fill="#e8b98a"/>
 <ellipse cx="28.500" cy="62" rx="4.500" ry="7" fill="#e8b98a"/><ellipse cx="91.500" cy="62" rx="4.500" ry="7" fill="#e8b98a"/>
 <path d="M26 48C26 18 94 18 94 48z" fill="#2f6f78"/>
 <path d="M24 48h72a2 2 0 0 1 0 5H30c-8 0-14-3-6-5z" fill="#235a62"/>
 <path d="M96 49c10 0 17 2 17 5s-8 4-17 3z" fill="#235a62"/>
 <circle cx="60" cy="31" r="3" fill="#e0a030"/>
 <circle cx="47" cy="64" r="3.600" fill="#1f2a24"/><circle cx="73" cy="64" r="3.600" fill="#1f2a24"/>
 <path d="M44 76c4 9 28 9 32 0z" fill="#1f2a24"/><path d="M50 79c6 4 14 4 20 0c-4-2-16-2-20 0z" fill="#e58a7b"/>
 <circle cx="39" cy="73" r="5" fill="#e58a7b" opacity=".45"/><circle cx="81" cy="73" r="5" fill="#e58a7b" opacity=".45"/>
</symbol>
<symbol id="tiqni" viewBox="0 0 120 120">
 <path d="M14 120C14 98 34 91 60 91s46 7 46 29z" fill="#3a4756"/>
 <path d="M44 100h12v-3H44zM44 106h20v-3H44z" fill="#c9d3de"/>
 <rect x="50" y="80" width="20" height="16" rx="6" fill="#b17a55"/>
 <ellipse cx="60" cy="58" rx="32" ry="34" fill="#c58b64"/>
 <ellipse cx="28.500" cy="62" rx="4.500" ry="7" fill="#c58b64"/><ellipse cx="91.500" cy="62" rx="4.500" ry="7" fill="#c58b64"/>
 <path d="M27 52C24 22 52 14 70 18c18 3 26 18 23 34c-6-14-18-20-33-20S33 38 27 52z" fill="#2a2724"/>
 <circle cx="47" cy="62" r="12" fill="#fff" fill-opacity=".55" stroke="#1f2a24" stroke-width="3.200"/><circle cx="73" cy="62" r="12" fill="#fff" fill-opacity=".55" stroke="#1f2a24" stroke-width="3.200"/>
 <path d="M59 61h2" stroke="#1f2a24" stroke-width="3.200" stroke-linecap="round"/>
 <path d="M35 60l-6-2M85 60l6-2" stroke="#1f2a24" stroke-width="3" stroke-linecap="round"/>
 <circle cx="48" cy="63" r="3.200" fill="#1f2a24"/><circle cx="74" cy="63" r="3.200" fill="#1f2a24"/>
 <path d="M50 79h20" stroke="#1f2a24" stroke-width="3.200" stroke-linecap="round"/>
</symbol>
<symbol id="daqiq" viewBox="0 0 120 120">
 <path d="M14 120C14 98 34 91 60 91s46 7 46 29z" fill="#d3ccb2"/>
 <path d="M48 91l12 14 12-14" fill="none" stroke="#c9c2ac" stroke-width="3" stroke-linejoin="round"/>
 <rect x="50" y="80" width="20" height="16" rx="6" fill="#e3b88e"/>
 <ellipse cx="60" cy="58" rx="32" ry="34" fill="#f0c9a0"/>
 <ellipse cx="28.500" cy="62" rx="4.500" ry="7" fill="#f0c9a0"/><ellipse cx="91.500" cy="62" rx="4.500" ry="7" fill="#f0c9a0"/>
 <path d="M28 40C34 20 86 20 92 40z" fill="#6b4a2f"/>
 <path d="M24 42h72c4 0 4 9 0 9H24c-4 0-4-9 0-9z" fill="#2f7f86" fill-opacity=".92"/>
 <path d="M20 40l-6 24" stroke="#e0a030" stroke-width="4" stroke-linecap="round"/><path d="M14 64l1-5 3 1z" fill="#1f2a24"/>
 <circle cx="47" cy="63" r="3.400" fill="#1f2a24"/><circle cx="73" cy="63" r="3.400" fill="#1f2a24"/>
 <path d="M50 77c6 4 14 3 20-2" fill="none" stroke="#1f2a24" stroke-width="3.200" stroke-linecap="round"/>
 <text x="60" y="113" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-weight="600" font-size="11" fill="#2f7f86">0.30</text>
</symbol>
<symbol id="mawthuq" viewBox="0 0 120 120">
 <path d="M14 120C14 98 34 91 60 91s46 7 46 29z" fill="#3d4a52"/>
 <circle cx="84" cy="104" r="8" fill="#2f7f86"/><path d="M80 104l3 3 6-6" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>
 <rect x="50" y="80" width="20" height="16" rx="6" fill="#7a4c30"/>
 <ellipse cx="60" cy="58" rx="32" ry="34" fill="#8d5a3b"/>
 <ellipse cx="28.500" cy="62" rx="4.500" ry="7" fill="#8d5a3b"/><ellipse cx="91.500" cy="62" rx="4.500" ry="7" fill="#8d5a3b"/>
 <path d="M30 42C30 14 90 14 90 42z" fill="#26332d"/>
 <rect x="18" y="40" width="84" height="8" rx="4" fill="#26332d"/><rect x="30" y="36" width="60" height="4" fill="#e0a030"/>
 <circle cx="47" cy="63" r="3.400" fill="#1f2a24"/><circle cx="73" cy="63" r="3.400" fill="#1f2a24"/>
 <path d="M41 55l11-3M79 55l-11-3" stroke="#26332d" stroke-width="3" stroke-linecap="round"/>
 <path d="M46 73c5-4 9-3 14 0 5-3 9-4 14 0-3 5-8 5-14 3-6 2-11 2-14-3z" fill="#26332d"/>
 <path d="M53 82c5 2 9 2 14 0" fill="none" stroke="#1f2a24" stroke-width="3" stroke-linecap="round"/>
</symbol>
<symbol id="mutah" viewBox="0 0 120 120">
 <circle cx="60" cy="60" r="57" fill="none" stroke="#2f6f78" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>
 <path d="M18 112c2-14 18-21 42-21s40 7 42 21c-8 6-24 8-42 8s-34-2-42-8z" fill="#2b8a8a"/>
 <rect x="50" y="80" width="20" height="16" rx="6" fill="#c48a64"/>
 <ellipse cx="60" cy="58" rx="30" ry="33" fill="#d9a07a"/>
 <path d="M30 52c-6-12 0-30 18-33 12-3 30-1 38 12 4 6 5 14 4 21-6-10-14-15-28-15-14 0-24 5-32 15z" fill="#3a2a22"/>
 <circle cx="40" cy="26" r="9" fill="#3a2a22"/><circle cx="60" cy="19" r="10" fill="#3a2a22"/><circle cx="80" cy="26" r="9" fill="#3a2a22"/>
 <path d="M26 62C22 28 40 12 60 12s38 16 34 50" fill="none" stroke="#1f2a24" stroke-width="5.500" stroke-linecap="round"/>
 <rect x="20" y="54" width="12" height="22" rx="6" fill="#e0a030"/><rect x="88" y="54" width="12" height="22" rx="6" fill="#e0a030"/>
 <circle cx="47" cy="63" r="4.400" fill="#fff"/><circle cx="73" cy="63" r="4.400" fill="#fff"/><circle cx="48" cy="64" r="2.800" fill="#1f2a24"/><circle cx="74" cy="64" r="2.800" fill="#1f2a24"/>
 <path d="M48 76c5 5 19 5 24 0" fill="none" stroke="#1f2a24" stroke-width="3.200" stroke-linecap="round"/>
</symbol>
</defs></svg>`;

/** One face, as decoration: the words next to it carry the meaning. */
export function face(id: FaceId, className = 'face'): string {
  return `<svg class="${className}" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;
}

/** The face for a campaign page. */
export function faceForCampaign(slug: string): FaceId {
  switch (slug) {
    case 'payload':
    case 'money':
      return 'daqiq';
    case 'one-rule':
    case 'audit':
    case 'compare':
      return 'mawthuq';
    case 'a11y':
    case 'i18n':
      return 'mutah';
    case 'drafts':
      return 'sahl';
    default:
      return 'tiqni';
  }
}

/** The face for a documentation page, from its address. */
export function faceForSlug(slug: string): FaceId {
  if (/^\/(guide\/(tutorial|getting-started|examples)|docs|playground)/.test(slug)) return 'sahl';
  if (/conformance|corpus|audit/.test(slug)) return 'mawthuq';
  if (/a11y|i18n|renderers|server-rendering/.test(slug)) return 'mutah';
  if (/decimal|money|payload/.test(slug)) return 'daqiq';
  return 'tiqni';
}
