import { Link } from "react-router-dom";
import type { MaterialType } from "../../shared/catalog";

const PLACEMENTS: {
	materialType: MaterialType;
	title: string;
	description: string;
	sewHint: string;
}[] = [
	{
		materialType: "double_end_main_label",
		title: "两端缝主唛",
		description: "缝制于后领中间，两端夹在领片与衣身缝份内，两侧 Fold Back，Logo 朝外。",
		sewHint: "后领中间 · 两端夹缝",
	},
	{
		materialType: "single_end_main_label",
		title: "单端缝主唛",
		description: "后领上边车缝或对折夹缝；单侧 Fold Back。",
		sewHint: "后领中间 · 上边车缝",
	},
	{
		materialType: "single_end_size_label",
		title: "单端缝码标",
		description: "通常位于后领内侧或主唛旁，Size Pip 可见，尺码朝向穿着者。",
		sewHint: "后领 · 与主唛叠缝",
	},
	{
		materialType: "single_end_care_label",
		title: "单端缝洗水标",
		description: "侧缝顶 Seam Allowance；成分与洗涤符号朝内。",
		sewHint: "侧缝 · 上边车缝",
	},
];

export function SewingGuidePage() {
	return (
		<section className="space-y-8">
			<div className="space-y-2">
				<p className="text-[length:var(--text-meta)] text-ochre">缝制指南</p>
				<h1 className="font-display text-[length:var(--text-hero)] leading-tight">
					辅料在成衣上的缝制位置
				</h1>
				<p className="max-w-2xl text-[length:var(--text-body)] text-brown">
					面向服装工厂：下图示意主唛、码标、洗水标等在成衣上的推荐位置与车缝方向。
					进入画板后仍可按款式微调车缝位参数。
				</p>
			</div>

			<div className="grid gap-6 md:grid-cols-2">
				{PLACEMENTS.map((item) => (
					<article
						key={item.materialType}
						className="flex flex-col gap-3 border border-line bg-paper p-4"
					>
						<h2 className="font-display text-xl text-ink">{item.title}</h2>
						<p className="text-[length:var(--text-body)] text-brown">
							{item.description}
						</p>
						<p className="text-[length:var(--text-mark)] text-ochre">
							推荐车缝位：{item.sewHint}
						</p>
						<GarmentPlacementDiagram
							materialType={item.materialType}
							label={item.sewHint}
						/>
					</article>
				))}
			</div>

			<p className="text-[length:var(--text-meta)] text-brown">
				需要按款式出图？在
				<Link to="/custom" className="mx-1 text-ink underline">
					按参数开始设计
				</Link>
				或样式详情中进入画板，在「生产参数」里查看车缝边与偏移。
			</p>
		</section>
	);
}

function GarmentPlacementDiagram({
	materialType,
	label,
}: {
	materialType: MaterialType;
	label: string;
}) {
	const isSide = materialType === "single_end_care_label";
	const isNeck =
		materialType === "double_end_main_label" ||
		materialType === "single_end_main_label" ||
		materialType === "single_end_size_label";
	const isTag = false;

	return (
		<div className="flex flex-col items-center gap-2 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/40 p-4">
			<svg
				viewBox="0 0 200 220"
				className="h-48 w-full max-w-xs text-brown"
				role="img"
				aria-label={`${label} 成衣位置示意`}
			>
				<path
					d="M40 55 L100 30 L160 55 L175 85 L160 200 L40 200 L25 85 Z"
					fill="var(--color-paper)"
					stroke="currentColor"
					strokeWidth="2"
				/>
				<path
					d="M100 30 L100 95"
					stroke="currentColor"
					strokeWidth="1.5"
					strokeDasharray="4 4"
				/>
				{isNeck ? (
					<rect
						x={82}
						y={36}
						width={36}
						height={14}
						fill="var(--color-moss)"
						fillOpacity={0.4}
						stroke="var(--color-brick)"
						strokeWidth="1.5"
					/>
				) : null}
				{isSide ? (
					<rect
						x={158}
						y={108}
						width={12}
						height={44}
						fill="var(--color-moss)"
						fillOpacity={0.4}
						stroke="var(--color-brick)"
						strokeWidth="1.5"
					/>
				) : null}
				{isTag ? (
					<g>
						<line
							x1={100}
							y1={32}
							x2={100}
							y2={18}
							stroke="var(--color-brick)"
							strokeWidth="2"
						/>
						<rect
							x={88}
							y={4}
							width={24}
							height={14}
							rx={2}
							fill="var(--color-ai)"
							stroke="var(--color-brick)"
						/>
					</g>
				) : null}
			</svg>
			<p className="text-center text-[length:var(--text-mark)] text-brown">
				{label}
			</p>
		</div>
	);
}