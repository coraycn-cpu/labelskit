import { useRef, useState } from "react";
import type { ItemContent } from "../../../shared/item-content";
import { findParamImage, paramImageFileUrl } from "../../../shared/param-images";
import {
	PARAM_IMAGE_RULE_LABELS,
	type ParamImageRule,
	type ProductParamSpec,
} from "../../../shared/product-types";
import { uploadParamImage } from "../../lib/projects-api";

interface ParamImagesPanelProps {
	projectId: string;
	itemId: string;
	content: ItemContent;
	params: ProductParamSpec[];
	onUpdated: () => void;
	/** 仅展示必须上传项（右侧属性栏默认），可选参考图不占空间 */
	requiredOnly?: boolean;
}

const RULE_ORDER: ParamImageRule[] = ["required", "optional", "none"];

export function ParamImagesPanel({
	projectId,
	itemId,
	content,
	params,
	onUpdated,
	requiredOnly = false,
}: ParamImagesPanelProps) {
	const imageParams = params
		.filter((p) =>
			requiredOnly ? p.imageRule === "required" : p.imageRule !== "none",
		)
		.sort(
			(a, b) =>
				RULE_ORDER.indexOf(a.imageRule) - RULE_ORDER.indexOf(b.imageRule),
		);

	if (imageParams.length === 0) {
		return requiredOnly ? (
			<p className="text-brown/80">本物料无必传图片。</p>
		) : null;
	}

	return (
		<div className="space-y-2">
			{!requiredOnly ? (
				<p className="text-[length:var(--text-meta)] text-brown">
					材质/底色可传参考图；Logo 等必传项无图无法接近成品。
				</p>
			) : null}
			{imageParams.map((p) => (
				<ParamImageRow
					key={p.key}
					projectId={projectId}
					itemId={itemId}
					content={content}
					param={p}
					onUpdated={onUpdated}
				/>
			))}
		</div>
	);
}

function ParamImageRow({
	projectId,
	itemId,
	content,
	param,
	onUpdated,
}: {
	projectId: string;
	itemId: string;
	content: ItemContent;
	param: ProductParamSpec;
	onUpdated: () => void;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const asset = findParamImage(content, param.key);

	async function onPick(file: File | null) {
		if (!file) return;
		setBusy(true);
		setError(null);
		try {
			await uploadParamImage(projectId, itemId, param.key, file);
			onUpdated();
		} catch (e) {
			setError(e instanceof Error ? e.message : "upload_failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="rounded-[var(--radius-sm)] border border-line/80 bg-linen/30 p-2">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div>
					<p className="text-ink">{param.label}</p>
					<p className="text-[length:var(--text-meta)] text-brown">
						{PARAM_IMAGE_RULE_LABELS[param.imageRule]}
						{param.remark ? ` · ${param.remark}` : ""}
					</p>
				</div>
				<button
					type="button"
					disabled={busy}
					className="rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-1 text-ink disabled:opacity-50"
					onClick={() => inputRef.current?.click()}
				>
					{asset ? "更换图片" : "上传图片"}
				</button>
			</div>
			<input
				ref={inputRef}
				type="file"
				accept="image/*"
				className="hidden"
				onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
			/>
			{asset ? (
				<div className="mt-2 flex items-center gap-2">
					<img
						src={paramImageFileUrl(asset.assetKey)}
						alt={param.label}
						className="max-h-16 max-w-[8rem] border border-line object-contain bg-paper"
					/>
					<span className="text-[length:var(--text-meta)] text-brown">
						{asset.fileName}
					</span>
				</div>
			) : param.imageRule === "required" ? (
				<p className="mt-1 text-[length:var(--text-meta)] text-ochre">
					尚未上传（提交前须补齐）
				</p>
			) : null}
			{error ? <p className="mt-1 text-ochre">{error}</p> : null}
		</div>
	);
}