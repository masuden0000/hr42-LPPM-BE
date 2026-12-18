import { Router } from "express";

import { asyncHandler } from "../../core/http/async-handler";
import { idParamSchema } from "../../core/http/validation";
import { requireAuth } from "../../core/middleware/auth";
import { validate } from "../../core/middleware/validate";
import * as adminOrderController from "./admin-order.controller";
import * as orderController from "./order.controller";
import {
  adminOrderListQuerySchema,
  createOrderSchema,
  orderListQuerySchema,
} from "./order.schema";

export const publicOrdersRouter = Router();

publicOrdersRouter.use(requireAuth);
publicOrdersRouter.get(
  "/",
  validate({ query: orderListQuerySchema }),
  asyncHandler(orderController.listOrders),
);
publicOrdersRouter.post(
  "/",
  validate({ body: createOrderSchema }),
  asyncHandler(orderController.createOrder),
);
publicOrdersRouter.get(
  "/:id",
  validate({ params: idParamSchema }),
  asyncHandler(orderController.getOrderDetail),
);
publicOrdersRouter.post(
  "/:id/pay",
  validate({ params: idParamSchema }),
  asyncHandler(orderController.payOrder),
);

export const adminOrdersRouter = Router();

adminOrdersRouter.get(
  "/orders",
  validate({ query: adminOrderListQuerySchema }),
  asyncHandler(adminOrderController.listAdminOrders),
);
adminOrdersRouter.get(
  "/orders/:id",
  validate({ params: idParamSchema }),
  asyncHandler(adminOrderController.getAdminOrder),
);
