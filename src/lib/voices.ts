export const DEFAULT_VOICE = "en-GB-RyanNeural";

export const VOICE_OPTIONS = [
  { value: "en-GB-RyanNeural", label: "Ryan (British male — JARVIS style)" },
  { value: "en-GB-SoniaNeural", label: "Sonia (British female)" },
  { value: "en-US-GuyNeural", label: "Guy (American male)" },
  { value: "en-US-AriaNeural", label: "Aria (American female)" },
  { value: "en-IN-PrabhatNeural", label: "Prabhat (Indian male)" },
  { value: "en-AU-NatashaNeural", label: "Natasha (Australian female)" },
];

export const KNOWN_VOICES = new Set(VOICE_OPTIONS.map((v) => v.value));
