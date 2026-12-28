// The instructions sent to FASHN tryon-max with a whole outfit.
//
// Someone trying on separates may be wearing a dress in their photo. Asked only to "wear the
// outfit", the AI can leave that dress on (a coat over the old dress, with the outfit's jeans
// missing), so the instructions say what must be replaced and what to wear where the outfit
// has no piece of its own. The same goes for a jacket: the stock female model wears a black one in
// her photo, and it stayed on over an outfit that had no jacket.

type Kind = 'dress' | 'top' | 'bottom' | 'cardigan' | 'outerwear' | 'other';

// ModTok wardrobe categories, in lower case. People can also add their own, which are not here.
const KINDS: Record<string, Kind> = {
  dresses: 'dress',
  tops: 'top',
  blouses: 'top',
  shirts: 'top',
  't shirts': 'top',
  sweaters: 'top',
  pants: 'bottom',
  skirts: 'bottom',
  shorts: 'bottom',
  coats: 'outerwear',
  jackets: 'outerwear',
  cardigans: 'cardigan',
  shoes: 'other',
  boots: 'other',
  sneakers: 'other',
  bags: 'other',
  jewelry: 'other',
  hats: 'other',
  accessories: 'other',
};

const WEAR_IT = 'Dress the person in the complete outfit shown: every clothing item, the shoes and any accessories, each one clearly visible.';
const KEEP_PERSON = 'Keep the same person, face, hair, body shape, pose and background.';
const NO_JACKET = 'The outfit has no jacket or coat, so the person wears none: any jacket, blazer or coat from the original photo is gone, and the top, cardigan or dress is the outermost layer, with its whole sleeves visible.';
const NO_TOP = 'The outfit has no top, so if the person was wearing a dress, they now wear a simple plain white top';
const NO_BOTTOM = 'The outfit has no trousers or skirt, so if the person was wearing a dress, they now wear simple plain black trousers';

/**
 * `categories` are the wardrobe categories of the pieces in the picture. App versions up to
 * 1.3.1 (build 39) don't send them, and custom categories say nothing about what the piece is:
 * then the instructions cover every case and the AI goes by the picture.
 */
export function outfitPrompt(categories: string[]): string {
  const kinds = categories.map((category) => KINDS[category.trim().toLowerCase()]);
  if (!kinds.length || kinds.some((kind) => !kind)) {
    return [
      WEAR_IT,
      'The outfit replaces the clothes in the original photo. If the outfit has trousers, jeans, shorts or a skirt, the person wears them in place of any dress, skirt or trousers from the original photo, and no part of the old dress or skirt shows.',
      'The person wears no jacket, blazer or coat unless the outfit shows one: any jacket from the original photo is gone, and the outfit\'s own top or dress is the outermost layer with its sleeves fully visible.',
      'If the outfit has trousers or a skirt but no top, and the person was wearing a dress, they now wear a simple plain white top with it.',
      KEEP_PERSON,
    ].join(' ');
  }

  const has = (kind: Kind) => kinds.includes(kind);
  const lines = [WEAR_IT];
  if (has('dress')) {
    lines.push('The dress of the outfit replaces the clothes in the original photo, and no part of the old clothes shows.');
  } else if (has('bottom')) {
    lines.push('The trousers, shorts or skirt of the outfit replace any dress, skirt or trousers from the original photo.');
    // A coat or jacket is only mentioned when the outfit has one, or the AI may add one.
    lines.push(`No part of the old dress or skirt shows${has('outerwear') ? ', not even below the coat or jacket' : ''}.`);
    if (!has('top')) lines.push(`${NO_TOP}${has('outerwear') ? ' under the coat or jacket' : has('cardigan') ? ' under the cardigan' : ''}.`);
  } else if (has('top')) {
    lines.push('The top of the outfit replaces the top or dress from the original photo, and no part of the old top or dress shows.');
    lines.push(`${NO_BOTTOM}.`);
  }
  if (!has('outerwear') && kinds.some((kind) => kind !== 'other')) lines.push(NO_JACKET);
  // With only a coat, shoes or accessories, they go over what the person already wears.
  lines.push(KEEP_PERSON);
  return lines.join(' ');
}
