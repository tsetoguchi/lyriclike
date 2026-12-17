// The small taps the phone plays in the iOS and Android apps. They mark a
// physical moment only: a held press opening a menu, a name or a peek, a
// finger sliding onto a menu item, a switch flipping, a bar button pressed,
// a save or share landing or failing, and each button of a quiet first
// visit popping in (quiet-start.js). Everything else stays silent, so these
// keep their meaning. Swipes are silent too: as with iOS's own Back swipe
// and sheet drag, a let-go goes by the finger's speed as much as its place,
// so no line along the way is worth a tick.
//
// The moments map to the system's own feedback (@capacitor/haptics):
//   tap      light impact            a switch flipping, Notebook or Create pressed, a peek let go
//   snap     medium impact           a held press opening a menu, a name or a peek
//   tick     selection changed       sliding onto a menu item
//   pop      medium impact           each first-visit button popping in, one per bubble
//   success  notification success    a share that landed
//   error    notification error      a share, remove or save that failed
// iOS plays a buzz soonest from a generator readied a moment before, so a
// gesture readies the one it may play as the finger touches (prepareTap,
// prepareSnap; preparePop just before the bubbles) and a request readies the result's (prepareResult). Only the
// iOS app's plugin can, through mobile/patches; elsewhere they do nothing.
// There is no switch in the app: the phone's own setting (System Haptics on
// iPhone) silences all of them, as it does for other apps. On the website,
// and wherever the plugin is missing, every call does nothing. No call ever
// throws.
(function defineHaptics(root) {
  'use strict';

  // A plugin call answers with a promise; a refused one must not surface as
  // an unhandled rejection, and a missing method must not throw.
  function quietly(call) {
    try {
      const result = call();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (error) {
      // A tap that can't play is not worth a broken gesture.
    }
  }

  // plugin: Capacitor's Haptics, or null for none. canPrepare: whether it
  // can ready its feedback ahead (the iOS app's, patched).
  function createHaptics({ plugin, canPrepare = false }) {
    // Selection feedback runs inside a start/end pair; the start readies the
    // generator, so a tick in the middle of a drag plays without delay.
    let isSelecting = false;

    function play(call) {
      if (plugin) quietly(call);
    }

    function prepare(call) {
      if (canPrepare) play(call);
    }

    function startTicks() {
      if (isSelecting) return;
      isSelecting = true;
      play(() => plugin.selectionStart());
    }

    function endTicks() {
      if (!isSelecting) return;
      isSelecting = false;
      play(() => plugin.selectionEnd());
    }

    function tick() {
      if (!isSelecting) startTicks();
      play(() => plugin.selectionChanged());
    }

    return {
      isAvailable: Boolean(plugin),
      tap: () => play(() => plugin.impact({ style: 'LIGHT' })),
      snap: () => play(() => plugin.impact({ style: 'MEDIUM' })),
      pop: () => play(() => plugin.impact({ style: 'MEDIUM' })),
      tick,
      startTicks,
      endTicks,
      success: () => play(() => plugin.notification({ type: 'SUCCESS' })),
      error: () => play(() => plugin.notification({ type: 'ERROR' })),
      prepareTap: () => prepare(() => plugin.prepareImpact({ style: 'LIGHT' })),
      prepareSnap: () => prepare(() => plugin.prepareImpact({ style: 'MEDIUM' })),
      preparePop: () => prepare(() => plugin.prepareImpact({ style: 'MEDIUM' })),
      // Success and error share one generator, so one call readies both.
      prepareResult: () => prepare(() => plugin.prepareNotification()),
    };
  }

  function isNativeApp() {
    const { Capacitor } = globalThis;
    return Boolean(Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
  }

  // Android's plugin has no calls to ready feedback with.
  function isIosApp() {
    const { Capacitor } = globalThis;
    return isNativeApp() && typeof Capacitor.getPlatform === 'function' && Capacitor.getPlatform() === 'ios';
  }

  function nativePlugin() {
    try {
      const plugins = globalThis.Capacitor.Plugins || {};
      return plugins.Haptics || null;
    } catch (error) {
      return null;
    }
  }

  const Haptics = { createHaptics };
  if (typeof module === 'object' && module.exports) {
    module.exports = Haptics;
    return;
  }

  root.AppHaptics = createHaptics({ plugin: isNativeApp() ? nativePlugin() : null, canPrepare: isIosApp() });
})(this);
