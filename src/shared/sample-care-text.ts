/**
 * 从样片「可见印字」拆出洗涤说明，避免把成分/尺码/标准类文字当作 careTextZh。
 */

import { recognizeCareInstructionClause } from "./care-validation";
import { matchGarmentFabricComposition } from "./garment-fabric-presets";

function normalizedLine(line: string): string {
	return line.normalize("NFKC").trim().replace(/\s+/g, " ");
}

function looksLikeNonCareMetadata(line: string): boolean {
	const n = normalizedLine(line).toLowerCase();
	if (/^(?:安全类别|执行标准|产品标准|gb\/?t|fz\/?t|尺码|规格|size)\b/u.test(n)) {
		return true;
	}
	if (/^[smlx0-9][smlx0-9\s/．.·\-]*$/iu.test(n) && n.length <= 14) {
		return true;
	}
	return false;
}

function looksLikeCompositionLine(line: string): boolean {
	const n = normalizedLine(line);
	if (!n) return false;
	if (matchGarmentFabricComposition(n)) return true;
	if (/^(?:面料|成分|纤维|composition|fabric)/iu.test(n) && /\d\s*[%％]/u.test(n)) {
		return true;
	}
	if (/\d\s*[%％]/u.test(n) && !/[洗漂烘熨晾干脱脂]/u.test(n)) {
		return true;
	}
	return false;
}

function overlapsCompositionField(line: string, composition?: string): boolean {
	if (!composition?.trim()) return false;
	const a = normalizedLine(line);
	const b = normalizedLine(composition);
	if (!a || !b) return false;
	if (a === b || a.includes(b) || b.includes(a)) return true;
	const presetA = matchGarmentFabricComposition(a);
	const presetB = matchGarmentFabricComposition(b);
	return Boolean(presetA && presetB && presetA.id === presetB.id);
}

function clauseLooksLikeCare(clause: string): boolean {
	if (recognizeCareInstructionClause(clause)) return true;
	const n = normalizedLine(clause).toLowerCase();
	return /(?:洗|漂白|烘干|熨烫|熨|干洗|晾干|晾晒|手洗|机洗|漂白|tumble|bleach|iron|dry\s*clean)/iu.test(
		n,
	);
}

/**
 * 从整段可见印字提取护理说明。拆不出时返回 undefined（调用方再用面料预设或模板回落）。
 */
export function extractCareTextZhFromPrintedText(
	printedText: string,
	compositionField?: string,
): string | undefined {
	const kept: string[] = [];
	for (const segment of printedText.split(/[\n\r]+/u)) {
		for (const part of segment.split(/[;；]/u)) {
			const line = part.trim();
			if (!line) continue;
			if (looksLikeNonCareMetadata(line)) continue;
			if (overlapsCompositionField(line, compositionField)) continue;
			if (looksLikeCompositionLine(line)) continue;

			const clauses = line.split(/[,，]/u).map((c) => c.trim()).filter(Boolean);
			const careParts = clauses.filter((c) => clauseLooksLikeCare(c));
			if (careParts.length > 0) {
				kept.push(careParts.join("，"));
			}
		}
	}
	const text = kept.join("\n").trim();
	return text || undefined;
}