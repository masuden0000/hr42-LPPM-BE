import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodType } from "zod";

import { HttpError } from "../lib/http-error.js";

interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Parses and replaces request input with the validated (and coerced) values.
 * Zod issues are returned as a 422 with a field-by-field list.
 */
export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        // Express 5 exposes query as a getter. Keep the parsed values on this response.
        res.locals.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        req.params = schemas.params.parse(req.params) as Request["params"];
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));
        next(new HttpError(422, "Data tidak valid.", details));
        return;
      }
      next(error);
    }
  };
}
