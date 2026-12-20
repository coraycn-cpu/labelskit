import type { SVGProps } from "react";

interface Props extends Omit<SVGProps<SVGSVGElement>, "children"> {
	symbolId: string;
	label?: string;
}

const strokeProps = {
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 2.2,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};

function Cross() {
	return (
		<>
			<path d="M5 5 27 27" {...strokeProps} />
			<path d="M27 5 5 27" {...strokeProps} />
		</>
	);
}

function Dots({ count }: { count: number }) {
	const xs =
		count === 1 ? [16] : count === 2 ? [12, 20] : [9.5, 16, 22.5];
	return (
		<>
			{xs.map((x) => (
				<circle key={x} cx={x} cy="17" r="1.7" fill="currentColor" />
			))}
		</>
	);
}

function WashTub({
	temperature,
	hand = false,
}: {
	temperature?: string;
	hand?: boolean;
}) {
	return (
		<>
			<path d="M4 10h24l-2.4 15H6.4L4 10Z" {...strokeProps} />
			<path d="M3 8c2.2-2 4.3 2 6.5 0s4.3 2 6.5 0 4.3 2 6.5 0 4.3 2 6.5 0" {...strokeProps} />
			{temperature ? (
				<text
					x="16"
					y="21.5"
					textAnchor="middle"
					fontSize="8.5"
					fontFamily="Arial, sans-serif"
					fontWeight="700"
					fill="currentColor"
				>
					{temperature}
				</text>
			) : null}
			{hand ? (
				<path d="M11 20c1.8-2 3.2-3.8 4.1-6.1.4-1.1 1.8-.7 1.5.5l-.7 2.5 3.4-5.8c.7-1.1 2.2-.2 1.5.9l-2.3 4 3-3.4c.9-1 2.2.2 1.3 1.1l-2.7 3 2.6-1.8c1-.7 2 .7 1 1.5l-5.8 5.2c-2.3 2.1-5.1 1.1-6.9-1.6Z" {...strokeProps} />
			) : null}
		</>
	);
}

function DrySquare({
	mode,
	dots,
}: {
	mode?: "line" | "drip" | "flat" | "shade";
	dots?: number;
}) {
	return (
		<>
			<rect x="5" y="5" width="22" height="22" {...strokeProps} />
			{dots ? (
				<>
					<circle cx="16" cy="16" r="8" {...strokeProps} />
					<Dots count={dots} />
				</>
			) : null}
			{mode === "line" ? <path d="M16 7v18" {...strokeProps} /> : null}
			{mode === "drip" ? (
				<>
					<path d="M11 7v18M16 7v18M21 7v18" {...strokeProps} />
				</>
			) : null}
			{mode === "flat" ? <path d="M7 16h18" {...strokeProps} /> : null}
			{mode === "shade" ? (
				<>
					<path d="M16 7v18" {...strokeProps} />
					<path d="m6 11 5-5M6 16 16 6" {...strokeProps} />
				</>
			) : null}
		</>
	);
}

function Iron({ dots }: { dots?: number }) {
	return (
		<>
			<path d="M5 23h22c-1.4-7.5-5.2-11-12.5-11H8.2L5 23Z" {...strokeProps} />
			<path d="M8.2 12V8h7.5" {...strokeProps} />
			{dots ? <Dots count={dots} /> : null}
		</>
	);
}

function DryClean({ letter }: { letter?: string }) {
	return (
		<>
			<circle cx="16" cy="16" r="11" {...strokeProps} />
			{letter ? (
				<text
					x="16"
					y="20"
					textAnchor="middle"
					fontSize="12"
					fontFamily="Arial, sans-serif"
					fontWeight="700"
					fill="currentColor"
				>
					{letter}
				</text>
			) : null}
		</>
	);
}

function Symbol({ id }: { id: string }) {
	if (id.startsWith("wash_")) {
		return <WashTub temperature={id.slice(5)} />;
	}
	switch (id) {
		case "hand_wash":
			return <WashTub hand />;
		case "no_wash":
			return (
				<>
					<WashTub />
					<Cross />
				</>
			);
		case "bleach_any":
			return <path d="M16 5 28 26H4L16 5Z" {...strokeProps} />;
		case "bleach_non_chlorine":
			return (
				<>
					<path d="M16 5 28 26H4L16 5Z" {...strokeProps} />
					<path d="m9 24 8-14M15 26l6-11" {...strokeProps} />
				</>
			);
		case "no_bleach":
			return (
				<>
					<path d="M16 5 28 26H4L16 5Z" {...strokeProps} />
					<Cross />
				</>
			);
		case "tumble_high":
			return <DrySquare dots={3} />;
		case "tumble_medium":
			return <DrySquare dots={2} />;
		case "tumble_low":
			return <DrySquare dots={1} />;
		case "no_tumble":
			return (
				<>
					<DrySquare dots={2} />
					<Cross />
				</>
			);
		case "line_dry":
			return <DrySquare mode="line" />;
		case "drip_dry":
			return <DrySquare mode="drip" />;
		case "lay_flat":
			return <DrySquare mode="flat" />;
		case "dry_in_shade":
			return <DrySquare mode="shade" />;
		case "iron_high":
			return <Iron dots={3} />;
		case "iron_medium":
			return <Iron dots={2} />;
		case "iron_low":
			return <Iron dots={1} />;
		case "no_iron":
			return (
				<>
					<Iron />
					<Cross />
				</>
			);
		case "dry_clean":
			return <DryClean />;
		case "dryclean_P":
			return <DryClean letter="P" />;
		case "dryclean_F":
			return <DryClean letter="F" />;
		case "no_dryclean":
			return (
				<>
					<DryClean />
					<Cross />
				</>
			);
		case "no_wring":
			return (
				<>
					<path d="M7 11c5-4 13-4 18 0-5 3-5 7 0 10-5 4-13 4-18 0 5-3 5-7 0-10Z" {...strokeProps} />
					<Cross />
				</>
			);
		default:
			return <path d="M8 16h16M16 8v16" {...strokeProps} />;
	}
}

export function CareSymbolSvg({
	symbolId,
	label,
	className = "",
	...props
}: Props) {
	return (
		<svg
			viewBox="0 0 32 32"
			className={className}
			role={label ? "img" : undefined}
			aria-hidden={label ? undefined : true}
			aria-label={label}
			focusable="false"
			{...props}
		>
			<Symbol id={symbolId} />
		</svg>
	);
}
