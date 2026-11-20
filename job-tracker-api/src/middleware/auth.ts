import { type Request, type Response, type NextFunction } from "express";
import jwt from "jsonwebtoken";

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const accessToken = req.cookies.accessToken;


  if (!accessToken) {
    return res.status(401).json({ error: "User not found" });
  }
  
  let payload;

  try {
    const secretKey = process.env.JWT_SECRET;
    if (!secretKey)
      return res.status(500).json({
        error: "Something happend on our end, please try again later",
      });

    payload = jwt.verify(accessToken, secretKey);

    if (payload && typeof payload === "object") {
      req.user = payload;
      req.user.accessToken = accessToken;
      req.user.userId = payload.sub;
    } else return res.status(401).json({ error: "Invalid data format" });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.name === "TokenExpiredError" || error.name === "JWTExpired") {
   
        return res.status(401).json({ message: "Token not found" });
      }
    }
    return res.status(404).json({ error: "Invalid Request" });
  }
  next();
}

