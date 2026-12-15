/** 常规商品（非设计类、定价销售）— 与四类缝制产品类型无关。 */

export type RetailGoodCategory = "accessory" | "packaging" | "other";

export const RETAIL_GOOD_CATEGORY_LABELS: Record<RetailGoodCategory, string> = {
	accessory: "通用小辅料",
	packaging: "通用包装",
	other: "其他",
};

export type RetailGoodStatus = "draft" | "published";

export interface RetailGoodRecord {
	id: string;
	slug: string;
	name: string;
	/** 简短说明 */
	description: string;
	category: RetailGoodCategory;
	/** 单价（美分） */
	unitPriceCents: number;
	moq: number;
	imageAssetKey: string | null;
	sortOrder: number;
	status: RetailGoodStatus;
	createdAt: string;
	updatedAt: string;
}

export interface RetailGoodWritableBody {
	name?: string;
	slug?: string;
	description?: string;
	category?: RetailGoodCategory;
	unitPriceCents?: number;
	moq?: number;
	imageAssetKey?: string | null;
	sortOrder?: number;
	status?: RetailGoodStatus;
}

export type RetailOrderStatus = "pending_confirm" | "confirmed" | "cancelled";

export const RETAIL_ORDER_STATUS_LABELS: Record<RetailOrderStatus, string> = {
	pending_confirm: "待人工确认",
	confirmed: "已确认",
	cancelled: "已取消",
};

export interface RetailOrderLine {
	goodsId: string;
	goodsName: string;
	goodsSlug: string;
	quantity: number;
	unitPriceCents: number;
	lineTotalCents: number;
}

export interface RetailOrderRecord {
	id: string;
	status: RetailOrderStatus;
	lines: RetailOrderLine[];
	totalCents: number;
	contactName: string;
	contactEmail: string;
	note: string;
	createdAt: string;
	updatedAt: string;
}

export interface CreateRetailOrderBody {
	goodsId: string;
	quantity: number;
	contactName?: string;
	contactEmail?: string;
	note?: string;
}

export interface RetailGoodsListResponse {
	goods: RetailGoodRecord[];
}

export interface RetailOrdersListResponse {
	orders: RetailOrderRecord[];
}