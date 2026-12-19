// Whether the page shows its phone layout. styles.css switches layouts with
// @media (max-width: 768px), plus a phone turned on its side (short, landscape,
// touch), and scripts ask the browser that same question here, so the two
// never disagree (window.innerWidth, rounded, could on a zoomed page). It asks
// afresh each time: inside a resize event, Safari still gives a kept query's
// old answer. Listen on MOBILE_VIEW_QUERY for the layout changing; its change
// event comes once the answer is new.

// A phone on its side keeps the phone layout, with the rhymes beside the
// lyrics instead of over them (SIDEWAYS_VIEW_MEDIA).
const SIDEWAYS_VIEW_MEDIA = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
const MOBILE_VIEW_MEDIA = '(max-width: 768px), ' + SIDEWAYS_VIEW_MEDIA;
const MOBILE_VIEW_QUERY = window.matchMedia(MOBILE_VIEW_MEDIA);

function isMobileView() {
  return window.matchMedia(MOBILE_VIEW_MEDIA).matches;
}

// The rhymes open as a panel beside the lyrics rather than a screen over them.
function isSidewaysView() {
  return window.matchMedia(SIDEWAYS_VIEW_MEDIA).matches;
}
