import {
	findPresetIconDefinition,
	type PresetIconDefinition,
} from "../../../shared/canvas-preset-icons";
import { REGISTERED_MARK_VECTORS } from "../../../shared/care-symbol-vectors";
import { CanvasSymbolSvg, CareSymbolSvg } from "./CareSymbolSvg";

interface Props {
	presetIconId: string;
	className?: string;
	color?: string;
}

function LineGlyph({ def }: { def: PresetIconDefinition }) {
	if (def.id === "line_vertical") {
		return (
			<span
				className="mx-auto block h-full w-px bg-current"
				aria-hidden
			/>
		);
	}
	if (def.id === "line_dotted") {
		return (
			<span
				className="mx-auto block w-full border-t border-dashed border-current"
				aria-hidden
			/>
		);
	}
	return (
		<span
			className="mx-auto block w-full border-t border-current"
			aria-hidden
		/>
	);
}

export function PresetIconGlyph({ presetIconId, className = "", color }: Props) {
	const def = findPresetIconDefinition(presetIconId);
	const colorStyle = color ? { color } : undefined;
	if (!def) {
		return (
			<span className={`text-[8px] text-brown ${className}`}>?</span>
		);
	}
	if (def.category === "line") {
		return (
			<div
				className={`flex h-full w-full items-center justify-center ${className}`}
				style={colorStyle}
				title={def.label}
			>
				<LineGlyph def={def} />
			</div>
		);
	}
	if (def.id === "registered_mark") {
		return (
			<div
				className={`flex h-full w-full items-center justify-center ${className}`}
				style={colorStyle}
				title={def.label}
			>
				<CanvasSymbolSvg
					vectors={REGISTERED_MARK_VECTORS}
					label={def.label}
					className="h-full w-full"
				/>
			</div>
		);
	}
	if (def.category === "care") {
		return (
			<div
				className={`flex h-full w-full items-center justify-center ${className}`}
				style={colorStyle}
				title={def.label}
			>
				<CareSymbolSvg
					symbolId={def.id.slice("care_".length)}
					label={def.label}
					className="h-full w-full"
				/>
			</div>
		);
	}
	return (
		<div
			className={`flex h-full w-full items-center justify-center text-center text-[0.55em] font-medium leading-tight ${className}`}
			style={colorStyle}
			title={def.label}
		>
			{def.glyph}
		</div>
	);
}