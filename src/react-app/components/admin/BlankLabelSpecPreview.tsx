import type { ProductTemplateRecord } from "../../../shared/template-admin";
import { resolveBlankLabelFacePreview } from "../../../shared/blank-label-face-preview";
import {
	buildBlankLabelPreview,
	installMarker,
	resolveSchematicFaceLayout,
	schematicDisplayScale,
	schematicFoldLineGapMm,
	splitPreviewLinesForFaceGap,
} from "../../../shared/blank-label-preview";
import {
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_LABELS,
	WOVEN_FOLD_LABELS,
	foldFixPairHint,
	isRecommendedFix,
	isWeakRecommendedFix,
} from "../../../shared/woven-taxonomy";
import { GUIDE_COLORS } from "../../../shared/guide-legend";
import { GuideLegend } from "../GuideLegend";
import { BlankLabelSchematicFace } from "./BlankLabelSchematicFace";

interface BlankLabelSpecPreviewProps {
	template: ProductTemplateRecord;
}

/** 后台空白标示意图：规格线稿 + 标面内容 + 安装位置，随表单即时更新。 */
export function BlankLabelSpecPreview({ template }: BlankLabelSpecPreviewProps) {
	const model = buildBlankLabelPreview(template);
	const face = resolveBlankLabelFacePreview(
		template.materialType,
		template.preview?.brandMark ?? template.name,
		template.sewingSpec,
		template.preview,
	);
	const faceLayout = resolveSchematicFaceLayout(
		template.materialType,
		template.sewingSpec,
		model,
	);
	const maxW = 360;
	const maxH = 420;
	const scale = schematicDisplayScale(model, maxW, maxH);
	const faceClipId = `schematic-face-${template.id.replace(/\W/g, "")}`;
	const bodyW = model.widthMm * scale;
	const bodyH = model.heightMm * scale;
	const padL = 68;
	const padR = 78;
	const padT = 24;
	const padB = 52;
	const svgW = bodyW + padL + padR;
	const svgH = bodyH + padT + padB;
	const hint = foldFixPairHint(model.fold, model.fix);
	const tier = isRecommendedFix(model.fold, model.fix)
		? "常见搭配"
		: isWeakRecommendedFix(model.fold, model.fix)
			? "较少见"
			: "不常见组合";
	const marker = installMarker(model.install);

	const x = (mm: number) => padL + mm * scale;
	const y = (mm: number) => padT + mm * scale;
	const foldLinesToDraw = faceLayout.printable
		? splitPreviewLinesForFaceGap(
				model.foldLines,
				schematicFoldLineGapMm(faceLayout.region),
			)
		: model.foldLines;
	const labelOriginPx = { x: padL, y: padT };
	const clampedFold =
		model.foldBands.length > 0 &&
		model.foldBackMm > (model.foldBands[0]?.w ?? 0) + 0.05;
	const firstSeamZone = model.seamZones[0];
	const effectiveSeamDepth = firstSeamZone
		? Math.min(firstSeamZone.w, firstSeamZone.h)
		: 0;
	const clampedSeam =
		Boolean(firstSeamZone) &&
		model.seamAllowanceMm > effectiveSeamDepth + 0.05;
	const hasClampWarning = clampedFold || clampedSeam;
	const legendKeys: Array<"seam" | "fold" | "pip" | "safeArea"> = [
		"seam",
		"fold",
		...(model.sizePipMm > 0 ? (["pip"] as const) : []),
		"safeArea",
	];

	return (
		<div
			className="space-y-2 rounded-[var(--radius-sm)] border border-line bg-paper p-3"
			data-blank-preview=""
			data-blank-design-preview=""
			data-material-type={template.materialType}
			data-label-kind={model.labelKind}
			data-fold={model.fold}
			data-fix={model.fix}
			data-install={model.install}
			data-width={String(model.widthMm)}
			data-height={String(model.heightMm)}
			data-fold-back={String(model.foldBackMm)}
			data-size-pip={String(model.sizePipMm)}
			data-seam={String(model.seamAllowanceMm)}
			data-printable={faceLayout.printable ? "true" : "false"}
		>
			<p className="text-[length:var(--text-mark)] text-brown">
				{WOVEN_FOLD_LABELS[model.fold]} · {FIX_METHOD_LABELS[model.fix]}
				<span className="ml-1 text-moss">· {tier}</span>
			</p>
			{hint ? (
				<p className="text-[length:var(--text-meta)] text-brown">{hint}</p>
			) : null}
			<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6.5rem]">
				<svg
					viewBox={`0 0 ${svgW} ${svgH}`}
					width="100%"
					role="img"
					aria-label={`空白标示意图 ${model.summary}`}
					className="max-h-[24rem] overflow-visible text-brick"
				>
					<defs>
						{faceLayout.printable ? (
							<clipPath id={faceClipId}>
								<rect
									x={x(faceLayout.inner.x)}
									y={y(faceLayout.inner.y)}
									width={faceLayout.inner.w * scale}
									height={faceLayout.inner.h * scale}
								/>
							</clipPath>
						) : null}
					</defs>
					<rect
						data-spec-label-body=""
						x={x(0)}
						y={y(0)}
						width={bodyW}
						height={bodyH}
						fill="var(--color-paper)"
						stroke="currentColor"
						strokeWidth={1.2}
					/>
					{model.foldBands.map((band, i) => (
						<rect
							key={`band-${i}`}
							x={x(band.x)}
							y={y(band.y)}
							width={band.w * scale}
							height={band.h * scale}
							fill={GUIDE_COLORS.fold.fill}
							stroke={GUIDE_COLORS.fold.stroke}
							strokeDasharray={GUIDE_COLORS.fold.dasharray}
							strokeWidth={0.9}
						/>
					))}
					{model.pressZone ? (
						<rect
							x={x(model.pressZone.x)}
							y={y(model.pressZone.y)}
							width={model.pressZone.w * scale}
							height={model.pressZone.h * scale}
							fill="color-mix(in srgb, var(--color-ochre) 22%, transparent)"
							stroke="var(--color-ochre)"
							strokeDasharray="3 2"
						/>
					) : null}
					{model.seamZones.map((zone, i) => (
						<rect
							key={`seam-zone-${i}`}
							x={x(zone.x)}
							y={y(zone.y)}
							width={zone.w * scale}
							height={zone.h * scale}
							fill={GUIDE_COLORS.seam.fill}
						/>
					))}
					{model.seamLines.map((line, i) => (
						<line
							key={`seam-${i}`}
							x1={x(line.x1)}
							y1={y(line.y1)}
							x2={x(line.x2)}
							y2={y(line.y2)}
							stroke={GUIDE_COLORS.seam.stroke}
							strokeDasharray={GUIDE_COLORS.seam.dasharray}
							strokeWidth={0.95}
						/>
					))}
					{model.pipLine ? (
						<line
							x1={x(model.pipLine.x1)}
							y1={y(model.pipLine.y1)}
							x2={x(model.pipLine.x2)}
							y2={y(model.pipLine.y2)}
							stroke={GUIDE_COLORS.pip.stroke}
							strokeDasharray={GUIDE_COLORS.pip.dasharray}
							strokeWidth={1}
						/>
					) : null}
					{faceLayout.printable ? (
						<>
							<rect
								data-spec-safe-area=""
								x={x(faceLayout.region.x)}
								y={y(faceLayout.region.y)}
								width={faceLayout.region.w * scale}
								height={faceLayout.region.h * scale}
								fill="none"
								stroke={GUIDE_COLORS.safeArea.stroke}
								strokeOpacity={0.9}
								strokeDasharray={GUIDE_COLORS.safeArea.dasharray}
								strokeWidth={0.9}
							/>
							<g clipPath={`url(#${faceClipId})`}>
								<BlankLabelSchematicFace
									materialType={template.materialType}
									face={face}
									innerMm={faceLayout.inner}
									scale={scale}
									labelOriginPx={labelOriginPx}
								/>
							</g>
						</>
					) : null}
					{foldLinesToDraw.map((line, i) => (
						<line
							key={`fold-${i}`}
							x1={x(line.x1)}
							y1={y(line.y1)}
							x2={x(line.x2)}
							y2={y(line.y2)}
							stroke={GUIDE_COLORS.fold.stroke}
							strokeDasharray={GUIDE_COLORS.fold.creaseDasharray}
							strokeWidth={1.1}
						/>
					))}
					<DimH
						x1={x(0)}
						x2={x(model.widthMm)}
						y={y(model.heightMm) + 18}
						label={`${model.widthMm} mm`}
					/>
					<DimV
						x={x(0) - 18}
						y1={y(0)}
						y2={y(model.heightMm)}
						label={`${model.heightMm} mm`}
					/>
					{model.foldLabel ? (
						<text
							x={x(0)}
							y={padT - 8}
							fill={GUIDE_COLORS.fold.stroke}
							fontSize={9}
						>
							{model.foldLabel}
						</text>
					) : null}
					{model.seamAllowanceMm > 0 && model.sewEdge !== "none" ? (
						<text
							x={x(0)}
							y={y(model.heightMm) + 42}
							fill={GUIDE_COLORS.seam.stroke}
							fontSize={9}
						>
							缝份 {model.seamAllowanceMm} mm
						</text>
					) : null}
					{model.sizePipMm > 0 ? (
						<text
							x={x(model.widthMm) + 8}
							y={y(model.sizePipMm) + 3}
							fill={GUIDE_COLORS.pip.stroke}
							fontSize={9}
						>
							可见高 {model.sizePipMm} mm
						</text>
					) : null}
				</svg>
				<div className="flex flex-col items-center justify-center space-y-1">
					<svg
						viewBox="0 0 200 220"
						className="h-28 w-full text-brown"
						role="img"
						aria-label={`${INSTALL_PLACEMENT_LABELS[model.install]} 安装位置示意`}
					>
						<path
							d="M40 55 L100 30 L160 55 L175 85 L160 200 L40 200 L25 85 Z"
							fill="var(--color-paper)"
							stroke="currentColor"
							strokeWidth="2"
						/>
						<path
							d="M100 30 L100 95"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeDasharray="4 4"
						/>
						<rect
							x={marker.x}
							y={marker.y}
							width={marker.w}
							height={marker.h}
							fill="var(--color-moss)"
							fillOpacity={0.35}
							stroke="var(--color-brick)"
						/>
					</svg>
					<p className="text-center text-[length:var(--text-mark)] text-brown">
						{INSTALL_PLACEMENT_LABELS[model.install]}
					</p>
				</div>
			</div>
			{hasClampWarning ? (
				<p
					role="status"
					className="rounded-[var(--radius-sm)] border border-ochre/40 bg-ai px-2.5 py-1.5 text-[length:var(--text-mark)] text-brown"
					data-spec-clamp-warning=""
				>
					注意：输入的折位/缝份已超出成品安全比例上限，示意图按上限折算显示，请核对成品尺寸或调小余量。
				</p>
			) : null}
			{!faceLayout.printable && faceLayout.reason ? (
				<p
					role="status"
					className="text-[length:var(--text-mark)] text-brick"
					data-schematic-no-printable=""
				>
					{faceLayout.reason}
				</p>
			) : null}
			<p className="text-[length:var(--text-meta)] text-ink">{model.summary}</p>
			<p className="text-[length:var(--text-mark)] text-brown">
				成品轮廓内为可印区与标面示意；轮廓外为成品尺寸、折位与缝份标注；右侧为成衣安装位置。
			</p>
			<GuideLegend compact keys={legendKeys} className="pt-0.5" />
		</div>
	);
}

function DimH({
	x1,
	x2,
	y,
	label,
}: {
	x1: number;
	x2: number;
	y: number;
	label: string;
}) {
	return (
		<g fill="none" stroke="#b91c1c" strokeWidth={0.7}>
			<line x1={x1} y1={y} x2={x2} y2={y} />
			<line x1={x1} y1={y - 3} x2={x1} y2={y + 3} />
			<line x1={x2} y1={y - 3} x2={x2} y2={y + 3} />
			<text
				x={(x1 + x2) / 2}
				y={y + 12}
				textAnchor="middle"
				fill="#b91c1c"
				stroke="none"
				fontSize={9}
			>
				{label}
			</text>
		</g>
	);
}

function DimV({
	x,
	y1,
	y2,
	label,
}: {
	x: number;
	y1: number;
	y2: number;
	label: string;
}) {
	return (
		<g fill="none" stroke="#b91c1c" strokeWidth={0.7}>
			<line x1={x} y1={y1} x2={x} y2={y2} />
			<line x1={x - 3} y1={y1} x2={x + 3} y2={y1} />
			<line x1={x - 3} y1={y2} x2={x + 3} y2={y2} />
			<text
				x={x - 6}
				y={(y1 + y2) / 2}
				textAnchor="end"
				fill="#b91c1c"
				stroke="none"
				fontSize={9}
			>
				{label}
			</text>
		</g>
	);
}
