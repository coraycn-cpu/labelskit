import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ProjectBundleResponse } from "../../../shared/design";
import { itemNeedsWashLabelComposition } from "../../../shared/item-definition";
import { itemCareIssues } from "../../../shared/care-validation";
import { projectStatusLabel } from "../../../shared/project-status";
import {
	buildProjectQuotePayload,
	formatUsd,
	type ProjectQuote,
} from "../../../shared/quote";
import {
	loadCustomerContact,
	saveCustomerContact,
} from "../../lib/customer-contact";
import {
	downloadDesignExport,
	explainProjectError,
	submitProject,
} from "../../lib/projects-api";

import { PRODUCT_TYPE_LABELS, type MaterialType } from "../../../shared/catalog";
import type { ProductTypeSpec } from "../../../shared/product-types";

interface ProjectQuotePanelProps {
	projectId: string;
	bundle: ProjectBundleResponse;
	productSpecs?: Partial<Record<MaterialType, ProductTypeSpec>>;
	waitingForDesignSave?: boolean;
	canSubmitNow?: () => boolean;
	onConfirmAllParams?: () => void;
	onSubmitted: (bundle: ProjectBundleResponse) => void;
}

export function ProjectQuotePanel({
	projectId,
	bundle,
	productSpecs,
	waitingForDesignSave = false,
	canSubmitNow,
	onConfirmAllParams,
	onSubmitted,
}: ProjectQuotePanelProps) {
	const [open, setOpen] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [submitNote, setSubmitNote] = useState<string | null>(null);
	const [contactFormOpen, setContactFormOpen] = useState(false);
	const [contactName, setContactName] = useState(
		() =>
			bundle.project.context.contactName?.trim() ||
			loadCustomerContact().contactName,
	);
	const [contactInfo, setContactInfo] = useState(
		() =>
			bundle.project.context.contactInfo?.trim() ||
			loadCustomerContact().contactInfo,
	);

	const payload = useMemo(
		() =>
			buildProjectQuotePayload(bundle.items, {
				projectConfirmed: bundle.project.status === "pending_confirm",
				productSpecs,
			}),
		[bundle, productSpecs],
	);
	const { quote } = payload;
	const missingComposition = bundle.items.filter(itemNeedsWashLabelComposition);
	const invalidCareItems = bundle.items.map((item) => ({ item, issues: itemCareIssues(item) }))
		.filter(({ issues }) => issues.length > 0);

	async function performSubmit(name: string, info: string) {
		setSubmitting(true);
		setError(null);
		try {
			const res = await submitProject(projectId, {
				confirmQuote: true,
				contactName: name,
				contactInfo: info,
			});
			saveCustomerContact({ contactName: name, contactInfo: info });
			setContactFormOpen(false);
			setSubmitNote(
				`已提交人工确认（${projectStatusLabel(res.project.status)}），可导出设计文件`,
			);
			onSubmitted({
				project: res.project,
				items: bundle.items,
			});
		} catch (err: unknown) {
			setError(err instanceof Error ? explainProjectError(err.message) : "提交失败，请重试。");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleSubmit() {
		if (waitingForDesignSave || canSubmitNow?.() === false || missingComposition.length || invalidCareItems.length) return;
		const trimmedName = contactName.trim();
		const trimmedInfo = contactInfo.trim();
		if (!trimmedName || !trimmedInfo) {
			setContactFormOpen(true);
			setError("请先填写联系人与联系方式（微信 / 手机 / 邮箱）。");
			return;
		}
		await performSubmit(trimmedName, trimmedInfo);
	}

	async function handleExport() {
		if (waitingForDesignSave) return;
		try {
			await downloadDesignExport(projectId);
		} catch (err: unknown) {
			setError(err instanceof Error ? err.message : "export_failed");
		}
	}

	return (
		<div className="border-t border-line bg-linen/40 px-3 py-2">
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onClick={() => setOpen((v) => !v)}
					className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2.5 py-1 text-[length:var(--text-mark)] text-ink hover:border-brown"
				>
					{open ? "收起" : "展开"}项目报价
				</button>
				<span className="text-[length:var(--text-mark)] tabular-nums text-ochre">
					{quote.statusLabel} · {formatUsd(quote.projectTotalCents)}
				</span>
				{bundle.project.status === "pending_confirm" ? (
					<span className="rounded-[var(--radius-sm)] border border-moss/40 bg-moss/10 px-2 py-0.5 text-[length:var(--text-mark)] text-moss">
						待人工确认
					</span>
				) : null}
				<div className="ml-auto flex flex-wrap items-center gap-2">
					<Link
						to={`/proof/${encodeURIComponent(projectId)}`}
						title="查看排版明细并复制分享链接给同事确认"
						className="rounded-[var(--radius-sm)] border border-brown bg-paper px-3 py-1 text-[length:var(--text-mark)] text-brown no-underline transition-colors hover:border-brick hover:text-brick"
					>
						客户确认单
					</Link>
					<button
						type="button"
						disabled={submitting || waitingForDesignSave || missingComposition.length > 0 ||
							invalidCareItems.length > 0 || quote.status === "partial_pending"}
						onClick={() => void handleSubmit()}
						className="cursor-pointer rounded-[var(--radius-sm)] bg-ink px-3.5 py-1 text-[length:var(--text-mark)] font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
					>
						{submitting ? "提交中…" : "提交人工确认"}
					</button>
					<button
						type="button"
						title="导出项目原始设计数据（JSON，供技术/跟单对接）"
						disabled={waitingForDesignSave}
						onClick={() => void handleExport()}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line/80 px-2.5 py-1 text-[length:var(--text-mark)] text-brown/75 hover:border-brown hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						导出设计数据（JSON）
					</button>
				</div>
			</div>
			{contactFormOpen ? (
				<div
					data-canvas-contact-form=""
					className="mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-line bg-paper px-2.5 py-2 text-[length:var(--text-mark)]"
				>
					<input
						aria-label="联系人"
						placeholder="联系人 *"
						maxLength={80}
						value={contactName}
						onChange={(e) => setContactName(e.target.value)}
						className="w-36 rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-1 text-ink outline-none focus:border-brick"
					/>
					<input
						aria-label="联系方式"
						placeholder="微信 / 手机 / 邮箱 *"
						maxLength={120}
						value={contactInfo}
						onChange={(e) => setContactInfo(e.target.value)}
						className="min-w-[12rem] flex-1 rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-1 text-ink outline-none focus:border-brick"
					/>
					<button
						type="button"
						disabled={submitting || !contactName.trim() || !contactInfo.trim()}
						onClick={() => void performSubmit(contactName.trim(), contactInfo.trim())}
						className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-3 py-1 font-medium text-paper disabled:cursor-not-allowed disabled:opacity-40"
					>
						{submitting ? "提交中…" : "确认并提交"}
					</button>
					<button
						type="button"
						onClick={() => {
							setContactFormOpen(false);
							setError(null);
						}}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2.5 py-1 text-brown hover:border-brown"
					>
						取消
					</button>
				</div>
			) : null}
			{waitingForDesignSave && (
				<p className="mt-1 text-[length:var(--text-mark)] text-brown">保存所有物料后可提交人工确认并导出项目数据。</p>
			)}
			{missingComposition.length > 0 ? (
				<p className="mt-1 text-[length:var(--text-mark)] text-brick">
					提交新人工工单前，请填写这些洗标的实际成分：{missingComposition.map((item) => item.name).join("、")}。
				</p>
			) : quote.lockBlockedReason && quote.status === "partial_pending" ? (
				<div className="mt-1 flex flex-wrap items-center gap-2">
					<p className="text-[length:var(--text-mark)] text-brick">
						{quote.lockBlockedReason}
					</p>
					{onConfirmAllParams ? (
						<button
							type="button"
							disabled={waitingForDesignSave}
							onClick={onConfirmAllParams}
							className="rounded-[var(--radius-sm)] border border-brown px-2 py-0.5 text-[length:var(--text-mark)] text-brown hover:border-brick hover:text-brick disabled:opacity-40"
						>
							一键确认全部规格
						</button>
					) : null}
				</div>
			) : null}
			{submitNote ? (
				<p className="mt-1 text-[length:var(--text-mark)] text-moss">
					{submitNote}
				</p>
			) : null}
			{invalidCareItems.length > 0 && (
				<ul className="list-disc pl-4 text-[length:var(--text-mark)] text-brick">
					{invalidCareItems.map(({ item, issues }) => (
						<li key={item.id}>
							{item.name}：{issues.map(({ message }) => message).join(" ")}
						</li>
					))}
				</ul>
			)}
			{error ? (
				<p className="mt-1 text-[length:var(--text-mark)] text-brick">
					{error}
				</p>
			) : null}
			{open ? (
				<QuoteBreakdown quote={quote} itemNames={bundle.items} />
			) : null}
		</div>
	);
}

function QuoteBreakdown({
	quote,
	itemNames,
}: {
	quote: ProjectQuote;
	itemNames: { id: string; materialType: string; name: string }[];
}) {
	const nameById = Object.fromEntries(itemNames.map((i) => [i.id, i]));

	return (
		<div className="mt-3 grid gap-3 text-[length:var(--text-mark)] md:grid-cols-2">
			<div className="space-y-2">
				<p className="text-brown">物料明细</p>
				<ul className="space-y-2">
					{quote.itemLines.map((line) => {
						const typeLabel =
							PRODUCT_TYPE_LABELS[line.materialType] ?? line.name;
						const itemName = nameById[line.itemId]?.name ?? line.name;
						return (
							<li
								key={line.itemId}
								className="rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-2"
							>
								<p className="font-display text-ink">
									{typeLabel === itemName
										? itemName
										: `${typeLabel} · ${itemName}`}
								</p>
								<p>
									{line.quantity} pcs · 阶梯 {line.tierLabel} ·{" "}
									{formatUsd(line.unitCents)}/pc
								</p>
								<p className="text-brown">
									版费 {formatUsd(line.plateFeeCents)} · 打样{" "}
									{formatUsd(line.sampleFeeCents)}
								</p>
								<p>小计 {formatUsd(line.lineTotalCents)}</p>
							</li>
						);
					})}
				</ul>
			</div>
			<div className="space-y-2">
				<p className="text-brown">项目费用</p>
				<dl className="rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-2">
					<div className="flex justify-between">
						<dt>物料合计</dt>
						<dd>{formatUsd(quote.itemsSubtotalCents)}</dd>
					</div>
					<div className="flex justify-between text-moss">
						<dt>套装折扣（{quote.fees.bundleDiscountPercent}%）</dt>
						<dd>-{formatUsd(quote.fees.bundleDiscountCents)}</dd>
					</div>
					<div className="flex justify-between">
						<dt>包装费</dt>
						<dd>{formatUsd(quote.fees.packagingCents)}</dd>
					</div>
					<div className="flex justify-between">
						<dt>合并物流</dt>
						<dd>{formatUsd(quote.fees.combinedShippingCents)}</dd>
					</div>
					<div className="flex justify-between border-t border-line pt-2 font-display text-ink">
						<dt>项目总价</dt>
						<dd>{formatUsd(quote.projectTotalCents)}</dd>
					</div>
				</dl>
				<p className="text-brown/80">
					样式卡「$/pc 起」为单物料参考单价；上方项目总价含全部物料、版费、打样、包装与物流，并可能享受套装折扣。
				</p>
				<p className="text-brown/80">
					参数或数量变更后报价自动刷新；未确认关键参数时仅为参考/部分待确认价。
				</p>
			</div>
		</div>
	);
}