/** Inline pre-paint script: apply the cached language before hydration (no flash). */
export const PREFS_BOOT_SCRIPT = `try{var l=localStorage.getItem("jarvis-ui-language");if(l){document.documentElement.lang=l;if(l==="ar")document.documentElement.dir="rtl";}}catch(e){}`;
