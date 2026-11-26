import type { NextFunction, Request, Response } from "express";
import { getRequestSession, type AuthInstance } from "../auth.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function createRequireAuth(auth: AuthInstance) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const session = await getRequestSession(auth, req);
      if (!session || !session.user) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      req.authUser = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
      };
      next();
    } catch {
      res.status(401).json({ error: "Authentication required" });
    }
  };
}
