/**
 * Amazon product-page selectors, ordered by preference (first non-empty wins).
 * When Amazon changes markup, this is the file to update; add a fixture and a test.
 * Research: docs/research/02-amazon-data-acquisition.md §6.
 */
export const SELECTORS = {
  title: ['#productTitle', '#title', '#btAsinTitle'],
  bullets: [
    '#feature-bullets ul li:not(.aok-hidden) span.a-list-item',
    '#featurebullets_feature_div ul li span.a-list-item',
    '#productFactsDesktopExpander ul li span.a-list-item',
    '#feature-bullets-btf ul li span.a-list-item',
  ],
  description: ['#productDescription', '#productDescription_feature_div'],
  bookDescription: [
    '#bookDescription_feature_div [data-a-expander-name="book_description_expander"] .a-expander-content',
    '#bookDescription_feature_div noscript',
    '#bookDescription_feature_div',
  ],
  aplus: ['#aplus_feature_div', '#aplus', '#aplusBrandStory_feature_div'],
  brand: ['#bylineInfo', '#brand', 'a#brand'],
  breadcrumb: ['#wayfinding-breadcrumbs_feature_div ul li a', '#wayfinding-breadcrumbs_container ul li a'],
  image: ['#landingImage', '#imgBlkFront', '#ebooksImgBlkFront', '#main-image'],
  canonical: 'link[rel="canonical"]',
  asinInput: ['input#ASIN', 'input[name="ASIN"]'],
} as const;

/** Bullet texts that are UI chrome, not product copy. */
export const BULLET_NOISE = [
  /^make sure this fits/i,
  /enter your model number/i,
  /^›?\s*see more product details/i,
  /^see more$/i,
];

export const PAGE_SIGNATURES = {
  captcha: [
    /validateCaptcha/i,
    /enter the characters you see below/i,
    /sorry, we just need to make sure you('|&#39;)re not a robot/i,
    /api-services-support@amazon\.com/i,
  ],
  notFound: [
    /looking for something\?/i,
    /not a functioning page on our site/i,
    /page not found/i,
  ],
  dogPage: [/sorry! something went wrong/i, /dogsofamazon/i],
} as const;
