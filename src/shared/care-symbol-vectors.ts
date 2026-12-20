/** Canvas and factory artwork share local, font-independent SVG geometry. */
export type SymbolShape = {
	tag: "path" | "rect" | "circle";
	attrs: Readonly<Record<string, string | number>> & {
		"stroke-width"?: number;
		"stroke-linecap"?: "round";
		"stroke-linejoin"?: "round";
	};
};

export const CARE_SYMBOL_VIEW_BOX = "0 0 32 32";

const stroke = {
	fill: "none",
	stroke: "currentColor",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
} as const;

function path(d: string, width = 2.2): SymbolShape {
	return { tag: "path", attrs: { d, ...stroke, "stroke-width": width } };
}

function circle(cx: number, cy: number, r: number, filled = false): SymbolShape {
	return {
		tag: "circle",
		attrs: filled
			? { cx, cy, r, fill: "currentColor" }
			: { cx, cy, r, ...stroke, "stroke-width": 2.2 },
	};
}

const cross = [path("M5 5 27 27M27 5 5 27")];
const wash = [
	path("M4 10h24l-2.4 15H6.4L4 10Z"),
	path("M3 8c2.2-2 4.3 2 6.5 0s4.3 2 6.5 0 4.3 2 6.5 0 4.3 2 6.5 0"),
];
const triangle = [path("M16 5 28 26H4L16 5Z")];
const square: SymbolShape[] = [{
	tag: "rect",
	attrs: { x: 5, y: 5, width: 22, height: 22, ...stroke, "stroke-width": 2.2 },
}];
const iron = [path("M5 23h22c-1.4-7.5-5.2-11-12.5-11H8.2L5 23ZM8.2 12V8h7.5")];
const dryClean = [circle(16, 16, 11)];

function dots(count: number): SymbolShape[] {
	const xs = count === 1 ? [16] : count === 2 ? [12, 20] : [9.5, 16, 22.5];
	return xs.map((x) => circle(x, 17, 1.7, true));
}

function tumble(count: number): SymbolShape[] {
	return [...square, circle(16, 16, 8), ...dots(count)];
}

// Small stroke glyphs are part of the symbol paths, not editable text.
const digits: Record<string, string> = {
	"0": "M0 16.7a2 2 0 0 1 4 0v2.6a2 2 0 0 1-4 0z",
	"3": "M0 15.1Q4 13.7 4 16.4Q4 18 1.3 18Q4 18 4 19.7Q4 22.3 0 21",
	"4": "M3 21.3v-6.6L0 19h4.2",
	"5": "M4 14.7H.5L0 17.9Q4 16.6 4 19.5Q4 22.3 0 21",
	"6": "M3.9 14.7Q0 14.2 0 19.2a2 2 0 1 0 2-2Q.5 17.2 0 18.5",
	"9": "M.1 21.3Q4 21.8 4 16.8a2 2 0 1 0-2 2Q3.5 18.8 4 17.5",
};

function washTemperature(temperature: string): SymbolShape[] {
	return [
		...wash,
		...[...temperature].map((digit, i) => {
			const glyph = path(digits[digit], 1.3);
			return { ...glyph, attrs: { ...glyph.attrs, transform: `translate(${10.9 + 6.2 * i} 0)` } };
		}),
	];
}

const byId = new Map<string, readonly SymbolShape[]>([
	...["30", "40", "50", "60", "95"].map(
		(t) => [`wash_${t}`, washTemperature(t)] as const,
	),
	["hand_wash", [...wash, path("M11 20c1.8-2 3.2-3.8 4.1-6.1.4-1.1 1.8-.7 1.5.5l-.7 2.5 3.4-5.8c.7-1.1 2.2-.2 1.5.9l-2.3 4 3-3.4c.9-1 2.2.2 1.3 1.1l-2.7 3 2.6-1.8c1-.7 2 .7 1 1.5l-5.8 5.2c-2.3 2.1-5.1 1.1-6.9-1.6Z")]],
	["no_wash", [...wash, ...cross]],
	["bleach_any", triangle],
	["bleach_non_chlorine", [...triangle, path("m9 24 8-14M15 26l6-11")]],
	["no_bleach", [...triangle, ...cross]],
	["tumble_high", tumble(3)],
	["tumble_medium", tumble(2)],
	["tumble_low", tumble(1)],
	["no_tumble", [...tumble(2), ...cross]],
	["line_dry", [...square, path("M16 7v18")]],
	["drip_dry", [...square, path("M11 7v18M16 7v18M21 7v18")]],
	["lay_flat", [...square, path("M7 16h18")]],
	["dry_in_shade", [...square, path("M16 7v18M6 11 11 6M6 16 16 6")]],
	["iron_high", [...iron, ...dots(3)]],
	["iron_medium", [...iron, ...dots(2)]],
	["iron_low", [...iron, ...dots(1)]],
	["no_iron", [...iron, ...cross]],
	["dry_clean", dryClean],
	["dryclean_P", [...dryClean, path("M13 21v-10h3.5c4.5 0 4.5 5 0 5H13", 1.8)]],
	["dryclean_F", [...dryClean, path("M13 21v-10h6.5M13 16h5", 1.8)]],
	["no_dryclean", [...dryClean, ...cross]],
	["no_wring", [path("M7 11c5-4 13-4 18 0-5 3-5 7 0 10-5 4-13 4-18 0 5-3 5-7 0-10Z"), ...cross]],
]);

export function careSymbolVectors(id: string): readonly SymbolShape[] | undefined {
	return byId.get(id);
}

export const REGISTERED_MARK_VECTORS = [
	circle(16, 16, 13.8),
	path("M11.5 23V9h5c6 0 6 7 0 7h-5m5 0 4.8 7", 2),
];
