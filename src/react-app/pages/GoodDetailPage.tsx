import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { RetailGoodRecord } from "../../shared/retail-goods";
import { RETAIL_GOOD_CATEGORY_LABELS } from "../../shared/retail-goods";
import { RETAIL_ORDER_STATUS_LABELS } from "../../shared/retail-goods";
import { formatUsdCents } from "../lib/catalog-api";
import {
	loadCustomerContact,
	saveCustomerContact,
} from "../lib/customer-contact";
import {
	createRetailOrder,
	explainRetailError,
	fetchRetailGood,
	retailImageUrl,
} from "../lib/retail-api";

export function GoodDetailPage() {
	const { slug } = useParams<{ slug: string }>();
	const [good, setGood] = useState<RetailGoodRecord | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [quantity, setQuantity] = useState(100);
	const [contactName, setContactName] = useState(
		() => loadCustomerContact().contactName,
	);
	const [contactEmail, setContactEmail] = useState(
		() => loadCustomerContact().contactInfo,
	);
	const [note, setNote] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [orderId, setOrderId] = useState<string | null>(null);

	useEffect(() => {
		if (!slug) return;
		let cancelled = false;
		setLoading(true);
		setError(null);
		fetchRetailGood(slug)
			.then((res) => {
				if (!cancelled) {
					setGood(res.good);
					setQuantity(res.good.moq);
				}
			})
			.catch((e) => {
				if (!cancelled) {
					setError(
						explainRetailError(
							e instanceof Error ? e.message : "load_failed",
						),
					);
				}
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [slug]);

	async function handleSubmit() {
		if (!good) return;
		const trimmedName = contactName.trim();
		const trimmedContact = contactEmail.trim();
		if (!trimmedName || !trimmedContact) {
			setSubmitError("请填写联系人与联系方式（微信 / 手机 / 邮箱）。");
			return;
		}
		setSubmitting(true);
		setSubmitError(null);
		try {
			const { order } = await createRetailOrder({
				goodsId: good.id,
				quantity,
				contactName: trimmedName,
				contactEmail: trimmedContact,
				note: note.trim() || undefined,
			});
			saveCustomerContact({
				contactName: trimmedName,
				contactInfo: trimmedContact,
			});
			setOrderId(order.id);
		} catch (e) {
			setSubmitError(
				explainRetailError(e instanceof Error ? e.message : "submit_failed"),
			);
		} finally {
			setSubmitting(false);
		}
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-6 text-brown">
				加载商品…
			</p>
		);
	}

	if (error || !good) {
		return (
			<div className="space-y-3">
				<p className="border border-brick/40 bg-paper p-6 text-brick">
					{error ?? "商品不存在"}
				</p>
				<Link to="/goods" className="text-brown underline">
					返回常规商品列表
				</Link>
			</div>
		);
	}

	const img = retailImageUrl(good.imageAssetKey);
	const lineTotal = good.unitPriceCents * quantity;

	return (
		<section className="grid gap-8 lg:grid-cols-[1fr_360px]">
			<div className="space-y-4">
				<Link to="/goods" className="text-[length:var(--text-meta)] text-brown">
					← 常规商品
				</Link>
				<div className="border border-line bg-paper p-6">
					<div className="flex min-h-[220px] items-center justify-center border border-dashed border-line bg-linen/30">
						{img ? (
							<img
								src={img}
								alt=""
								className="max-h-64 max-w-full object-contain p-4"
							/>
						) : (
							<span className="text-brown">
								{RETAIL_GOOD_CATEGORY_LABELS[good.category]}
							</span>
						)}
					</div>
					<h1 className="mt-4 font-display text-[length:var(--text-module)] text-ink">
						{good.name}
					</h1>
					<p className="mt-2 text-[length:var(--text-body)] text-brown">
						{good.description}
					</p>
					<p className="mt-3 text-[length:var(--text-meta)] text-ochre">
						{RETAIL_GOOD_CATEGORY_LABELS[good.category]} · MOQ {good.moq} ·{" "}
						{formatUsdCents(good.unitPriceCents)} / 件
					</p>
				</div>
			</div>

			<aside className="h-fit space-y-4 border border-line bg-paper p-5">
				<h2 className="font-display text-lg text-ink">下单（人工确认）</h2>
				{orderId ? (
					<div className="space-y-2 border border-moss/40 bg-moss/10 px-3 py-3 text-brown">
						<p className="font-medium text-ink">已提交</p>
						<p className="text-[length:var(--text-body)]">
							订单号 <code>{orderId}</code>，状态：
							{RETAIL_ORDER_STATUS_LABELS.pending_confirm}
						</p>
						<p className="text-[length:var(--text-mark)]">
							团队将核对库存与交期后联系您确认，不接入在线支付。
						</p>
					</div>
				) : (
					<>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								数量（MOQ {good.moq}）
							</span>
							<input
								type="number"
								min={good.moq}
								className="mt-1 w-full border border-line bg-linen/20 px-2 py-1.5"
								value={quantity}
								onChange={(e) =>
									setQuantity(Math.max(good.moq, Number(e.target.value) || good.moq))
								}
							/>
						</label>
						<p className="text-[length:var(--text-body)] text-ink">
							预估小计 {formatUsdCents(lineTotal)}
						</p>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								联系人 *
							</span>
							<input
								required
								placeholder="您的称呼或品牌联系人"
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={contactName}
								onChange={(e) => setContactName(e.target.value)}
							/>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								联系方式（微信 / 手机 / 邮箱）*
							</span>
							<input
								type="text"
								required
								placeholder="微信号、手机号或邮箱"
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={contactEmail}
								onChange={(e) => setContactEmail(e.target.value)}
							/>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								备注
							</span>
							<textarea
								rows={2}
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={note}
								onChange={(e) => setNote(e.target.value)}
								placeholder="颜色、规格等"
							/>
						</label>
						{submitError ? (
							<p className="text-brick text-[length:var(--text-body)]">
								{submitError}
							</p>
						) : null}
						<button
							type="button"
							disabled={submitting}
							className="w-full rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-50"
							onClick={() => void handleSubmit()}
						>
							{submitting ? "提交中…" : "提交人工确认"}
						</button>
					</>
				)}
			</aside>
		</section>
	);
}