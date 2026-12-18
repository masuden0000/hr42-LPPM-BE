import { Router } from "express";

import { requireAuth } from "../../core/middleware/auth";
import { validate } from "../../core/middleware/validate";
import { asyncHandler } from "../../core/http/async-handler";
import { idParamSchema } from "../../core/http/validation";
import {
  addressPayloadSchema,
  updateAddressSchema,
  updateEmailSchema,
  updatePasswordSchema,
  updateProfileSchema,
} from "./account.schema";
import * as addressController from "./address.controller";
import * as profileController from "./profile.controller";

export const accountRouter = Router();

accountRouter.patch(
  "/profile",
  requireAuth,
  validate({ body: updateProfileSchema }),
  asyncHandler(profileController.updateProfile),
);
accountRouter.patch(
  "/profile/password",
  requireAuth,
  validate({ body: updatePasswordSchema }),
  asyncHandler(profileController.updatePassword),
);
accountRouter.patch(
  "/profile/email",
  requireAuth,
  validate({ body: updateEmailSchema }),
  asyncHandler(profileController.updateEmail),
);

accountRouter.get("/addresses", requireAuth, asyncHandler(addressController.listAddresses));
accountRouter.post(
  "/addresses",
  requireAuth,
  validate({ body: addressPayloadSchema }),
  asyncHandler(addressController.createAddress),
);
accountRouter.patch(
  "/addresses/:id",
  requireAuth,
  validate({ params: idParamSchema, body: updateAddressSchema }),
  asyncHandler(addressController.updateAddress),
);
accountRouter.delete(
  "/addresses/:id",
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(addressController.deleteAddress),
);
