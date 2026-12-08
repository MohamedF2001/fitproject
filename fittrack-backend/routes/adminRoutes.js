import express from "express";
import {
  adminLogin,
  changeAdminPassword,
  getAdminStats,
  listAdminUsers,
} from "../controllers/adminController.js";
import verifyToken from "../middlewares/auth.js";
import { adminOnly } from "../middlewares/adminOnly.js";

const router = express.Router();

router.post("/login", adminLogin);
router.post("/password", verifyToken, adminOnly({ allowPasswordChange: true }), changeAdminPassword);
router.get("/stats", verifyToken, adminOnly(), getAdminStats);
router.get("/users", verifyToken, adminOnly(), listAdminUsers);

export default router;
