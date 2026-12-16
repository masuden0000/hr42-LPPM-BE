import type { NextFunction, Request, RequestHandler, Response } from "express";

type AsyncRoute<P> = (
  req: Request<P>,
  res: Response,
  next: NextFunction,
) => Promise<unknown> | unknown;

/**
 * Express 4 does not forward rejected promises to the error middleware, so
 * every async controller is wrapped with this helper.
 */
export function asyncHandler<P>(handler: AsyncRoute<P>): RequestHandler<P> {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
