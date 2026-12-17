/**
 * 轻量编辑条：规格线稿/实缝切换。
 * 成品尺寸由空白标锁定；换尺寸请回样式库另选。四轴 / 材料 / 车缝位在顶栏与右侧规格只读展示。
 */

import type { DesignItemRecord } from "../../../shared/design";
import type { PreviewRenderMode } from "../../../shared/canvas-ui";
import { Link } from "react-router-dom";

interface LiteEditorBarProps {
	item: DesignItemRecord;
	previewMode: PreviewRenderMode;
	onPreviewModeChange: (mode: PreviewRenderMode) => void;
}

export function LiteEditorBar({
	item,
	previewMode,
	onPreviewModeChange,
}: LiteEditorBarProps) {
	return (
		<div className="flex flex-wrap items-center gap-3 border-b border-line bg-linen/40 px-3 py-2 text-[length:var(--text-mark)]">
			<div className="flex rounded-[var(--radius-sm)] border border-line p-0.5">
				{(
					[
						["spec", "规格线稿"],
						["sewn", "实缝效果"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						className={`rounded-[var(--radius-sm)] px-2 py-1 ${
							previewMode === id
								? "bg-brick text-paper"
								: "text-brown"
						}`}
						onClick={() => onPreviewModeChange(id)}
					>
						{label}
					</button>
				))}
			</div>

			<p className="text-brown/90">
				换尺寸请回{" "}
				<Link to="/" className="text-brick underline-offset-2 hover:underline">
					样式库
				</Link>
				另选空白标（当前：
				<span className="tabular-nums text-ink">
					{item.params.templateName || item.name}
				</span>
				）
			</p>
		</div>
	);
}