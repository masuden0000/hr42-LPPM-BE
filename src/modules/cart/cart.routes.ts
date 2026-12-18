import { Router } from "express";

import { requireAuth } from "../../core/middleware/auth";
import { validate } from "../../core/middleware/validate";
import { asyncHandler } from "../../core/http/async-handler";
import { bookIdParamSchema } from "../../core/http/validation";
import * as cartController from "./cart.controller";
import { addCartItemSchema, updateCartItemSchema } from "./cart.schema";

export const cartRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get("/", asyncHandler(cartController.getCart));
cartRouter.post(
  "/items",
  validate({ body: addCartItemSchema }),
  asyncHandler(cartController.addCartItem),
);
cartRouter.patch(
  "/items/:bookId",
  validate({ params: bookIdParamSchema, body: updateCartItemSchema }),
  asyncHandler(cartController.updateCartItem),
);
cartRouter.delete(
  "/items/:bookId",
  validate({ params: bookIdParamSchema }),
  asyncHandler(cartController.removeCartItem),
);
cartRouter.delete("/", asyncHandler(cartController.clearCart));
