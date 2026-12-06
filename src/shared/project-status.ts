/** 设计项目状态中文展示（API 仍使用英文枚举）。 */

const STATUS_LABELS: Record<string, string> = {
	draft: "设计中",
	designing: "设计中",
	pending_confirm: "待确认",
	pending_quote: "待报价",
};

export function projectStatusLabel(status: string): string {
	return STATUS_LABELS[status] ?? status;
}