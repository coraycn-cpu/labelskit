import { useRef, useState } from "react";
import type { MaterialType } from "../../../shared/catalog";
import { paramImageFileUrl } from "../../../shared/param-images";
import {
	findPresetParamImage,
	listPresetImageSlots,
} from "../../../shared/preset-param-images";
import type {
	ProductTypeEditableBody,
	ProductTypeSpec,
	PresetParamImage,
} from "../../../shared/product-types";
import {
	deleteAdminPresetParamImage,
	explainAdminError,
	uploadAdminPresetParamImage,
} from "../../lib/admin-api";

interface Props {
	materialType: MaterialType;
	draft: ProductTypeEditableBody;
	onDraftImagesChange: (presetParamImages: ProductTypeEditableBody["presetParamImages"]) => void;
}

export function ProductTypePresetImages({
	materialType,
	draft,
	onDraftImagesChange,
}: Props) {
	const specLike: Pick<
		ProductTypeSpec,
		"params" | "materialPresets" | "presetParamImages"
	> = {
		params: draft.params,
		materialPresets: draft.materialPresets,
		presetParamImages: draft.presetParamImages,
	};
	const slots = listPresetImageSlots(specLike as ProductTypeSpec);

	if (slots.length === 0) {
		return (
			<p className="text-[length:var(--text-mark)] text-brown">
				当前类型无「可以上传 / 必须上传」的预设项。
			</p>
		);
	}

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-mark)] text-brown">
				为材质/底色等预设上传实物图或渲染图，存 R2 并与取值绑定；前台画布选用该预设时自动填充预览（用户项目内上传的图优先）。
			</p>
			{slots.map((slot) => (
				<fieldset
					key={slot.paramKey}
					className="space-y-2 border border-line/80 p-3"
				>
					<legend className="px-1 text-ink">{slot.label}</legend>
					<ul className="space-y-2">
						{slot.values.map((value) => (
							<PresetImageRow
								key={`${slot.paramKey}:${value}`}
								materialType={materialType}
								paramKey={slot.paramKey}
								value={value}
								asset={findPresetParamImage(
									specLike as ProductTypeSpec,
									slot.paramKey,
									value,
								)}
								onUpdated={onDraftImagesChange}
							/>
						))}
					</ul>
				</fieldset>
			))}
		</div>
	);
}

function PresetImageRow({
	materialType,
	paramKey,
	value,
	asset,
	onUpdated,
}: {
	materialType: MaterialType;
	paramKey: string;
	value: string;
	asset: PresetParamImage | undefined;
	onUpdated: (presetParamImages: ProductTypeEditableBody["presetParamImages"]) => void;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function onPick(file: File | null) {
		if (!file) return;
		setBusy(true);
		setError(null);
		try {
			const res = await uploadAdminPresetParamImage(
				materialType,
				paramKey,
				value,
				file,
			);
			onUpdated(res.productType.presetParamImages);
		} catch (e) {
			setError(
				explainAdminError(e instanceof Error ? e.message : "upload_failed"),
			);
		} finally {
			setBusy(false);
		}
	}

	async function onRemove() {
		if (!asset) return;
		if (!window.confirm(`移除「${value}」的预设图？`)) return;
		setBusy(true);
		setError(null);
		try {
			const res = await deleteAdminPresetParamImage(
				materialType,
				paramKey,
				value,
			);
			onUpdated(res.productType.presetParamImages);
		} catch (e) {
			setError(
				explainAdminError(e instanceof Error ? e.message : "delete_failed"),
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<li className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-line/60 bg-linen/20 px-2 py-1.5">
			<span className="min-w-[6rem] font-mono text-sm text-ink">{value}</span>
			{asset ? (
				<img
					src={paramImageFileUrl(asset.assetKey)}
					alt={value}
					className="h-10 w-14 border border-line object-contain bg-paper"
				/>
			) : (
				<span className="text-[length:var(--text-meta)] text-brown">未上传</span>
			)}
			<button
				type="button"
				disabled={busy}
				className="rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-0.5 text-ink disabled:opacity-50"
				onClick={() => inputRef.current?.click()}
			>
				{asset ? "更换" : "上传"}
			</button>
			{asset ? (
				<button
					type="button"
					disabled={busy}
					className="text-[length:var(--text-meta)] text-brown underline disabled:opacity-50"
					onClick={() => void onRemove()}
				>
					移除
				</button>
			) : null}
			<input
				ref={inputRef}
				type="file"
				accept="image/*"
				className="hidden"
				onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
			/>
			{error ? <span className="text-ochre">{error}</span> : null}
		</li>
	);
}