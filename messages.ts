// The plugin's texts people read.

import { dictatePlugin } from "./plugin.ts";

/** Seconds as "0:05", "4:59". */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export const messages = dictatePlugin.messages({
	en: {
		dictate: "Dictate",
		stop: "Stop dictating",
		transcribing: "Transcribing…",
		lasted: (seconds: number) => clock(seconds),
		blocked: "The browser blocked the microphone",
		noMicrophone: "No microphone to record from",
		insecure: "Dictating needs Pi over HTTPS",
		silent: "No words heard",
		notSet: "No speech-to-text server is set",
		tooLarge: "The recording is too large",
		timeout: "Transcribing took too long",
		failed: "The recording wasn't transcribed",
	},
	de: {
		dictate: "Diktieren",
		stop: "Diktat beenden",
		transcribing: "Wird transkribiert…",
		lasted: (seconds: number) => clock(seconds),
		blocked: "Der Browser hat das Mikrofon blockiert",
		noMicrophone: "Kein Mikrofon zum Aufnehmen",
		insecure: "Diktieren braucht Pi über HTTPS",
		silent: "Keine Worte gehört",
		notSet: "Kein Spracherkennungsserver eingestellt",
		tooLarge: "Die Aufnahme ist zu groß",
		timeout: "Das Transkribieren hat zu lange gedauert",
		failed: "Die Aufnahme wurde nicht transkribiert",
	},
});
