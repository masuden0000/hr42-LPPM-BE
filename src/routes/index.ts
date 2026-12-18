import express, { Router } from "express";

import * as addressController from "../controllers/address.controller";
import * as adminCatalogController from "../controllers/admin-catalog.controller";
import * as adminOrderController from "../controllers/admin-order.controller";
import * as authController from "../controllers/auth.controller";
import * as cartController from "../controllers/cart.controller";
import * as catalogController from "../controllers/catalog.controller";
import * as categoryController from "../controllers/category.controller";
import * as orderController from "../controllers/order.controller";
import * as profileController from "../controllers/profile.controller";
import * as submissionController from "../controllers/submission.controller";
import { asyncHandler } from "../lib/async-handler";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  addCartItemSchema,
  adminBookListQuerySchema,
  adminOrderListQuerySchema,
  bookIdParamSchema,
  bookListQuerySchema,
  bookSearchQuerySchema,
  bulkDeleteCategoriesSchema,
  bulkDiscountBooksSchema,
  categoryPayloadSchema,
  createBookSchema,
  createOrderSchema,
  createSubmissionSchema,
  forgotPasswordSchema,
  idParamSchema,
  loginSchema,
  orderListQuerySchema,
  publicSubmissionSchema,
  registerSchema,
  resetPasswordSchema,
  submissionListQuerySchema,
  updateAddressSchema,
  updateBookSchema,
  updateBookStatusSchema,
  updateCartItemSchema,
  updateCategorySchema,
  updateEmailSchema,
  updatePasswordSchema,
  updateProfileSchema,
  updateSubmissionStatusSchema,
  uploadAdminProductMediaSchema,
  uploadAdminProductPreviewSchema,
  verifyOtpSchema,
  addressPayloadSchema,
} from "../validators/schemas.js";

const router = Router();

/* -------------------------------------------------------------------------- */
/* Health                                                                     */
/* -------------------------------------------------------------------------- */

router.get("/health", (_req, res) => {
  res.json({
    success: true,
    message: "LPPM backend is running.",
    data: { timestamp: new Date().toISOString() },
  });
});

/* -------------------------------------------------------------------------- */
/* Auth                                                                       */
/* -------------------------------------------------------------------------- */

router.post("/auth/register", validate({ body: registerSchema }), asyncHandler(authController.register));
router.post("/auth/login", validate({ body: loginSchema }), asyncHandler(authController.login));
router.post(
  "/auth/admin/login",
  validate({ body: loginSchema }),
  asyncHandler(authController.loginAdmin),
);
router.post(
  "/auth/forgot-password",
  validate({ body: forgotPasswordSchema }),
  asyncHandler(authController.requestPasswordReset),
);
router.post(
  "/auth/verify-otp",
  validate({ body: verifyOtpSchema }),
  asyncHandler(authController.verifyOtp),
);
router.post(
  "/auth/reset-password",
  validate({ body: resetPasswordSchema }),
  asyncHandler(authController.resetPassword),
);
router.get("/auth/me", requireAuth, asyncHandler(authController.me));
router.post("/auth/logout", requireAuth, asyncHandler(authController.logout));

/* -------------------------------------------------------------------------- */
/* Profile                                                                    */
/* -------------------------------------------------------------------------- */

router.patch(
  "/profile",
  requireAuth,
  validate({ body: updateProfileSchema }),
  asyncHandler(profileController.updateProfile),
);
router.patch(
  "/profile/password",
  requireAuth,
  validate({ body: updatePasswordSchema }),
  asyncHandler(profileController.updatePassword),
);
router.patch(
  "/profile/email",
  requireAuth,
  validate({ body: updateEmailSchema }),
  asyncHandler(profileController.updateEmail),
);

/* -------------------------------------------------------------------------- */
/* Addresses                                                                  */
/* -------------------------------------------------------------------------- */

router.get("/addresses", requireAuth, asyncHandler(addressController.listAddresses));
router.post(
  "/addresses",
  requireAuth,
  validate({ body: addressPayloadSchema }),
  asyncHandler(addressController.createAddress),
);
router.patch(
  "/addresses/:id",
  requireAuth,
  validate({ params: idParamSchema, body: updateAddressSchema }),
  asyncHandler(addressController.updateAddress),
);
router.delete(
  "/addresses/:id",
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(addressController.deleteAddress),
);

/* -------------------------------------------------------------------------- */
/* Public catalog                                                             */
/* -------------------------------------------------------------------------- */

router.get(
  "/books",
  validate({ query: bookListQuerySchema }),
  asyncHandler(catalogController.listBooks),
);
router.get(
  "/books/search",
  validate({ query: bookSearchQuerySchema }),
  asyncHandler(catalogController.searchBooks),
);
router.get("/book-collections", asyncHandler(catalogController.getBookCollections));
router.get(
  "/books/:id",
  validate({ params: idParamSchema }),
  asyncHandler(catalogController.getBookDetail),
);
router.get("/categories", asyncHandler(catalogController.listCategories));

/* -------------------------------------------------------------------------- */
/* Cart                                                                       */
/* -------------------------------------------------------------------------- */

router.get("/cart", requireAuth, asyncHandler(cartController.getCart));
router.post(
  "/cart/items",
  requireAuth,
  validate({ body: addCartItemSchema }),
  asyncHandler(cartController.addCartItem),
);
router.patch(
  "/cart/items/:bookId",
  requireAuth,
  validate({ params: bookIdParamSchema, body: updateCartItemSchema }),
  asyncHandler(cartController.updateCartItem),
);
router.delete(
  "/cart/items/:bookId",
  requireAuth,
  validate({ params: bookIdParamSchema }),
  asyncHandler(cartController.removeCartItem),
);
router.delete("/cart", requireAuth, asyncHandler(cartController.clearCart));

/* -------------------------------------------------------------------------- */
/* Orders                                                                     */
/* -------------------------------------------------------------------------- */

router.get(
  "/orders",
  requireAuth,
  validate({ query: orderListQuerySchema }),
  asyncHandler(orderController.listOrders),
);
router.post(
  "/orders",
  requireAuth,
  validate({ body: createOrderSchema }),
  asyncHandler(orderController.createOrder),
);
router.get(
  "/orders/:id",
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(orderController.getOrderDetail),
);
router.post(
  "/orders/:id/pay",
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(orderController.payOrder),
);

/* -------------------------------------------------------------------------- */
/* Internal submissions (legacy URLs)                                        */
/* -------------------------------------------------------------------------- */

router.use("/submissions", requireAuth, requireAdmin);

router.post(
  "/submissions/public",
  express.json({ limit: "35mb" }),
  validate({ body: publicSubmissionSchema }),
  asyncHandler(submissionController.createPublicSubmission),
);
router.post(
  "/submissions",
  validate({ body: createSubmissionSchema }),
  asyncHandler(submissionController.createSubmission),
);
router.get(
  "/submissions",
  validate({ query: submissionListQuerySchema }),
  asyncHandler(submissionController.listMySubmissions),
);
router.get(
  "/submissions/:id",
  validate({ params: idParamSchema }),
  asyncHandler(submissionController.getSubmissionDetail),
);

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.post(
  "/uploads/product-images",
  express.json({ limit: "25mb" }),
  validate({ body: uploadAdminProductMediaSchema }),
  asyncHandler(adminCatalogController.uploadAdminProductMedia),
);
adminRouter.post(
  "/uploads/product-preview",
  express.json({ limit: "36mb" }),
  validate({ body: uploadAdminProductPreviewSchema }),
  asyncHandler(adminCatalogController.uploadAdminProductPreview),
);

adminRouter.get(
  "/books",
  validate({ query: adminBookListQuerySchema }),
  asyncHandler(adminCatalogController.listAdminBooks),
);
adminRouter.patch(
  "/books/bulk-discount",
  validate({ body: bulkDiscountBooksSchema }),
  asyncHandler(adminCatalogController.bulkDiscountBooks),
);
adminRouter.get(
  "/books/:id",
  validate({ params: idParamSchema }),
  asyncHandler(adminCatalogController.getAdminBook),
);
adminRouter.post(
  "/books",
  validate({ body: createBookSchema }),
  asyncHandler(adminCatalogController.createBook),
);
adminRouter.patch(
  "/books/:id",
  validate({ params: idParamSchema, body: updateBookSchema }),
  asyncHandler(adminCatalogController.updateBook),
);
adminRouter.patch(
  "/books/:id/status",
  validate({ params: idParamSchema, body: updateBookStatusSchema }),
  asyncHandler(adminCatalogController.updateBookStatus),
);
adminRouter.delete(
  "/books/:id",
  validate({ params: idParamSchema }),
  asyncHandler(adminCatalogController.deleteBook),
);

adminRouter.get(
  "/categories",
  asyncHandler(categoryController.listAdminCategories),
);
adminRouter.post(
  "/categories",
  validate({ body: categoryPayloadSchema }),
  asyncHandler(categoryController.createCategory),
);
adminRouter.post(
  "/categories/bulk-delete",
  validate({ body: bulkDeleteCategoriesSchema }),
  asyncHandler(categoryController.bulkDeleteCategories),
);
adminRouter.patch(
  "/categories/:id",
  validate({ params: idParamSchema, body: updateCategorySchema }),
  asyncHandler(categoryController.updateCategory),
);
adminRouter.delete(
  "/categories/:id",
  validate({ params: idParamSchema }),
  asyncHandler(categoryController.deleteCategory),
);

adminRouter.get(
  "/orders",
  validate({ query: adminOrderListQuerySchema }),
  asyncHandler(adminOrderController.listAdminOrders),
);
adminRouter.get(
  "/orders/:id",
  validate({ params: idParamSchema }),
  asyncHandler(adminOrderController.getAdminOrder),
);

adminRouter.get("/dashboard/stats", asyncHandler(adminOrderController.getAdminStats));

adminRouter.get("/submissions/stream", submissionController.streamAdminSubmissions);
adminRouter.get(
  "/submissions",
  validate({ query: submissionListQuerySchema }),
  asyncHandler(submissionController.listAdminSubmissions),
);
adminRouter.get(
  "/submissions/:id",
  validate({ params: idParamSchema }),
  asyncHandler(submissionController.getSubmissionDetail),
);
adminRouter.patch(
  "/submissions/:id/status",
  validate({ params: idParamSchema, body: updateSubmissionStatusSchema }),
  asyncHandler(submissionController.updateSubmissionStatus),
);

router.use("/admin", adminRouter);

export default router;
