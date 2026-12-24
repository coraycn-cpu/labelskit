/**
 * 画布文字排版：字体 / 字号(mm) / 加粗 / 颜色。
 * 客户样式写在 ItemContent.textStyles；公司预设可选写入 companyPresetContent.textStyles。
 */

export type TextStyleField =
	| "logoText"
	| "logoNote"
	| "brandName"
	| "composition"
	| "careTextZh"
	| "sizeLabel";

export interface TextStyle {
	/** LABEL_FONT_CATALOG 中的 id；未知 id 回退 system-sans */
	fontFamily?: string;
	/** 成品可视字高（mm），画布按 CANVAS_PX_PER_MM 换算 */
	fontSizeMm?: number;
	bold?: boolean;
	/** #RRGGBB */
	color?: string;
}

export interface LabelFontOption {
	id: string;
	label: string;
	/** CSS font-family 栈；预留后续自定义 fontUrl */
	cssFamily: string;
	/** 扩展位：远程字体 URL（MVP 未用） */
	fontUrl?: string;
}

/** MVP：系统 / Web 安全字体 + 少量常见中西文；结构可扩 fontUrl */
export const LABEL_FONT_CATALOG: readonly LabelFontOption[] = [
	{
		id: "system-sans",
		label: "系统无衬线",
		cssFamily:
			"system-ui, -apple-system, 'Segoe UI', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif",
	},
	{
		id: "system-serif",
		label: "系统衬线",
		cssFamily:
			"Georgia, 'Times New Roman', 'Noto Serif SC', 'Songti SC', serif",
	},
	{
		id: "arial",
		label: "Arial",
		cssFamily: "Arial, Helvetica, 'Noto Sans SC', sans-serif",
	},
	{
		id: "helvetica",
		label: "Helvetica",
		cssFamily: "Helvetica, Arial, 'Noto Sans SC', sans-serif",
	},
	{
		id: "times",
		label: "Times",
		cssFamily: "'Times New Roman', Times, 'Noto Serif SC', serif",
	},
	{
		id: "georgia",
		label: "Georgia",
		cssFamily: "Georgia, 'Noto Serif SC', serif",
	},
	{
		id: "courier",
		label: "等宽",
		cssFamily: "'Courier New', Courier, monospace",
	},
	{
		id: "yahei",
		label: "微软雅黑",
		cssFamily:
			"'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif",
	},
	{
		id: "simsun",
		label: "宋体",
		cssFamily: "SimSun, 'Songti SC', 'Noto Serif SC', serif",
	},
	{
		id: "impact",
		label: "Impact",
		cssFamily: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
	},
] as const;

export const TEXT_STYLE_FIELDS: readonly TextStyleField[] = [
	"logoText",
	"brandName",
	"composition",
	"careTextZh",
	"sizeLabel",
	"logoNote",
] as const;

export const TEXT_STYLE_FIELD_LABELS: Record<TextStyleField, string> = {
	logoText: "Logo 文字",
	logoNote: "Logo 备注",
	brandName: "品牌名",
	composition: "成分",
	careTextZh: "中文护理",
	sizeLabel: "尺码文案",
};

/** 画布常用字色（与 Visual C 对齐，避免紫/霓虹） */
export const TEXT_COLOR_SWATCHES: readonly { value: string; label: string }[] =
	[
		{ value: "#252422", label: "墨色" },
		{ value: "#4B3830", label: "深棕" },
		{ value: "#FFFFFF", label: "白" },
		{ value: "#FBFAF6", label: "纸白" },
		{ value: "#A24F3F", label: "砖红" },
		{ value: "#536457", label: "苔绿" },
		{ value: "#B48645", label: "赭石" },
		{ value: "#1A1A1A", label: "近黑" },
	];

export const DEFAULT_TEXT_STYLE: Required<
	Pick<TextStyle, "fontFamily" | "fontSizeMm" | "bold" | "color">
> = {
	fontFamily: "system-sans",
	fontSizeMm: 2,
	bold: false,
	color: "#252422",
};

const FIELD_DEFAULT_SIZE_MM: Record<TextStyleField, number> = {
	logoText: 2.4,
	brandName: 1.8,
	composition: 1.4,
	careTextZh: 1.25,
	sizeLabel: 3.2,
	logoNote: 1.5,
};

export type TextStylesMap = Partial<Record<TextStyleField, TextStyle>>;

export function isTextStyleField(value: string): value is TextStyleField {
	return (TEXT_STYLE_FIELDS as readonly string[]).includes(value);
}

export function resolveFontOption(fontId: string | undefined): LabelFontOption {
	const id = fontId?.trim() || DEFAULT_TEXT_STYLE.fontFamily;
	return (
		LABEL_FONT_CATALOG.find((f) => f.id === id) ??
		LABEL_FONT_CATALOG[0]!
	);
}

export function defaultTextStyleForField(field: TextStyleField): TextStyle {
	return {
		fontFamily: DEFAULT_TEXT_STYLE.fontFamily,
		fontSizeMm: FIELD_DEFAULT_SIZE_MM[field],
		bold: field === "logoText" || field === "sizeLabel",
		color: DEFAULT_TEXT_STYLE.color,
	};
}

/** 客户样式覆盖公司预设样式，再回落到字段默认 */
export function resolveTextStyle(
	customerStyles: TextStylesMap | undefined,
	companyStyles: TextStylesMap | undefined,
	field: TextStyleField,
): Required<TextStyle> {
	const base = defaultTextStyleForField(field);
	const company = companyStyles?.[field];
	const customer = customerStyles?.[field];
	const merged: TextStyle = {
		...base,
		...company,
		...customer,
	};
	return {
		fontFamily: merged.fontFamily ?? base.fontFamily!,
		fontSizeMm: merged.fontSizeMm ?? base.fontSizeMm!,
		bold: merged.bold ?? base.bold!,
		color: merged.color ?? base.color!,
	};
}

/** 深度合并单字段样式；传 null 可清除该字段客户样式 */
export function mergeTextStylesMap(
	current: TextStylesMap | undefined,
	patch: TextStylesMap | Partial<Record<TextStyleField, TextStyle | null>>,
): TextStylesMap {
	const next: TextStylesMap = { ...(current ?? {}) };
	for (const field of TEXT_STYLE_FIELDS) {
		if (!(field in patch)) continue;
		const value = patch[field];
		if (value === null) {
			delete next[field];
			continue;
		}
		if (value === undefined) continue;
		next[field] = { ...next[field], ...value };
	}
	return next;
}

export function textStyleToCss(
	style: Required<TextStyle>,
	pxPerMm: number,
): {
	fontFamily: string;
	fontSize: number;
	fontWeight: number | string;
	color: string;
} {
	const font = resolveFontOption(style.fontFamily);
	const sizeMm = Math.max(0.8, style.fontSizeMm);
	return {
		fontFamily: font.cssFamily,
		fontSize: sizeMm * pxPerMm,
		fontWeight: style.bold ? 700 : 400,
		color: style.color,
	};
}

export function fitSingleLineFontSizeMm(
	fontSizeMm: number,
	value: string,
	widthMm: number,
	heightMm: number,
): number {
	const trimmed = value.trim();
	if (!trimmed) return Math.max(0.8, fontSizeMm);
	const units = [...trimmed].reduce(
		(sum, ch) =>
			sum +
			(/\s/u.test(ch)
				? 0.35
				: ch.codePointAt(0)! >= 0x2e80
					? 1
					: 0.62),
		0,
	);
	const maxByW = Math.max(0.8, Math.max(1, widthMm - 0.8) / Math.max(1, units));
	const maxByH = Math.max(0.8, heightMm * 0.85);
	return Math.max(0.8, Math.min(fontSizeMm, maxByW, maxByH));
}
