import { Router } from "express";

import { asyncHandler } from "../../core/http/async-handler";
import { idParamSchema } from "../../core/http/validation";
import { validate } from "../../core/middleware/validate";
import * as catalogController from "./catalog.controller";
import { bookListQuerySchema, bookSearchQuerySchema } from "./catalog.schema";
import { searchBooks } from "./semantic-search.service";

export const catalogRouter = Router();

catalogRouter.get(
  "/books",
  validate({ query: bookListQuerySchema }),
  asyncHandler(catalogController.listBooks),
);
catalogRouter.get(
  "/books/search",
  validate({ query: bookSearchQuerySchema }),
  asyncHandler(searchBooks),
);
catalogRouter.get("/book-collections", asyncHandler(catalogController.getBookCollections));
catalogRouter.get(
  "/books/:id",
  validate({ params: idParamSchema }),
  asyncHandler(catalogController.getBookDetail),
);
catalogRouter.get("/categories", asyncHandler(catalogController.listPublicCategories));
