import express, { Router } from "express";

import { asyncHandler } from "../../core/http/async-handler";
import { idParamSchema } from "../../core/http/validation";
import { validate } from "../../core/middleware/validate";
import * as adminCatalogController from "./admin-catalog.controller";
import * as adminCategoryController from "./admin-category.controller";
import * as adminStatsController from "./admin-stats.controller";
import {
  adminBookListQuerySchema,
  bulkDeleteCategoriesSchema,
  bulkDiscountBooksSchema,
  categoryPayloadSchema,
  createBookSchema,
  updateBookSchema,
  updateBookStatusSchema,
  updateCategorySchema,
  uploadAdminProductMediaSchema,
  uploadAdminProductPreviewSchema,
} from "./admin.schema";

export const adminRouter = Router();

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
  asyncHandler(adminCategoryController.listAdminCategories),
);
adminRouter.post(
  "/categories",
  validate({ body: categoryPayloadSchema }),
  asyncHandler(adminCategoryController.createCategory),
);
adminRouter.post(
  "/categories/bulk-delete",
  validate({ body: bulkDeleteCategoriesSchema }),
  asyncHandler(adminCategoryController.bulkDeleteCategories),
);
adminRouter.patch(
  "/categories/:id",
  validate({ params: idParamSchema, body: updateCategorySchema }),
  asyncHandler(adminCategoryController.updateCategory),
);
adminRouter.delete(
  "/categories/:id",
  validate({ params: idParamSchema }),
  asyncHandler(adminCategoryController.deleteCategory),
);

adminRouter.get("/dashboard/stats", asyncHandler(adminStatsController.getAdminStats));
