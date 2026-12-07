import type { ItemContent } from "../../shared/item-content";
import { UPLOAD_PRODUCTION_DISCLAIMER } from "../../shared/upload-source";
import {
	confirmItemUpload,
	registerItemUpload,
} from "../lib/projects-api";
import type { UploadFileKind } from "../../shared/upload-source";
import { useRef, useState } from "react";

interface UploadSourcePanelProps {
	projectId: string;
	itemId: string;
	content: ItemContent;
	onUpdated: () => void;
}

export function UploadSourcePanel({
	projectId,
	itemId,
	content,
	onUpdated,
}: UploadSourcePanelProps) {
	const [fileName, setFileName] = useState("");
	const [kind, setKind] = useState<UploadFileKind>("legacy_label");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const upload = content.uploadSource;

	async function runUpload(file: File) {
		setBusy(true);
		setError(null);
		try {
			const buf = await file.arrayBuffer();
			const bytes = new Uint8Array(buf);
			let binary = "";
			for (let i = 0; i < bytes.length; i++) {
				binary += String.fromCharCode(bytes[i]!);
			}
			await registerItemUpload(projectId, itemId, {
				fileName: file.name,
				mimeType: file.type || "application/octet-stream",
				kind,
				fileBase64: btoa(binary),
			});
			setFileName(file.name);
			onUpdated();
		} catch (e) {
			setError(e instanceof Error ? e.message : "upload_failed");
		} finally {
			setBusy(false);
		}
	}

	async function confirm(flags: {
		confirmRecognition: boolean;
		confirmForDesign: boolean;
	}) {
		setBusy(true);
		setError(null);
		try {
			await confirmItemUpload(projectId, itemId, flags);
			onUpdated();
		} catch (e) {
			setError(e instanceof Error ? e.message : "confirm_failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<fieldset className="space-y-2 border border-line p-3">
			<legend className="px-1 text-brown">上传 Logo / 已有标签</legend>
			<p className="text-[length:var(--text-meta)] text-brown">
				{UPLOAD_PRODUCTION_DISCLAIMER}
			</p>

			<label className="block">
				<span className="text-brown">文件</span>
				<input
					ref={fileInputRef}
					type="file"
					accept="image/*,.pdf"
					disabled={busy}
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink disabled:opacity-50"
					onChange={(e) => {
						const f = e.target.files?.[0];
						if (f) void runUpload(f);
					}}
				/>
				{fileName ? (
					<p className="mt-0.5 text-[length:var(--text-meta)] text-brown">
						已选：{fileName}
					</p>
				) : null}
			</label>
			<label className="block">
				<span className="text-brown">类型</span>
				<select
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={kind}
					onChange={(e) => setKind(e.target.value as UploadFileKind)}
				>
					<option value="logo">Logo</option>
					<option value="reference_image">参考图</option>
					<option value="legacy_label">旧标签 / PDF</option>
				</select>
			</label>
			{upload?.assetKey && upload.mimeType.startsWith("image/") ? (
				<img
					src={`/api/files/${upload.assetKey.split("/").map(encodeURIComponent).join("/")}`}
					alt=""
					className="max-h-24 max-w-full border border-line object-contain"
				/>
			) : null}

			{upload ? (
				<div className="space-y-2 rounded-[var(--radius-sm)] bg-linen/40 p-2 text-[length:var(--text-mark)]">
					<p className="text-ink">
						识别结果（置信度 {(upload.recognition.confidence * 100).toFixed(0)}
						%）
					</p>
					<p>
						建议尺寸：{upload.recognition.suggestedWidthMm} ×{" "}
						{upload.recognition.suggestedHeightMm} mm
					</p>
					<ul className="list-disc pl-4 text-brown">
						{upload.recognition.notes.map((n) => (
							<li key={n}>{n}</li>
						))}
					</ul>
					<label className="flex items-center gap-2">
						<input
							type="checkbox"
							checked={upload.userConfirmedRecognition}
							onChange={(e) =>
								void confirm({
									confirmRecognition: e.target.checked,
									confirmForDesign: upload.userConfirmedForDesign,
								})
							}
						/>
						我已核对识别结果
					</label>
					<label className="flex items-center gap-2">
						<input
							type="checkbox"
							checked={upload.userConfirmedForDesign}
							disabled={!upload.userConfirmedRecognition}
							onChange={(e) =>
								void confirm({
									confirmRecognition: true,
									confirmForDesign: e.target.checked,
								})
							}
						/>
						确认将识别参数用于画板设计（原文件仍不可直接生产）
					</label>
				</div>
			) : null}

			{error ? <p className="text-ochre">{error}</p> : null}
		</fieldset>
	);
}