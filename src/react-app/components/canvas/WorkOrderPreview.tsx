import { useMemo, useState } from "react";
import type { ProjectBundleResponse } from "../../../shared/design";
import { buildProjectQuotePayload } from "../../../shared/quote";
import { buildWorkOrderBundle } from "../../../shared/work-order";

interface WorkOrderPreviewProps {
	bundle: ProjectBundleResponse;
}

export function WorkOrderPreview({ bundle }: WorkOrderPreviewProps) {
	const [open, setOpen] = useState(false);
	const workOrders = useMemo(() => {
		const payload = buildProjectQuotePayload(bundle.items, {
			projectConfirmed: bundle.project.status === "pending_confirm",
		});
		return buildWorkOrderBundle(
			bundle.project,
			bundle.items,
			payload.quote,
			payload.checks,
		);
	}, [bundle]);

	if (!open) {
		return (
			<button
				type="button"
				onClick={() => setOpen(true)}
				className="text-[length:var(--text-mark)] text-brown underline"
			>
				预览生产工单
			</button>
		);
	}

	return (
		<div className="mt-3 rounded-[var(--radius-sm)] border border-line bg-paper p-2 text-[length:var(--text-mark)]">
			<div className="flex items-center justify-between">
				<p className="font-display text-sm text-ink">工单预览</p>
				<button
					type="button"
					className="text-brown"
					onClick={() => setOpen(false)}
				>
					关闭
				</button>
			</div>
			<section className="mt-2">
				<p className="text-brown">项目总览</p>
				<p>{workOrders.overview.projectName}</p>
				<p>
					{workOrders.overview.brandName} ·{" "}
					{workOrders.overview.itemTitles.join(" / ")}
				</p>
				<p>报价 {workOrders.overview.quoteStatus}</p>
			</section>
			<ul className="mt-2 space-y-2">
				{workOrders.materials.map((wo) => (
					<li
						key={wo.itemId}
						className="rounded-[var(--radius-sm)] border border-line px-2 py-2"
					>
						<p className="font-display text-ink">{wo.title}</p>
						<p>
							{wo.spec.material} · {wo.spec.finishedSizeMm} mm ·{" "}
							{wo.spec.quantity} pcs
						</p>
						<p>车缝位：{wo.sewPlacement}</p>
						<p>
							生产辅助线：折线{" "}
							{wo.productionGuides.foldLineMmFromTop.toFixed(1)} mm ·
							安全区 {wo.productionGuides.safetyInsetMm} mm · 车缝边{" "}
							{wo.productionGuides.sewGuideOffsetMm.toFixed(1)} mm
						</p>
					</li>
				))}
			</ul>
		</div>
	);
}