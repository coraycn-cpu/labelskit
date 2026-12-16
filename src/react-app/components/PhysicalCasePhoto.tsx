import { paramImageFileUrl } from "../../shared/param-images";

interface PhysicalCasePhotoProps {
	assetKey: string;
	title?: string;
	className?: string;
	/** 画板顶栏等窄区域 */
	compact?: boolean;
}

/** 空白标实物案例图（样式详情 / 画板参考） */
export function PhysicalCasePhoto({
	assetKey,
	title = "实物案例",
	className = "",
	compact = false,
}: PhysicalCasePhotoProps) {
	const src = paramImageFileUrl(assetKey);
	return (
		<figure className={`space-y-2 ${className}`}>
			<figcaption
				className={
					compact
						? "text-[length:var(--text-mark)] font-medium text-ink"
						: "font-display text-lg text-ink"
				}
			>
				{title}
			</figcaption>
			<div className="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-linen/30">
				<img
					src={src}
					alt={title}
					className={
						compact
							? "max-h-28 w-full object-contain"
							: "max-h-[min(480px,70vh)] w-full object-contain"
					}
				/>
			</div>
			{compact ? null : (
				<p className="text-[length:var(--text-mark)] text-brown">
					参考实拍，进画板后在此基础上改自己的品牌内容。
				</p>
			)}
		</figure>
	);
}