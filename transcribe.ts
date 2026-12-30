import type { Settings } from "./settings.ts";

/** Servers tell a recording's format by its file name. */
const EXTENSIONS: Readonly<Record<string, string>> = {
	"audio/webm": "webm",
	"audio/mp4": "m4a",
	"audio/ogg": "ogg",
	"audio/wav": "wav",
};

/** Whether `type` is one a browser records in. */
export const isRecording = (type: string): boolean => bare(type) in EXTENSIONS;

const bare = (type: string) => type.split(";")[0]!.trim().toLowerCase();

/** The words in `audio`, a recording of `type`; throws with the server's reason when it gives none. */
export async function transcribe(
	{ url }: Settings,
	audio: Uint8Array<ArrayBuffer>,
	type: string,
	signal: AbortSignal,
): Promise<string> {
	const form = new FormData();
	form.set("file", new File([audio], `speech.${EXTENSIONS[bare(type)]}`, { type: bare(type) }));
	// The API requires a model. Servers with one model ignore its name; this is the one most others know.
	form.set("model", "whisper-1");
	form.set("response_format", "json");
	const response = await fetch(`${url}/audio/transcriptions`, {
		method: "POST",
		body: form,
		redirect: "error",
		signal,
	});
	const text = await response.text();
	if (!response.ok) throw new Error(`it answered ${response.status}: ${text.trim().slice(0, 300)}`);
	const answer: unknown = JSON.parse(text);
	if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string")
		throw new Error("its answer has no text");
	return answer.text.trim();
}
