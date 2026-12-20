import type { SVGProps } from "react";
import {
	CARE_SYMBOL_VIEW_BOX,
	careSymbolVectors,
	type SymbolShape,
} from "../../../shared/care-symbol-vectors";

interface VectorProps extends Omit<SVGProps<SVGSVGElement>, "children"> {
	vectors?: readonly SymbolShape[];
	label?: string;
}

interface Props extends Omit<VectorProps, "vectors"> {
	symbolId: string;
}

export function CanvasSymbolSvg({
	vectors,
	label,
	className = "",
	...props
}: VectorProps) {
	return (
		<svg
			viewBox={CARE_SYMBOL_VIEW_BOX}
			className={className}
			role={label ? "img" : undefined}
			aria-hidden={label ? undefined : true}
			aria-label={label}
			focusable="false"
			{...props}
		>
			{vectors ? vectors.map(({ tag: Shape, attrs }, i) => {
				const {
					"stroke-width": strokeWidth,
					"stroke-linecap": strokeLinecap,
					"stroke-linejoin": strokeLinejoin,
					...shapeAttrs
				} = attrs;
				return (
					<Shape
						key={i}
						{...shapeAttrs}
						strokeWidth={strokeWidth}
						strokeLinecap={strokeLinecap}
						strokeLinejoin={strokeLinejoin}
					/>
				);
			}) : (
				<path d="M8 16h16M16 8v16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
			)}
		</svg>
	);
}

export function CareSymbolSvg({ symbolId, ...props }: Props) {
	return <CanvasSymbolSvg vectors={careSymbolVectors(symbolId)} {...props} />;
}
