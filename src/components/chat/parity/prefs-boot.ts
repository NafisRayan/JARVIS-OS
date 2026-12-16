/* Shared between the server layout (inline pre-paint script) and AppPrefs. */
export const THEME_STORAGE = "jarvis-theme";

/** Inline pre-paint script: apply cached theme/lang before hydration (no flash). */
export const PREFS_BOOT_SCRIPT = `try{var t=localStorage.getItem("${THEME_STORAGE}");if(t)document.documentElement.dataset.theme=t;var l=localStorage.getItem("jarvis-ui-language");if(l){document.documentElement.lang=l;if(l==="ar")document.documentElement.dir="rtl";}}catch(e){}`;
