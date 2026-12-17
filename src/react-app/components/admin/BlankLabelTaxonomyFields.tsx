import type { ProductTemplateRecord } from "../../../shared/template-admin";
import {
	defaultFoldLabelForTaxonomy,
	resolveWovenTaxonomyFromSpec,
	syncMaterialTypeFromTaxonomy,
} from "../../../shared/sewing-spec";
import {
	FIX_METHOD_IDS,
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_IDS,
	INSTALL_PLACEMENT_LABELS,
	LABEL_KIND_IDS,
	LABEL_KIND_LABELS,
	foldFixPairHint,
	installPlacementHint,
	isRecommendedFix,
	isWeakRecommendedFix,
	showsCenterFoldMmField,
	showsFoldBackMmField,
	type FixMethod,
	type InstallPlacement,
	type LabelKind,
	type WovenFoldMethod,
} from "../../../shared/woven-taxonomy";
import { WOVEN_FOLD_IDS, WOVEN_FOLD_LABELS } from "../../../shared/woven-taxonomy";
import { WovenFoldFixDiagram } from "./WovenFoldFixDiagram";

interface BlankLabelTaxonomyFieldsProps {
	selected: ProductTemplateRecord;
	materialOptions: { id: string; name: string }[];
	patchSelected: (patch: Partial<ProductTemplateRecord>) => void;
}

export function BlankLabelTaxonomyFields({
	selected,
	materialOptions,
	patchSelected,
}: BlankLabelTaxonomyFieldsProps) {
	const taxonomy = resolveWovenTaxonomyFromSpec(
		selected.materialType,
		selected.sewingSpec,
	);

	function patchTaxonomy(
		next: Partial<typeof taxonomy> & {
			materialId?: string | null;
			defaultMaterial?: string;
		},
	) {
		const merged = { ...taxonomy, ...next };
		const sewingSpec = {
			...selected.sewingSpec,
			labelKind: merged.labelKind,
			wovenFoldMethod: merged.wovenFoldMethod,
			fixMethod: merged.fixMethod,
			installPlacement: merged.installPlacement,
		};
		const materialType = syncMaterialTypeFromTaxonomy(merged);
		patchSelected({
			materialType,
			sewingSpec,
			defaultFold: defaultFoldLabelForTaxonomy(merged),
			defaultSewPlacement: INSTALL_PLACEMENT_LABELS[merged.installPlacement],
			...(next.materialId !== undefined
				? { materialId: next.materialId }
				: {}),
			...(next.defaultMaterial !== undefined
				? { defaultMaterial: next.defaultMaterial }
				: {}),
		});
	}

	const showFoldBack = showsFoldBackMmField(taxonomy.wovenFoldMethod);
	const showCenter = showsCenterFoldMmField(taxonomy.wovenFoldMethod);
	const foldFixHint = foldFixPairHint(
		taxonomy.wovenFoldMethod,
		taxonomy.fixMethod,
	);
	const placementHint = installPlacementHint(
		taxonomy.labelKind,
		taxonomy.installPlacement,
	);

	return (
		<div className="sm:col-span-2 space-y-4 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/30 p-3">
			<p className="text-[length:var(--text-mark)] uppercase tracking-[0.1em] text-ochre">
				织唛分类（标种 / 材质 / 折叠 / 固定 / 安装位置）
			</p>

			<div className="grid gap-3 sm:grid-cols-2">
				<label className="block text-[length:var(--text-mark)] text-brown">
					1. 标种
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={taxonomy.labelKind}
						onChange={(e) =>
							patchTaxonomy({
								labelKind: e.target.value as LabelKind,
							})
						}
					>
						{LABEL_KIND_IDS.map((id) => (
							<option key={id} value={id}>
								{LABEL_KIND_LABELS[id]}
							</option>
						))}
					</select>
				</label>

				<label className="block text-[length:var(--text-mark)] text-brown">
					2. 材质
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={selected.materialId ?? ""}
						onChange={(e) => {
							const id = e.target.value.trim();
							const mat = materialOptions.find((m) => m.id === id);
							patchTaxonomy({
								materialId: id || null,
								defaultMaterial: mat?.name ?? selected.defaultMaterial,
							});
						}}
					>
						<option value="">选择材料…</option>
						{materialOptions.map((m) => (
							<option key={m.id} value={m.id}>
								{m.name}
							</option>
						))}
					</select>
				</label>

				<label className="block text-[length:var(--text-mark)] text-brown">
					3. 折叠方式
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={taxonomy.wovenFoldMethod}
						onChange={(e) =>
							patchTaxonomy({
								wovenFoldMethod: e.target.value as WovenFoldMethod,
							})
						}
					>
						{WOVEN_FOLD_IDS.map((id) => (
							<option key={id} value={id}>
								{WOVEN_FOLD_LABELS[id]}
							</option>
						))}
					</select>
				</label>

				<label className="block text-[length:var(--text-mark)] text-brown">
					4. 固定方式
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={taxonomy.fixMethod}
						onChange={(e) =>
							patchTaxonomy({
								fixMethod: e.target.value as FixMethod,
							})
						}
					>
						{FIX_METHOD_IDS.map((id) => {
							const recommended = isRecommendedFix(
								taxonomy.wovenFoldMethod,
								id,
							);
							const weak = isWeakRecommendedFix(taxonomy.wovenFoldMethod, id);
							const suffix = recommended
								? ""
								: weak
									? "（较少见）"
									: "（不常见）";
							return (
								<option
									key={id}
									value={id}
									className={
										recommended ? "" : "text-brown/70"
									}
								>
									{FIX_METHOD_LABELS[id]}
									{suffix}
								</option>
							);
						})}
					</select>
					{foldFixHint ? (
						<span className="mt-1 block text-[length:var(--text-meta)] text-brown">
							{foldFixHint}
						</span>
					) : (
						<span className="mt-1 block text-[length:var(--text-meta)] text-moss">
							与当前折叠方式为常见工厂搭配。
						</span>
					)}
				</label>

				<label className="block text-[length:var(--text-mark)] text-brown sm:col-span-2">
					5. 安装位置
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={taxonomy.installPlacement}
						onChange={(e) =>
							patchTaxonomy({
								installPlacement: e.target.value as InstallPlacement,
							})
						}
					>
						{INSTALL_PLACEMENT_IDS.map((id) => (
							<option key={id} value={id}>
								{INSTALL_PLACEMENT_LABELS[id]}
							</option>
						))}
					</select>
					{placementHint ? (
						<span className="mt-1 block text-[length:var(--text-meta)] text-brown">
							{placementHint}
						</span>
					) : null}
				</label>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<WovenFoldFixDiagram
					fold={taxonomy.wovenFoldMethod}
					fix={taxonomy.fixMethod}
				/>
				<p className="self-center text-[length:var(--text-meta)] text-brown">
					线稿为只读示意：热压固定不显示车缝线；折位毫米仍按工厂规格填写。
				</p>
			</div>

			{showFoldBack ? (
				<label className="block text-[length:var(--text-mark)] text-brown">
					Fold Back (mm)
					<input
						type="number"
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={selected.sewingSpec?.foldBackMm ?? ""}
						onChange={(e) =>
							patchSelected({
								sewingSpec: {
									...selected.sewingSpec,
									foldBackMm: Number(e.target.value) || 0,
								},
							})
						}
					/>
				</label>
			) : null}
			{showCenter ? (
				<label className="block text-[length:var(--text-mark)] text-brown">
					中心折位置 (mm，距顶)
					<input
						type="number"
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={selected.sewingSpec?.foldBackMm ?? ""}
						onChange={(e) =>
							patchSelected({
								sewingSpec: {
									...selected.sewingSpec,
									foldBackMm: Number(e.target.value) || 0,
								},
							})
						}
					/>
				</label>
			) : null}
		</div>
	);
}