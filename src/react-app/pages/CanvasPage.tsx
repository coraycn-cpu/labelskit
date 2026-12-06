import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { ProjectBundleResponse } from "../../shared/design";
import { CanvasWorkbench } from "../components/canvas/CanvasWorkbench";
import {
	explainProjectError,
	fetchProjectBundle,
} from "../lib/projects-api";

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

	if (!projectId) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
				<p className="text-[length:var(--text-body)] text-brown">
					请从商品详情页进入画板，或附带 <code>projectId</code>{" "}
					查询参数。
				</p>
				<Link to="/" className="text-brown">
					返回样式库
				</Link>
			</div>
		);
	}

	if (loading) {
		return (
			<div className="flex flex-1 items-center justify-center p-8 text-brown">
				加载设计项目…
			</div>
		);
	}

	if (error || !bundle) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-3 p-8">
				<p className="text-brick">
					无法加载项目：
					{error ? explainProjectError(error) : "未知错误"}
				</p>
				<Link to="/" className="text-brown">
					返回样式库
				</Link>
			</div>
		);
	}

	return (
		<CanvasWorkbench
			projectId={projectId}
			initialBundle={bundle}
			onBundleChange={(next) =>
				setLoadState((prev) =>
					prev.key === projectId
						? { ...prev, bundle: next }
						: prev,
				)
			}
		/>
	);
}