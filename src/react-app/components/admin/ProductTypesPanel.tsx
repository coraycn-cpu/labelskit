import { useEffect, useState } from "react";
import type { MaterialType } from "../../../shared/catalog";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { listAdminProductTypes } from "../../lib/admin-api";

export function ProductTypesPanel() {
	const [types, setTypes] = useState<
		(ProductTypeSpec & {
			stats: { total: number; canvas: number; form: number };
			readOnly: true;
			source: "code";
		})[]
	>([]);
	const [selected, setSelected] = useState<MaterialType>("main_label");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void listAdminProductTypes()
			.then((res) => {
				if (!cancelled) {
					setTypes(res.productTypes);
					setLoading(false);
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : "load_failed");
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const active = types.find((t) => t.id === selected) ?? types[0];

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载产品类型…
			</p>
		);
	}

	if (error) {
		return (
			<p className="border border-brick/40 bg-paper p-4 text-brick">{error}</p>
		);
	}

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-body)] text-brown">
				产品种类由代码定义（只读）。运营在「模板管理」维护具体样子与参数组合；此处仅查看能力边界与参数清单。
			</p>
			<div className="grid gap-4 lg:grid-cols-[220px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<p className="mb-2 text-[length:var(--text-mark)] text-brown">
						四类产品
					</p>
					<ul className="space-y-1">
						{types.map((t) => (
							<li key={t.id}>
								<button
									type="button"
									className={
										active?.id === t.id
											? "w-full rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
											: "w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
									}
									onClick={() => setSelected(t.id)}
								>
									{t.label}
									<span className="mt-0.5 block text-[length:var(--text-mark)]">
										{t.stats.total} 项 · 画布 {t.stats.canvas} · 表单{" "}
										{t.stats.form}
									</span>
								</button>
							</li>
						))}
					</ul>
				</aside>

				{active ? (
					<div className="space-y-4 border border-line bg-paper p-5">
						<div>
							<h2 className="font-display text-xl text-ink">{active.label}</h2>
							<p className="mt-1 text-brown">{active.summary}</p>
							<p className="mt-2 text-[length:var(--text-mark)] text-ochre">
								只读 · 源文件 src/shared/product-types.ts
							</p>
						</div>
						<div className="grid gap-4 md:grid-cols-2">
							<ParamTable
								title="画布上改"
								params={active.params.filter((p) => p.editSurface === "canvas")}
							/>
							<ParamTable
								title="必须表单"
								params={active.params.filter((p) => p.editSurface === "form")}
							/>
						</div>
						<div className="text-[length:var(--text-mark)] text-brown">
							<p>
								成品尺寸范围：宽 {active.dimensionBounds.finishedWidthMm.min}–
								{active.dimensionBounds.finishedWidthMm.max} mm · 高{" "}
								{active.dimensionBounds.finishedHeightMm.min}–
								{active.dimensionBounds.finishedHeightMm.max} mm
							</p>
							<p className="mt-1">
								画布材质预设：
								{active.materialPresets.join("、")}
							</p>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}

function ParamTable({
	title,
	params,
}: {
	title: string;
	params: ProductTypeSpec["params"];
}) {
	return (
		<div>
			<h3 className="font-display text-base text-ink">
				{title}（{params.length}）
			</h3>
			<div className="mt-2 max-h-[28rem] overflow-auto border border-line">
				<table className="w-full text-left text-[length:var(--text-mark)]">
					<thead className="sticky top-0 bg-linen text-brown">
						<tr>
							<th className="px-2 py-1 font-normal">参数</th>
							<th className="px-2 py-1 font-normal">常见取值</th>
						</tr>
					</thead>
					<tbody>
						{params.map((p) => (
							<tr key={p.key} className="border-t border-line">
								<td className="px-2 py-1 text-ink">{p.label}</td>
								<td className="px-2 py-1 text-brown">
									{p.typicalValues ?? "—"}
									{p.remark ? (
										<span className="mt-0.5 block text-ochre/90">
											{p.remark}
										</span>
									) : null}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	);
}