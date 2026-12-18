import { Router } from "express";

import { requireAdmin, requireAuth } from "../core/middleware/auth";
import { accountRouter } from "../modules/account/account.routes";
import { adminRouter } from "../modules/admin/admin.routes";
import { authRouter } from "../modules/auth/auth.routes";
import { cartRouter } from "../modules/cart/cart.routes";
import { catalogRouter } from "../modules/catalog/catalog.routes";
import { adminOrdersRouter, publicOrdersRouter } from "../modules/orders/order.routes";
import {
  adminSubmissionsRouter,
  publicSubmissionsRouter,
} from "../modules/submissions/submission.routes";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({
    success: true,
    message: "LPPM backend is running.",
    data: { timestamp: new Date().toISOString() },
  });
});

router.use("/auth", authRouter);
router.use("/", accountRouter);
router.use("/", catalogRouter);
router.use("/cart", cartRouter);
router.use("/orders", publicOrdersRouter);
router.use("/submissions", publicSubmissionsRouter);

const adminScope = Router();
adminScope.use(requireAuth, requireAdmin);
adminScope.use(adminRouter);
adminScope.use(adminOrdersRouter);
adminScope.use("/submissions", adminSubmissionsRouter);

router.use("/admin", adminScope);

export default router;
