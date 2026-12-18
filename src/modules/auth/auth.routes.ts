import { Router } from "express";

import { requireAuth } from "../../core/middleware/auth";
import { validate } from "../../core/middleware/validate";
import { asyncHandler } from "../../core/http/async-handler";
import * as authController from "./auth.controller";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyOtpSchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post("/register", validate({ body: registerSchema }), asyncHandler(authController.register));
authRouter.post("/login", validate({ body: loginSchema }), asyncHandler(authController.login));
authRouter.post(
  "/admin/login",
  validate({ body: loginSchema }),
  asyncHandler(authController.loginAdmin),
);
authRouter.post(
  "/forgot-password",
  validate({ body: forgotPasswordSchema }),
  asyncHandler(authController.requestPasswordReset),
);
authRouter.post(
  "/verify-otp",
  validate({ body: verifyOtpSchema }),
  asyncHandler(authController.verifyOtp),
);
authRouter.post(
  "/reset-password",
  validate({ body: resetPasswordSchema }),
  asyncHandler(authController.resetPassword),
);
authRouter.get("/me", requireAuth, asyncHandler(authController.me));
authRouter.post("/logout", requireAuth, asyncHandler(authController.logout));
