import { collectPresetIconSlotIds, presetIconElementKey } from "./canvas-element-layout";
import { isCareLabelType } from "./catalog";
import { findCareSymbolDefinition } from "./care-symbols";
import type { DesignItemRecord } from "./design";
import { effectiveCareSymbols, effectiveContentText } from "./item-definition";
import type { ItemContent } from "./item-content";

const EXCLUSIVE_OPERATIONS = [
	["wash_30", "wash_40", "wash_50", "wash_60", "wash_95", "hand_wash", "no_wash"],
	["bleach_any", "bleach_non_chlorine", "no_bleach"],
	["tumble_high", "tumble_medium", "tumble_low", "no_tumble"],
	["iron_high", "iron_medium", "iron_low", "no_iron"],
	["dry_clean", "dryclean_P", "dryclean_F", "no_dryclean"],
];

export function careSymbolsConflict(a: string, b: string): boolean {
	if (a === b) return false;
	if (b === "lay_flat") return careSymbolsConflict(b, a);
	if (a === "lay_flat") return b === "line_dry" || b === "drip_dry";
	return EXCLUSIVE_OPERATIONS.some((group) => group.includes(a) && group.includes(b));
}

// Only whole, unqualified clauses. Conditions, alternatives and unknown advice are not inferred.
const EXACT_CLAUSES: ReadonlyArray<readonly [RegExp, string]> = [
	[/^(?:不可水洗|禁止水洗|do not wash)$/, "no_wash"],
	[/^(?:手洗|仅手洗|仅可手洗|仅限手洗|只可手洗|hand wash(?: only)?)$/, "hand_wash"],
	[/^(?:可机洗|machine wash)$/, "machine_wash"],
	[/^(?:不可漂白|禁止漂白|do not bleach)$/, "no_bleach"],
	[/^(?:可漂白|允许漂白|bleach allowed)$/, "bleach_allowed"],
	[/^(?:可使用任何漂白剂|any bleach)$/, "bleach_any"],
	[/^(?:非氯漂白|仅可非氯漂白|只能非氯漂白|non-chlorine bleach(?: only)?)$/, "bleach_non_chlorine"],
	[/^(?:不可(?:滚筒)?烘干|禁止(?:滚筒)?烘干|do not tumble dry)$/, "no_tumble"],
	[/^(?:可滚筒烘干|tumble dry)$/, "tumble_allowed"],
	[/^(?:低温(?:滚筒)?烘干|tumble dry low)$/, "tumble_low"],
	[/^(?:中温(?:滚筒)?烘干|tumble dry medium)$/, "tumble_medium"],
	[/^(?:高温(?:滚筒)?烘干|tumble dry high)$/, "tumble_high"],
	[/^(?:悬挂晾干|line dry)$/, "line_dry"],
	[/^(?:悬挂滴干|drip dry)$/, "drip_dry"],
	[/^(?:平铺晾干|dry flat)$/, "lay_flat"],
	[/^(?:阴凉处晾干|dry in(?: the)? shade)$/, "dry_in_shade"],
	[/^(?:不可熨烫|禁止熨烫|do not iron)$/, "no_iron"],
	[/^(?:可熨烫|iron allowed)$/, "iron_allowed"],
	[/^(?:可?低温熨烫|iron low)$/, "iron_low"],
	[/^(?:可?中温熨烫|iron medium)$/, "iron_medium"],
	[/^(?:可?高温熨烫|iron high)$/, "iron_high"],
	[/^(?:不可干洗|禁止干洗|do not dry clean)$/, "no_dryclean"],
	[/^(?:可?干洗|dry clean)$/, "dry_clean"],
	[/^(?:干洗|dry clean)\s*p$/, "dryclean_P"],
	[/^(?:干洗|dry clean)\s*f$/, "dryclean_F"],
	[/^(?:不可拧干|禁止拧干|do not wring)$/, "no_wring"],
];

function normalizedClause(clause: string): string {
	return clause.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** 单条护理短句 → 标准符号 id；无法识别则 undefined。 */
export function recognizeCareInstructionClause(clause: string): string | undefined {
	const normalized = normalizedClause(clause);
	const wash = /^(?:最高(?:洗涤|水洗)温度|水洗温度|洗涤|水洗|机洗|machine wash|wash)\s*:?\s*(30|40|50|60|95)\s*(?:°\s*c?|摄氏度|度)$/u.exec(normalized);
	return wash ? `wash_${wash[1]}` : EXACT_CLAUSES.find(([pattern]) => pattern.test(normalized))?.[1];
}

function careInstructionsConflict(a: string, b: string): boolean {
	if (a === "machine_wash" || b === "machine_wash") {
		return [a, b].some((id) => id === "no_wash" || id === "hand_wash");
	}
	const genericProhibitions: Record<string, string> = {
		bleach_allowed: "no_bleach", tumble_allowed: "no_tumble",
		iron_allowed: "no_iron", dry_clean: "no_dryclean",
	};
	if (a in genericProhibitions || b in genericProhibitions) {
		return genericProhibitions[a] === b || genericProhibitions[b] === a;
	}
	return careSymbolsConflict(a, b);
}

interface CareInstruction {
	id: string;
	source: "group" | "icon" | "text";
	description: string;
}

export interface CareIssue {
	code: "duplicate" | "conflict";
	message: string;
}

function makeIssue(a: CareInstruction, b: CareInstruction, code: CareIssue["code"]): CareIssue {
	const [first, second] = [a.description, b.description].sort();
	return {
		code,
		message: `${first}与${second}${code === "duplicate" ? "重复，请保留一处。" : "冲突，请保留符合实物护理要求的内容。"}`,
	};
}

function visibleSymbols(content: ItemContent): CareInstruction[] {
	const symbols: CareInstruction[] = [];
	const dismissed = new Set(content.dismissedCanvasElementKeys);
	const addSymbol = (id: string, source: "group" | "icon") => {
		const symbol = findCareSymbolDefinition(id);
		if (!symbol) return;
		symbols.push({ id, source, description: `${source === "group" ? "符号组" : "独立图标"}「${symbol.label}」` });
	};
	if (!dismissed.has("careSymbols")) {
		for (const symbol of effectiveCareSymbols(content)) addSymbol(symbol, "group");
	}
	for (const slot of collectPresetIconSlotIds(content)) {
		if (dismissed.has(presetIconElementKey(slot))) continue;
		const preset = content.presetIconBySlot?.[slot];
		if (typeof preset === "string" && preset.startsWith("care_")) addSymbol(preset.slice(5), "icon");
	}
	return symbols;
}

export function listCareIssues(content: ItemContent): CareIssue[] {
	const unique = new Map<string, CareInstruction>();
	const issues = new Map<string, CareIssue>();
	const reportedDuplicates = new Set<string>();
	function report(a: CareInstruction, b: CareInstruction, code: CareIssue["code"]) {
		const issue = makeIssue(a, b, code);
		issues.set(issue.message, issue);
	}
	function add(entry: CareInstruction) {
		const key = `${entry.source}:${entry.id}`;
		const previous = unique.get(key);
		if (!previous) unique.set(key, entry);
		else if (!reportedDuplicates.has(key)) {
			reportedDuplicates.add(key);
			report(previous, entry, "duplicate");
		}
	}
	const dismissed = new Set(content.dismissedCanvasElementKeys);
	visibleSymbols(content).forEach(add);
	if (!dismissed.has("careTextZh")) {
		const text = effectiveContentText(content, "careTextZh");
		const unrecognized = new Map<string, CareInstruction>();
		for (const segment of text.split(/[\n\r;；。.!！]+/u)) {
			const clauses = segment.split(/[,，]/u);
			const ids = clauses.map(recognizeCareInstructionClause);
			if (ids.every((id) => id !== undefined)) {
				ids.forEach((id, index) => add({ id, source: "text", description: `说明「${clauses[index].trim()}」` }));
			} else {
				const id = normalizedClause(segment);
				if (id.length < 3) continue;
				const instruction: CareInstruction = { id, source: "text", description: `说明「${segment.trim()}」` };
				const previous = unrecognized.get(id);
				if (previous) report(previous, previous, "duplicate");
				else unrecognized.set(id, instruction);
			}
		}
	}

	const entries = [...unique.values()];
	for (const [index, a] of entries.entries()) {
		for (let j = index + 1; j < entries.length; j++) {
			const b = entries[j];
			const sameChannel = (a.source === "text") === (b.source === "text");
			const code = a.id === b.id && sameChannel ? "duplicate"
				: (a.source === "text" || b.source === "text" ? careInstructionsConflict : careSymbolsConflict)(a.id, b.id)
					? "conflict" : undefined;
			if (code) report(a, b, code);
		}
	}
	return [...issues.values()];
}

export function newCareIssues(before: ItemContent, after: ItemContent): CareIssue[] {
	const existing = new Set(listCareIssues(before).map((issue) => issue.message));
	const next = new Map(listCareIssues(after).filter((issue) => !existing.has(issue.message))
		.map((issue) => [issue.message, issue]));
	const beforeCounts = new Map<string, number>();
	for (const { id } of visibleSymbols(before)) beforeCounts.set(id, (beforeCounts.get(id) ?? 0) + 1);
	const afterCounts = new Map<string, { first: CareInstruction; count: number }>();
	for (const entry of visibleSymbols(after)) {
		const seen = afterCounts.get(entry.id);
		if (!seen) afterCounts.set(entry.id, { first: entry, count: 1 });
		else if (++seen.count === Math.max(2, (beforeCounts.get(entry.id) ?? 0) + 1)) {
			const issue = makeIssue(seen.first, entry, "duplicate");
			next.set(issue.message, issue);
		}
	}
	return [...next.values()];
}

export function itemCareIssues(item: Pick<DesignItemRecord, "materialType" | "content">): CareIssue[] {
	return isCareLabelType(item.materialType) ? listCareIssues(item.content) : [];
}
