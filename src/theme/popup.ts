// Shared look for every pop-up (bottom sheets and centered dialogs) so they render
// the same on iOS and Android.
//
// Rules this file encodes:
//  - One backdrop colour for all pop-ups.
//  - No `elevation` / `shadow*` on pop-up surfaces. iOS draws shadows and Android
//    draws elevation completely differently (Android even ignores them on
//    transparent views), so the dimmed backdrop does the visual separation instead.
//  - Transparent <Modal>s must set `statusBarTranslucent` so the backdrop also dims
//    the status bar on Android, as it does on iOS.

export const POPUP_BACKDROP = 'rgba(15, 23, 42, 0.6)';
export const SHEET_RADIUS = 24;
export const SHEET_MAX_HEIGHT = '90%';

// Spread onto every transparent <Modal> that is used as a pop-up.
// (Centered dialogs may also add `navigationBarTranslucent`; bottom sheets must
// not unless they pad for the bottom safe-area inset themselves.)
export const popupModalProps = {
    transparent: true,
    statusBarTranslucent: true,
} as const;

export const sheetHandle = {
    alignSelf: 'center' as const,
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
};
