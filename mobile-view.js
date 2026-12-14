// Whether the page shows its phone layout. styles.css switches layouts with
// @media (max-width: 768px), and scripts ask the browser that same question
// here, so the two never disagree (window.innerWidth, rounded, could on a
// zoomed page). Listen on MOBILE_VIEW_QUERY for the layout changing.

const MOBILE_VIEW_QUERY = window.matchMedia('(max-width: 768px)');

function isMobileView() {
  return MOBILE_VIEW_QUERY.matches;
}
