import type { UserRole } from "../constants";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        nama: string;
        email: string;
        role: UserRole;
      };
    }
  }
}

export {};
