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
}

const RULE_ORDER: ParamImageRule[] = ["required", "optional", "none"];

export function ParamImagesPanel({
	projectId,
	itemId,
	content,
	params,
	onUpdated,
}: ParamImagesPanelProps) {
	const imageParams = params
		.filter((p) => p.imageRule !== "none")
		.sort(
			(a, b) =>
				RULE_ORDER.indexOf(a.imageRule) - RULE_ORDER.indexOf(b.imageRule),
		);

	if (imageParams.length === 0) return null;

	return (
		<fieldset className="space-y-3 border border-line p-3">
			<legend className="px-1 text-brown">参数图片</legend>
			<p className="text-[length:var(--text-meta)] text-brown">
				材质/底色可传参考图填充画布纹理与色块；Logo/主视觉等必传项无图无法接近成品。
			</p>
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
		</fieldset>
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