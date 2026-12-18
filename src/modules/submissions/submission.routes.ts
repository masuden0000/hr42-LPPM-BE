import { Router } from "express";

import { asyncHandler } from "../../core/http/async-handler";
import { idParamSchema } from "../../core/http/validation";
import { requireAdmin, requireAuth } from "../../core/middleware/auth";
import { validate } from "../../core/middleware/validate";
import * as submissionController from "./submission.controller";
import {
  createSubmissionSchema,
  publicSubmissionSchema,
  signPublicSubmissionUploadSchema,
  submissionListQuerySchema,
  updateSubmissionStatusSchema,
} from "./submission.schema";

export const publicSubmissionsRouter = Router();

publicSubmissionsRouter.post(
  "/public/sign-upload",
  validate({ body: signPublicSubmissionUploadSchema }),
  asyncHandler(submissionController.signPublicSubmissionUpload),
);

publicSubmissionsRouter.post(
  "/public",
  validate({ body: publicSubmissionSchema }),
  asyncHandler(submissionController.createPublicSubmission),
);

publicSubmissionsRouter.use(requireAuth, requireAdmin);
publicSubmissionsRouter.post(
  "/",
  validate({ body: createSubmissionSchema }),
  asyncHandler(submissionController.createSubmission),
);
publicSubmissionsRouter.get(
  "/",
  validate({ query: submissionListQuerySchema }),
  asyncHandler(submissionController.listMySubmissions),
);
publicSubmissionsRouter.get(
  "/:id",
  validate({ params: idParamSchema }),
  asyncHandler(submissionController.getSubmissionDetail),
);

export const adminSubmissionsRouter = Router();

adminSubmissionsRouter.get("/stream", submissionController.streamAdminSubmissions);
adminSubmissionsRouter.get(
  "/",
  validate({ query: submissionListQuerySchema }),
  asyncHandler(submissionController.listAdminSubmissions),
);
adminSubmissionsRouter.get(
  "/:id",
  validate({ params: idParamSchema }),
  asyncHandler(submissionController.getSubmissionDetail),
);
adminSubmissionsRouter.patch(
  "/:id/status",
  validate({ params: idParamSchema, body: updateSubmissionStatusSchema }),
  asyncHandler(submissionController.updateSubmissionStatus),
);
