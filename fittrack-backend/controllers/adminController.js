import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Seance from "../models/Seance.js";
import Programme from "../models/Programme.js";
import Objectif from "../models/Objectif.js";
import connectDB from "../config/db.js";
import { ensureDefaultAdmin } from "../utils/ensureDefaultAdmin.js";

const publicAdmin = (admin) => ({
  id: admin._id,
  username: admin.username,
  mustChangePassword: admin.mustChangePassword,
});

export const adminLogin = async (req, res) => {
  try {
    await connectDB();
    await ensureDefaultAdmin();

    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string") {
      return res.status(400).json({ message: "Nom d’utilisateur et mot de passe requis." });
    }

    const admin = await User.findOne({ username: username.trim().toLowerCase(), role: "admin" });
    if (!admin || !(await admin.comparePassword(password))) {
      return res.status(401).json({ message: "Identifiants administrateur incorrects." });
    }

    const token = jwt.sign(
      { userId: admin._id.toString() },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" },
    );

    return res.status(200).json({ token, admin: publicAdmin(admin) });
  } catch (error) {
    console.error("Admin login failed:", error.message);
    return res.status(503).json({ message: "Connexion administrateur indisponible." });
  }
};

export const changeAdminPassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ message: "Les deux mots de passe sont requis." });
  }
  if (newPassword.length < 12) {
    return res.status(400).json({ message: "Le nouveau mot de passe doit contenir au moins 12 caractères." });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ message: "Choisis un mot de passe différent du mot de passe actuel." });
  }

  try {
    if (!(await req.admin.comparePassword(currentPassword))) {
      return res.status(401).json({ message: "Le mot de passe actuel est incorrect." });
    }

    req.admin.motDePasse = newPassword;
    req.admin.mustChangePassword = false;
    await req.admin.save();
    return res.status(200).json({ message: "Mot de passe administrateur modifié." });
  } catch (error) {
    console.error("Admin password update failed:", error.message);
    return res.status(500).json({ message: "Impossible de modifier le mot de passe." });
  }
};

export const getAdminStats = async (_req, res) => {
  try {
    await connectDB();
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const memberFilter = { role: { $ne: "admin" } };

    const [totalUsers, newUsersLast7Days, validatedSessions, activePrograms, activeGoals, recentUsers] =
      await Promise.all([
        User.countDocuments(memberFilter),
        User.countDocuments({ ...memberFilter, createdAt: { $gte: sevenDaysAgo } }),
        Seance.countDocuments({ statut: "validee" }),
        Programme.countDocuments({ actif: true }),
        Objectif.countDocuments({ statut: "en_cours" }),
        User.find(memberFilter)
          .select("nom prenom email telephone createdAt")
          .sort({ createdAt: -1 })
          .limit(6)
          .lean(),
      ]);

    const registrationTrend = await Promise.all(
      Array.from({ length: 7 }, async (_, index) => {
        const start = new Date(now);
        start.setUTCHours(0, 0, 0, 0);
        start.setUTCDate(start.getUTCDate() - (6 - index));
        const end = new Date(start);
        end.setUTCDate(end.getUTCDate() + 1);
        const count = await User.countDocuments({
          ...memberFilter,
          createdAt: { $gte: start, $lt: end },
        });
        return { date: start.toISOString().slice(0, 10), count };
      }),
    );

    return res.status(200).json({
      totalUsers,
      newUsersLast7Days,
      validatedSessions,
      activePrograms,
      activeGoals,
      registrationTrend,
      recentUsers,
    });
  } catch (error) {
    console.error("Admin stats failed:", error.message);
    return res.status(500).json({ message: "Impossible de charger les statistiques." });
  }
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const listAdminUsers = async (req, res) => {
  try {
    await connectDB();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const filter = { role: { $ne: "admin" } };

    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { nom: pattern },
        { prenom: pattern },
        { email: pattern },
        { telephone: pattern },
      ];
    }

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select("nom prenom email telephone createdAt poids taille")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return res.status(200).json({
      users,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error("Admin user listing failed:", error.message);
    return res.status(500).json({ message: "Impossible de charger les utilisateurs." });
  }
};
