import type { NextFunction, Request, RequestHandler, Response } from "express";

type AsyncRoute<P> = (
  req: Request<P>,
  res: Response,
  next: NextFunction,
) => Promise<unknown> | unknown;

/**
 * Wraps async route handlers so rejected promises always reach the Express error middleware.
 */
export function asyncHandler<P>(handler: AsyncRoute<P>): RequestHandler<P> {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
