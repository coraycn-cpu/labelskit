import { useMemo, useState } from "react";
import type { ProjectBundleResponse } from "../../../shared/design";
import { buildProjectQuotePayload } from "../../../shared/quote";
import { buildWorkOrderBundle } from "../../../shared/work-order";
import { itemCareIssues } from "../../../shared/care-validation";
import { itemNeedsWashLabelComposition } from "../../../shared/item-definition";
import { deriveEditableRegionMm, hasPrintableEditableRegion } from "../../../shared/canvas-editable-region";
import {
	FACTORY_ARTWORK_WARNINGS,
	type FactoryArtworkWarningCode,
} from "../../../shared/factory-artwork-contract";
import { downloadFactoryArtwork, explainProjectError } from "../../lib/projects-api";

import type { MaterialType } from "../../../shared/catalog";
import type { ProductTypeSpec } from "../../../shared/product-types";

interface WorkOrderPreviewProps {
	bundle: ProjectBundleResponse;
	productSpecs?: Partial<Record<MaterialType, ProductTypeSpec>>;
	canDownloadArtwork?: (itemId: string) => boolean;
}

export function WorkOrderPreview({
	bundle,
	productSpecs,
	canDownloadArtwork,
}: WorkOrderPreviewProps) {
	const [open, setOpen] = useState(false);
	const [downloadState, setDownloadState] = useState<
		| { itemId: string; downloading: true }
		| { itemId: string; downloading: false; warnings?: FactoryArtworkWarningCode[]; error?: string }
		| null
	>(null);
	const workOrders = useMemo(() => {
		const payload = buildProjectQuotePayload(bundle.items, {
			projectConfirmed: bundle.project.status === "pending_confirm",
			productSpecs,
		});
		return buildWorkOrderBundle(
			bundle.project,
			bundle.items,
			payload.quote,
			payload.checks,
		);
	}, [bundle, productSpecs]);

	async function handleArtworkDownload(itemId: string) {
		if (canDownloadArtwork && !canDownloadArtwork(itemId)) {
			setDownloadState({ itemId, downloading: false, error: "请在画板修改保存成功后再导出 SVG。" });
			return;
		}
		setDownloadState({ itemId, downloading: true });
		try {
			const warnings = await downloadFactoryArtwork(bundle.project.id, itemId);
			setDownloadState({ itemId, downloading: false, warnings });
		} catch (error) {
			setDownloadState({
				itemId,
				downloading: false,
				error: error instanceof Error ? explainProjectError(error.message) : "SVG 下载失败，请重试。",
			});
		}
	}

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
				{bundle.project.context.orderMode ? (
					<p>
						下单意向：
						{bundle.project.context.orderMode === "bulk_direct"
							? "确认稿件直接大货"
							: "先打样看实物"}
					</p>
				) : null}
				{bundle.project.context.contactName?.trim() ||
				bundle.project.context.contactInfo?.trim() ? (
					<p>
						客户联系：
						{[
							bundle.project.context.contactName?.trim(),
							bundle.project.context.contactInfo?.trim(),
						]
							.filter(Boolean)
							.join(" · ")}
					</p>
				) : null}
				{bundle.project.context.customerNote?.trim() ? (
					<p>客户备注：{bundle.project.context.customerNote.trim()}</p>
				) : null}
				<p className="text-brown">
					SVG 按已保存物料的成品正面尺寸导出，请以 100% 原尺寸打开，并与工单一起交付。折叠标的展开版位和未转曲文字需由工厂确认。
				</p>
			</section>
			<ul className="mt-2 space-y-2">
				{workOrders.materials.map((wo) => {
					const result = downloadState?.itemId === wo.itemId ? downloadState : null;
					const item = bundle.items.find((row) => row.id === wo.itemId);
					const missingComposition = item && itemNeedsWashLabelComposition(item);
					const careIssues = item ? itemCareIssues(item) : [];
					const printable = item && hasPrintableEditableRegion(
						deriveEditableRegionMm(item.materialType, item.params),
						item.params.finishedWidthMm,
						item.params.finishedHeightMm,
					);
					return (
						<li
							key={wo.itemId}
							className="rounded-[var(--radius-sm)] border border-line px-2 py-2"
						>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<p className="font-display text-ink">{wo.title}</p>
								<button
									type="button"
									disabled={!printable || missingComposition || careIssues.length > 0 || downloadState?.downloading || canDownloadArtwork?.(wo.itemId) === false}
									onClick={() => void handleArtworkDownload(wo.itemId)}
									aria-label={`下载工厂稿 SVG：${wo.title}`}
									className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-brown disabled:opacity-40"
								>
									{result?.downloading ? "正在生成…" : "下载工厂稿 SVG"}
								</button>
							</div>
							<p>
								{wo.spec.material} · 成品 {wo.spec.finishedSizeMm} mm ·{" "}
								{wo.spec.quantity} pcs
							</p>
							<p>展开记录：{wo.spec.expandedSizeMm} mm · 折法：{wo.spec.foldMethod}</p>
							<p>车缝位：{wo.sewPlacement}</p>
							{missingComposition && (
								<p className="text-brick">下载工厂稿 SVG 前，请在元素面板填写本洗标的实际成分。</p>
							)}
							{careIssues.length > 0 && (
								<ul className="list-disc pl-4 text-brick">
									{careIssues.map(({ message }) => <li key={message}>{message}</li>)}
								</ul>
							)}
							{!printable ? (
								<p className="text-brick">模板的正面可印区尚未确认，此件暂不可下载。</p>
							) : canDownloadArtwork?.(wo.itemId) === false && (
								<p className="text-brown">此标的修改保存成功后可下载。</p>
							)}
							<p>
								安全区 {wo.productionGuides.safetyInsetMm} mm · 车缝边参考{" "}
								{wo.productionGuides.sewGuideOffsetMm.toFixed(1)} mm
							</p>
							{result && !result.downloading ? (
								<div className="mt-2 text-brown" role="status">
									{result.error ? (
										<p className="text-brick">{result.error}</p>
									) : result.warnings?.length ? (
										<ul className="list-disc space-y-1 pl-4">
											{result.warnings.map((code) => (
												<li key={code}>{FACTORY_ARTWORK_WARNINGS[code]}</li>
											))}
										</ul>
									) : (
										<p>工厂稿 SVG 已生成。</p>
									)}
								</div>
							) : null}
						</li>
					);
				})}
			</ul>
		</div>
	);
}