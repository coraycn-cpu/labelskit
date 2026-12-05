import type {
	AiAssistAction,
	AiAssistResponse,
	AiUndoSnapshot,
} from "../../../shared/ai-assist";

const ACTIONS: { id: AiAssistAction; label: string }[] = [
	{ id: "layout", label: "AI 自动排版" },
	{ id: "translate", label: "AI 翻译多语言" },
	{ id: "content_check", label: "AI 检查内容" },
	{ id: "sewing_suggestion", label: "AI 推荐车缝位" },
];

interface AiAssistPanelProps {
	loading: boolean;
	pending: AiAssistResponse | null;
	canUndo: boolean;
	onRun: (action: AiAssistAction) => void;
	onConfirm: () => void;
	onDismiss: () => void;
	onUndo: () => void;
}

export function AiAssistPanel({
	loading,
	pending,
	canUndo,
	onRun,
	onConfirm,
	onDismiss,
	onUndo,
}: AiAssistPanelProps) {
	return (
		<div className="space-y-2 border-t border-ai bg-ai/35 px-3 py-2 text-[length:var(--text-mark)]">
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-brown">✦ AI 助手（mock）</span>
				{ACTIONS.map((a) => (
					<button
						key={a.id}
						type="button"
						disabled={loading}
						onClick={() => onRun(a.id)}
						className="rounded-[var(--radius-sm)] border border-ochre/60 bg-paper px-2 py-0.5 text-brown hover:border-brown disabled:opacity-50"
					>
						{a.label}
					</button>
				))}
				{canUndo ? (
					<button
						type="button"
						onClick={onUndo}
						className="ml-auto rounded-[var(--radius-sm)] border border-line px-2 py-0.5 text-brown"
					>
						撤销上次确认
					</button>
				) : null}
			</div>

			{pending ? (
				<AiPreviewCard
					response={pending}
					onConfirm={onConfirm}
					onDismiss={onDismiss}
				/>
			) : (
				<p className="text-brown/80">
					AI 建议可预览；确认后写入。生产参数仅在您确认车缝建议时修改。
				</p>
			)}
		</div>
	);
}

function AiPreviewCard({
	response,
	onConfirm,
	onDismiss,
}: {
	response: AiAssistResponse;
	onConfirm: () => void;
	onDismiss: () => void;
}) {
	return (
		<div className="rounded-[var(--radius-sm)] border border-ochre/70 bg-paper p-3 text-ink">
			<p className="font-display text-sm">{response.intro}</p>
			{response.contentProposal ? (
				<p className="mt-1 text-brown">
					内容变更：{response.contentProposal.summary}
				</p>
			) : null}
			{response.sewingProposal ? (
				<p className="mt-1 text-brick">
					生产参数建议（需确认）：{response.sewingProposal.summary}{" "}
					· {response.sewingProposal.sewPlacement}
				</p>
			) : null}
			{response.checkInsight ? (
				<ul className="mt-1 list-inside list-disc text-brown">
					{response.checkInsight.messages.map((m) => (
						<li key={m}>{m}</li>
					))}
				</ul>
			) : null}
			<div className="mt-2 flex flex-wrap gap-2">
				{response.contentProposal || response.sewingProposal ? (
					<button
						type="button"
						onClick={onConfirm}
						className="rounded-[var(--radius-sm)] bg-brick px-3 py-1 text-paper"
					>
						确认写入
					</button>
				) : null}
				<button
					type="button"
					onClick={onDismiss}
					className="rounded-[var(--radius-sm)] border border-line px-3 py-1 text-brown"
				>
					关闭
				</button>
			</div>
		</div>
	);
}

export type { AiUndoSnapshot };