import { useId } from "react";
import { washLabelCompositionProvided, type ItemContent } from "../../../shared/item-content";
import { GARMENT_FABRIC_PRESETS, type GarmentFabricPreset } from "../../../shared/garment-fabric-presets";
import { currentCareRecommendation } from "../../../shared/garment-fabric-apply";
import { listCareIssues, type CareIssue } from "../../../shared/care-validation";

interface ItemContentDrawerProps {
	content: ItemContent;
	rejectedCareIssues?: CareIssue[];
	onCommit: (composition: string) => void;
	onSelectPreset: (preset: GarmentFabricPreset) => void;
}

export function ItemContentDrawer({
	content,
	rejectedCareIssues,
	onCommit,
	onSelectPreset,
}: ItemContentDrawerProps) {
	const hintId = useId();
	const provided = washLabelCompositionProvided(content);
	const value = provided ? content.composition : "";
	const current = currentCareRecommendation(content);
	const issues = listCareIssues(content);

	return (
		<section className="space-y-2 border-t border-line/50 pt-2 text-[length:var(--text-mark)]">
			<label className="block font-medium text-ink">
				洗标成分
				<textarea
					key={value}
					rows={2}
					defaultValue={value}
					placeholder="例如：100% 棉"
					aria-describedby={hintId}
					className="mt-1 block w-full resize-y rounded border border-line bg-paper px-2 py-1 font-normal"
					onBlur={(e) => {
						if (e.currentTarget.value !== value) onCommit(e.currentTarget.value);
					}}
					onKeyDown={(e) => {
						if (e.nativeEvent.isComposing) return;
						if (e.key === "Escape") e.currentTarget.value = value;
						else if (e.key !== "Enter" || e.shiftKey) return;
						e.preventDefault();
						e.currentTarget.blur();
					}}
				/>
			</label>
			<p id={hintId} className="text-brown">
				回车或离开输入框时匹配护理；非标准配比或特殊工艺请按实际情况定稿。
			</p>
			<p role="status" className={provided ? "text-brown" : "text-brick"}>
				{!provided
					? "下载本洗标工厂 SVG 或提交人工工单前，请填写实际成分；模板示例不算。"
					: current
						? `${current.automatic ? "自动匹配" : "手选预设"}：${current.preset.label}。请核对实际护理要求。`
						: "请人工定稿：现有护理不会自动改写，可手选预设或编辑说明和符号。"}
			</p>
			{rejectedCareIssues?.length ? (
				<div role="alert" className="text-brick">
					<p>未添加所选护理内容：</p>
					<ul className="list-disc pl-4">
						{rejectedCareIssues.map(({ message }) => <li key={message}>{message}</li>)}
					</ul>
				</div>
			) : null}
			{issues.length > 0 && (
				<div className="text-brick" aria-live="polite">
					<p>本洗标需先修正以下护理内容，再下载 SVG 或提交新工单：</p>
					<ul className="list-disc pl-4">
						{issues.map(({ message }) => <li key={message}>{message}</li>)}
					</ul>
				</div>
			)}
			<div className="grid grid-cols-2 gap-1" aria-label="护理预设" role="group">
				{GARMENT_FABRIC_PRESETS.map((preset) => (
					<button
						key={preset.id}
						type="button"
						aria-pressed={current?.preset.id === preset.id}
						className="rounded border border-line px-2 py-1 text-left text-brown hover:border-brick aria-pressed:border-brick aria-pressed:bg-brick/10"
						onClick={() => onSelectPreset(preset)}
					>
						{preset.label}
					</button>
				))}
			</div>
		</section>
	);
}