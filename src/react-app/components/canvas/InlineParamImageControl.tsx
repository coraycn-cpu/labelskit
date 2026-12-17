import { useRef, useState } from "react";
import type { ItemContent } from "../../../shared/item-content";
import { findParamImage, paramImageFileUrl } from "../../../shared/param-images";
import { uploadParamImage } from "../../lib/projects-api";

interface Props {
	projectId: string;
	itemId: string;
	paramKey: string;
	content: ItemContent;
	onUpdated: () => void;
	/** 无图时的按钮文案 */
	emptyLabel?: string;
	/** 有图时的按钮文案 */
	replaceLabel?: string;
}

export function InlineParamImageControl({
	projectId,
	itemId,
	paramKey,
	content,
	onUpdated,
	emptyLabel = "上传",
	replaceLabel = "更换",
}: Props) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const asset = findParamImage(content, paramKey);

	async function onPick(file: File | null) {
		if (!file) return;
		setBusy(true);
		setError(null);
		try {
			await uploadParamImage(projectId, itemId, paramKey, file);
			onUpdated();
		} catch (e) {
			setError(e instanceof Error ? e.message : "upload_failed");
		} finally {
			setBusy(false);
			if (inputRef.current) inputRef.current.value = "";
		}
	}

	return (
		<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
			{asset ? (
				<img
					src={paramImageFileUrl(asset.assetKey)}
					alt=""
					className="h-7 w-7 shrink-0 border border-line object-contain bg-paper"
				/>
			) : null}
			<button
				type="button"
				disabled={busy}
				className="shrink-0 rounded border border-line bg-paper px-1.5 py-0.5 text-[9px] text-ink disabled:opacity-50"
				onClick={(e) => {
					e.stopPropagation();
					inputRef.current?.click();
				}}
			>
				{busy ? "…" : asset ? replaceLabel : emptyLabel}
			</button>
			<input
				ref={inputRef}
				type="file"
				accept="image/*"
				className="hidden"
				onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
			/>
			{error ? (
				<span className="text-[9px] text-ochre">{error}</span>
			) : null}
		</div>
	);
}