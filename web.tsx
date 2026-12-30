// The page: the microphone button beside the composer's Send. One press records, the next puts the words at the caret.

import { IconButton } from "@earendil-works/elanor-react";
import { defineFacet, reportError, Translations } from "@earendil-works/pi-roam/v1";
import { ErrorLine, StopCircleIcon, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { messages } from "./messages.ts";
import { MicIcon } from "./mic-icon.tsx";
import { type Answer, Dictation, type Failure } from "./own.ts";
import { dictatePlugin } from "./plugin.ts";
import { type Recording, record } from "./recording.ts";
import styles from "./web.module.css";

/** The longest recording, in seconds: a slow server still transcribes it before the route gives up. */
const MAX_SECONDS = 5 * 60;

// A constant: a hold is taken again when what it reads is another object.
const NO_READ = [] as const;

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "controls", part: dictatePlugin.id("button"), component: DictateButton });
	self.contribute(Translations, messages.translations);
});

type Trouble = "blocked" | "noMicrophone" | "insecure" | "silent" | "notSet" | "tooLarge" | "timeout" | "failed";

type State =
	| { readonly kind: "idle"; readonly trouble?: Trouble }
	| { readonly kind: "asking" }
	| { readonly kind: "recording"; readonly recording: Recording }
	| { readonly kind: "transcribing" };

/** Keyed by where the composer writes, so words spoken for one conversation never land in another. */
export function DictateButton(props: ComposerButtonProps) {
	const { workspace, session, conversation } = props.where;
	return <Dictate key={JSON.stringify([workspace, session, conversation])} {...props} />;
}

function Dictate({ insert, focus }: ComposerButtonProps) {
	const { t } = useMessages(messages);
	const [state, setState] = useState<State>({ kind: "idle" });
	const hold = useHeld(Dictation, {}, NO_READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { run } = useAction(held);
	const gone = useRef<AbortController>(undefined);
	useEffect(() => {
		const controller = new AbortController();
		gone.current = controller;
		return () => controller.abort();
	}, []);
	const wordsIn = async (audio: Blob, signal: AbortSignal): Promise<Answer> => {
		const address = await run((ctx) => {
			if (held === undefined) throw new Error("dictate: the server is out of reach");
			return held.plain.address({}, ctx);
		});
		if (address.kind === "done") return send(address.value.url, audio, signal);
		reportError(
			"dictate: no address to send a recording to",
			new Error(address.kind === "failed" ? address.error : "busy"),
		);
		return { kind: "failed", why: "failed" };
	};
	// A recording outlives the render it began in: what follows it uses the latest one's.
	const latest = useRef({ insert, wordsIn });
	useLayoutEffect(() => {
		latest.current = { insert, wordsIn };
	});

	const dictate = async () => {
		const { signal } = gone.current!;
		const end = (next: State) => {
			if (!signal.aborted) setState(next);
		};
		if (navigator.mediaDevices === undefined) return end({ kind: "idle", trouble: "insecure" });
		setState({ kind: "asking" });
		let recording: Recording;
		try {
			recording = await record(signal);
		} catch (error) {
			const blocked = error instanceof DOMException && error.name === "NotAllowedError";
			return end({ kind: "idle", trouble: blocked ? "blocked" : "noMicrophone" });
		}
		end({ kind: "recording", recording });
		const audio = await recording.ended;
		if (signal.aborted) return;
		setState({ kind: "transcribing" });
		const answer = await latest.current.wordsIn(audio, signal);
		if (signal.aborted) return;
		if (answer.kind === "text" && answer.text !== "") latest.current.insert(answer.text);
		setState({ kind: "idle", ...troubleOf(answer) });
	};

	if (state.kind === "recording") {
		const stop = () => {
			state.recording.stop();
			focus();
		};
		return (
			<>
				<Clock onEnd={state.recording.stop} />
				<IconButton
					aria-label={t("stop")}
					hierarchy="tertiary"
					onClick={stop}
					semantic="negative"
					title={t("stop")}
				>
					<StopCircleIcon />
				</IconButton>
			</>
		);
	}
	const label = t(state.kind === "transcribing" ? "transcribing" : "dictate");
	return (
		<>
			{state.kind === "idle" && state.trouble !== undefined ? <ErrorLine text={t(state.trouble)} /> : null}
			<IconButton
				aria-label={label}
				className={state.kind === "transcribing" ? styles.transcribing : undefined}
				disabled={state.kind !== "idle"}
				hierarchy="tertiary"
				onClick={() => void dictate()}
				title={label}
			>
				<MicIcon />
			</IconButton>
		</>
	);
}

/** How long the recording has lasted; calls `onEnd` once it is as long as one may be. */
function Clock({ onEnd }: { readonly onEnd: () => void }) {
	const { t } = useMessages(messages);
	const [seconds, setSeconds] = useState(0);
	useEffect(() => {
		const start = Date.now();
		const timer = setInterval(() => {
			const lasted = Math.floor((Date.now() - start) / 1000);
			setSeconds(lasted);
			if (lasted >= MAX_SECONDS) onEnd();
		}, 250);
		return () => clearInterval(timer);
	}, [onEnd]);
	return (
		<span className={styles.clock} role="timer">
			{t("lasted", seconds)}
		</span>
	);
}

async function send(url: string, audio: Blob, signal: AbortSignal): Promise<Answer> {
	try {
		const response = await fetch(url, { method: "POST", body: audio, signal });
		if (response.headers.get("content-type")?.startsWith("application/json") !== true) {
			reportError("dictate: a recording was refused", new Error(`${response.status} for type "${audio.type}"`));
			return { kind: "failed", why: response.status === 413 ? "too-large" : "failed" };
		}
		return (await response.json()) as Answer;
	} catch (error) {
		if (!signal.aborted) reportError("dictate: a recording could not be sent", error);
		return { kind: "failed", why: "failed" };
	}
}

const TROUBLES: Readonly<Record<Failure, Trouble>> = {
	"not-set": "notSet",
	"too-large": "tooLarge",
	timeout: "timeout",
	failed: "failed",
};

function troubleOf(answer: Answer): { readonly trouble?: Trouble } {
	if (answer.kind === "failed") return { trouble: TROUBLES[answer.why] ?? "failed" };
	return answer.text === "" ? { trouble: "silent" } : {};
}
