// The microphone, as the browser records it.

/** Plenty for speech, and five minutes stay near 1 MB. */
const BITS_PER_SECOND = 32_000;

export type Recording = {
	/** Ends the recording. */
	readonly stop: () => void;
	/** The whole recording once it ended: by `stop`, or by the browser when it takes the microphone away. */
	readonly ended: Promise<Blob>;
};

/**
 * Asks for the microphone and starts recording it. Aborting `signal` lets the microphone go at any point, also while
 * the browser still asks the person. Rejects with the browser's own error, or the signal's reason.
 */
export async function record(signal: AbortSignal): Promise<Recording> {
	const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	const release = () => {
		for (const track of stream.getTracks()) track.stop();
	};
	try {
		signal.throwIfAborted();
		const recorder = new MediaRecorder(stream, { audioBitsPerSecond: BITS_PER_SECOND });
		const parts: Blob[] = [];
		const ended = new Promise<Blob>((resolve) => {
			recorder.ondataavailable = ({ data }) => parts.push(data);
			recorder.onstop = () => {
				release();
				// Not the recorder's own type: some browsers clear it when it stops.
				resolve(new Blob(parts, { type: parts[0]?.type ?? "" }));
			};
		});
		recorder.start();
		signal.addEventListener("abort", release, { once: true });
		return {
			stop: () => {
				if (recorder.state !== "inactive") recorder.stop();
			},
			ended,
		};
	} catch (error) {
		release();
		throw error;
	}
}
