import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { ProjectBundleResponse } from "../../shared/design";
import { fetchProjectBundle } from "../lib/projects-api";

interface ProjectLoadState {
	key: string | null;
	bundle: ProjectBundleResponse | null;
	error: string | null;
}

export function CanvasPage() {
	const [searchParams] = useSearchParams();
	const projectId = searchParams.get("projectId");

	const [loadState, setLoadState] = useState<ProjectLoadState>({
		key: null,
		bundle: null,
		error: null,
	});

	useEffect(() => {
		if (!projectId) {
			return;
		}

		let cancelled = false;

		fetchProjectBundle(projectId)
			.then((data) => {
				if (!cancelled) {
					setLoadState({
						key: projectId,
						bundle: data,
						error: null,
					});
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setLoadState({
						key: projectId,
						bundle: null,
						error: err instanceof Error ? err.message : "load_failed",
					});
				}
			});

		return () => {
			cancelled = true;
		};
	}, [projectId]);

	const loading = Boolean(projectId) && loadState.key !== projectId;
	const bundle =
		projectId && loadState.key === projectId ? loadState.bundle : null;
	const error =
		projectId && loadState.key === projectId ? loadState.error : null;

	const firstItem = bundle?.items[0];

	return (
		<section className="space-y-4">
			<p className="text-[length:var(--text-meta)] text-ochre">
				多物料画板 · 承接详情参数（Phase 2）
			</p>
			<h1 className="font-display text-[length:var(--text-hero)]">
				画板工作台
			</h1>

			{projectId ? (
				<div className="space-y-2 border border-line bg-paper p-4">
					{loading ? (
						<p className="text-brown">加载设计项目…</p>
					) : error ? (
						<p className="text-brick">无法加载项目：{error}</p>
					) : bundle && firstItem ? (
						<>
							<p className="font-display text-lg text-ink">
								{bundle.project.name}
							</p>
							<p className="text-[length:var(--text-meta)] text-brown">
								项目 ID：{bundle.project.id}
							</p>
							<dl className="mt-3 grid gap-2 text-[length:var(--text-body)] sm:grid-cols-2">
								<div>
									<dt className="text-[length:var(--text-mark)] text-brown">
										品牌（项目）
									</dt>
									<dd>{bundle.project.context.brandName}</dd>
								</div>
								<div>
									<dt className="text-[length:var(--text-mark)] text-brown">
										来源样式
									</dt>
									<dd>
										{bundle.project.context.sourceStyleName}
									</dd>
								</div>
								<div>
									<dt className="text-[length:var(--text-mark)] text-brown">
										首个物料
									</dt>
									<dd>{firstItem.name}</dd>
								</div>
								<div>
									<dt className="text-[length:var(--text-mark)] text-brown">
										材质
									</dt>
									<dd>{firstItem.params.material}</dd>
								</div>
								<div>
									<dt className="text-[length:var(--text-mark)] text-brown">
										尺寸 / 折法
									</dt>
									<dd>
										{firstItem.params.finishedWidthMm}×
										{firstItem.params.finishedHeightMm} mm ·{" "}
										{firstItem.params.foldMethod}
									</dd>
								</div>
								<div>
									<dt className="text-[length:var(--text-mark)] text-brown">
										车缝位 / 数量
									</dt>
									<dd>
										{firstItem.params.sewPlacement} ·{" "}
										{firstItem.params.quantity} pcs
									</dd>
								</div>
							</dl>
						</>
					) : null}
				</div>
			) : (
				<p className="text-[length:var(--text-body)] text-brown">
					从商品详情页进入可将参数写入设计项目。当前未附带 projectId。
				</p>
			)}

			<div className="relative min-h-[360px] border border-dashed border-line bg-paper">
				<div
					aria-hidden
					className="pointer-events-none absolute inset-0 opacity-40"
					style={{
						backgroundImage:
							"linear-gradient(to right, var(--color-line) 1px, transparent 1px), linear-gradient(to bottom, var(--color-line) 1px, transparent 1px)",
						backgroundSize: "25px 25px",
					}}
				/>
				<div className="relative flex h-full min-h-[360px] items-center justify-center p-8 text-center">
					<p className="max-w-md text-[length:var(--text-body)] text-brown">
						中央画布占位（5mm/25mm 网格视觉示意）。毫米比例尺、折线、安全区与参数抽屉在
						Phase 3+ 实现。
					</p>
				</div>
			</div>

			<Link to="/" className="text-brown">
				返回样式库
			</Link>
		</section>
	);
}