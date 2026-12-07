import type { ProductTypesApiPayload } from "../../shared/product-types";

export async function fetchProductTypes(): Promise<ProductTypesApiPayload> {
	const res = await fetch("/api/product-types");
	if (!res.ok) throw new Error("product_types_load_failed");
	return res.json() as Promise<ProductTypesApiPayload>;
}