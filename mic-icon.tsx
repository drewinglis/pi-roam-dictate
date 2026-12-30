/** A microphone, drawn like Pi Roam's icons, whose set has none. */
export function MicIcon() {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			focusable="false"
			height={20}
			stroke="currentColor"
			strokeWidth={1.8}
			viewBox="0 0 24 24"
			width={20}
		>
			<rect height="11" rx="3" width="6" x="9" y="3" />
			<path d="M6 11v0.5a6 6 0 0 0 12 0V11M12 17.5V21" />
		</svg>
	);
}
