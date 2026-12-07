import { Hono } from "hono";
import { buildProductTypesApiPayload } from "../../shared/product-types";

export const productTypeRoutes = new Hono<{ Bindings: Env }>();

productTypeRoutes.get("/", (c) => c.json(buildProductTypesApiPayload()));