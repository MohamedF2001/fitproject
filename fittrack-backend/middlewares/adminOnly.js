import User from "../models/User.js";
import connectDB from "../config/db.js";

export const adminOnly = ({ allowPasswordChange = false } = {}) =>
  async (req, res, next) => {
    try {
      await connectDB();
      const admin = await User.findById(req.userId).select(
        "username role mustChangePassword motDePasse",
      );

      if (!admin || admin.role !== "admin") {
        return res.status(403).json({ message: "Accès réservé à l’administrateur." });
      }

      if (admin.mustChangePassword && !allowPasswordChange) {
        return res.status(403).json({
          code: "password_change_required",
          message: "Change le mot de passe initial avant de continuer.",
        });
      }

      req.admin = admin;
      return next();
    } catch (error) {
      console.error("Admin authorization failed:", error.message);
      return res.status(503).json({ message: "Service administrateur indisponible." });
    }
  };
