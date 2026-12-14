// Whether the page shows its phone layout. styles.css switches layouts with
// @media (max-width: 768px), and scripts ask the browser that same question
// here, so the two never disagree (window.innerWidth, rounded, could on a
// zoomed page). It asks afresh each time: inside a resize event, Safari still
// gives a kept query's old answer. Listen on MOBILE_VIEW_QUERY for the layout
// changing; its change event comes once the answer is new.

const MOBILE_VIEW_MEDIA = '(max-width: 768px)';
const MOBILE_VIEW_QUERY = window.matchMedia(MOBILE_VIEW_MEDIA);

function isMobileView() {
  return window.matchMedia(MOBILE_VIEW_MEDIA).matches;
}
