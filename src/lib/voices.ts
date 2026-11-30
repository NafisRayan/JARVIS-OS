export const DEFAULT_VOICE = "bm_daniel";

export const VOICE_OPTIONS = [
  { value: "bm_daniel", name: "Daniel", desc: "British male — JARVIS style" },
  { value: "bm_george", name: "George", desc: "British male" },
  { value: "bf_emma", name: "Emma", desc: "British female" },
  { value: "am_michael", name: "Michael", desc: "American male" },
  { value: "af_heart", name: "Heart", desc: "American female" },
  { value: "am_adam", name: "Adam", desc: "American male" },
];

export const KNOWN_VOICES = new Set(VOICE_OPTIONS.map((v) => v.value));
