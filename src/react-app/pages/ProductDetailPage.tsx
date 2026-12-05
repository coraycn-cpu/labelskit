import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { SwatchPreview } from "../components/SwatchPreview";
import {
	fetchStyle,
	fetchSuite,
	formatMoq,
	formatReferencePrice,
	type CatalogMeta,
	type StyleCard,
	type SuiteCard,
} from "../lib/catalog-api";

type DetailPayload =
	| { kind: "style"; item: StyleCard; meta: CatalogMeta }
	| { kind: "suite"; item: SuiteCard; meta: CatalogMeta };

interface DetailFetchState {
	key: string | null;
	detail: DetailPayload | null;
	error: string | null;
}

export function ProductDetailPage() {
	const { productId = "" } = useParams();
	const [searchParams] = useSearchParams();
	const preferSuite = searchParams.get("kind") === "suite";
	const requestKey = `${productId}:${preferSuite ? "suite" : "style"}`;

	const [fetchState, setFetchState] = useState<DetailFetchState>({
		key: null,
		detail: null,
		error: null,
	});

	useEffect(() => {
		let cancelled = false;

		async function load(): Promise<DetailPayload> {
			if (!productId) {
				throw new Error("missing_product_id");
			}

			if (preferSuite) {
				try {
					const { suite, meta } = await fetchSuite(productId);
					return { kind: "suite", item: suite, meta };
				} catch {
					/* fall through to style lookup */
				}
			}

			try {
				const { style, meta } = await fetchStyle(productId);
				return { kind: "style", item: style, meta };
			} catch {
				const { suite, meta } = await fetchSuite(productId);
				return { kind: "suite", item: suite, meta };
			}
		}

		load()
			.then((payload) => {
				if (!cancelled) {
					setFetchState({
						key: requestKey,
						detail: payload,
						error: null,
					});
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setFetchState({
						key: requestKey,
						detail: null,
						error: err instanceof Error ? err.message : "not_found",
					});
				}
			});

		return () => {
			cancelled = true;
		};
	}, [productId, preferSuite, requestKey]);

	const loading = fetchState.key !== requestKey;
	const detail = fetchState.key === requestKey ? fetchState.detail : null;
	const error = fetchState.key === requestKey ? fetchState.error : null;

	const materialLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const m of detail?.meta.materialTypes ?? []) map[m.id] = m.label;
		return map;
	}, [detail]);

	const styleLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const t of detail?.meta.styleTags ?? []) map[t.id] = t.label;
		return map;
	}, [detail]);

	return (
		<section className="space-y-5">
			<p className="text-[length:var(--text-meta)] text-ochre">
				商品详情 · Phase 1 入口壳（完整参数与多视图预览见 Phase 2）
			</p>

			{loading ? (
				<p className="border border-dashed border-line bg-paper p-6 text-brown">
					加载样式…
				</p>
			) : null}

			{error ? (
				<div className="space-y-3 border border-brick/40 bg-paper p-6">
					<p className="text-brick">未找到对应样式或套装（{error}）。</p>
					<Link to="/" className="text-brown">
						返回首页样式库
					</Link>
				</div>
			) : null}

			{detail ? (
				<div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
					<div className="border border-line bg-paper p-3">
						<SwatchPreview
							preview={detail.item.preview}
							kind={
								detail.kind === "suite"
									? "suite"
									: detail.item.materialType
							}
							badge={
								detail.kind === "suite"
									? "品牌套装"
									: (materialLabels[detail.item.materialType] ??
										detail.item.materialType)
							}
						/>
					</div>

					<div className="space-y-3 border border-line bg-paper p-6">
						<div className="flex flex-wrap gap-1.5">
							{detail.item.styleTags.map((tag) => (
								<span
									key={tag}
									className="rounded-[var(--radius-sm)] border border-line px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown"
								>
									{styleLabels[tag] ?? tag}
								</span>
							))}
						</div>

						<h1 className="font-display text-[length:var(--text-hero)] leading-tight">
							{detail.item.name}
						</h1>

						{detail.kind === "style" ? (
							<>
								<p className="text-[length:var(--text-body)] text-brown">
									{detail.item.defaultMaterial} ·{" "}
									{detail.item.defaultSize} · {detail.item.defaultFold}
								</p>
								<p className="text-[length:var(--text-meta)] text-brown">
									默认车缝位：{detail.item.defaultSewPlacement}
								</p>
								{detail.item.isPlaceholder ? (
									<p className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ai px-3 py-2 text-[length:var(--text-meta)] text-brown">
										吊牌为 MVP 占位，完整吊牌生产能力将在后续阶段开放。
									</p>
								) : null}
								<p className="font-display text-xl text-ink">
									{formatMoq(detail.item.moq)} ·{" "}
									{formatReferencePrice(
										detail.item.referencePriceCents,
									)}
								</p>
							</>
						) : (
							<>
								<p className="text-[length:var(--text-body)] text-brown">
									包含物料：
									{detail.item.materials
										.map((m) => materialLabels[m] ?? m)
										.join(" + ")}
								</p>
								<p className="font-display text-xl text-ink">
									{formatMoq(detail.item.moq)} ·{" "}
									{detail.item.referencePriceLabel}{" "}
									{formatReferencePrice(
										detail.item.referencePriceCents,
									)}
								</p>
							</>
						)}

						<div className="flex flex-wrap gap-3 pt-2">
							<Link
								to="/canvas"
								className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper no-underline hover:text-paper hover:opacity-90"
							>
								进入多物料画板（壳）
							</Link>
							<Link
								to="/"
								className="rounded-[var(--radius-sm)] border border-line px-4 py-2 text-brown no-underline hover:border-brown hover:text-ink"
							>
								返回样式库
							</Link>
						</div>
					</div>
				</div>
			) : null}
		</section>
	);
}
