import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import User from "../models/User.js";
import connectDB from "../config/db.js";
import { sendPasswordResetCode, sendSignupNotification } from "../utils/brevoNotifications.js";

const RESET_CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESET_CODE_COOLDOWN_MS = 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;

const hashPasswordResetCode = (userId, code) => crypto
  .createHmac("sha256", process.env.JWT_SECRET)
  .update(`${userId}:${code}`)
  .digest("hex");

const clearPasswordReset = (user) => {
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.passwordResetAttempts = 0;
  user.passwordResetSentAt = null;
};

export const requestPasswordReset = async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Saisis une adresse e-mail valide." });
  }

  try {
    await connectDB();
    const user = await User.findOne({ email }).select(
      "+passwordResetTokenHash +passwordResetExpiresAt +passwordResetAttempts +passwordResetSentAt",
    );
    if (!user) {
      return res.status(404).json({ message: "Cette adresse e-mail n’existe pas dans la base de données." });
    }

    const now = new Date();
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
    const tokenHash = hashPasswordResetCode(user._id.toString(), code);
    const allowedAfter = new Date(now.getTime() - RESET_CODE_COOLDOWN_MS);
    const resetRequest = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { passwordResetSentAt: null },
          { passwordResetSentAt: { $lte: allowedAfter } },
        ],
      },
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: new Date(now.getTime() + RESET_CODE_LIFETIME_MS),
          passwordResetAttempts: 0,
          passwordResetSentAt: now,
        },
      },
      { new: true },
    );
    if (!resetRequest) {
      return res.status(429).json({ message: "Attends une minute avant de demander un nouveau code." });
    }

    const sent = await sendPasswordResetCode({ email: user.email, name: user.nom, code });
    if (!sent) {
      await User.updateOne(
        { _id: user._id, passwordResetTokenHash: tokenHash },
        { $set: {
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          passwordResetAttempts: 0,
          passwordResetSentAt: null,
        } },
      );
      return res.status(503).json({ message: "L’envoi de l’e-mail a échoué. Réessaie plus tard." });
    }

    return res.status(200).json({ message: "Un code de vérification a été envoyé à cette adresse." });
  } catch (error) {
    console.error("❌ Erreur lors de la demande de réinitialisation :", error.message);
    return res.status(500).json({ message: "Impossible d’envoyer le code pour le moment." });
  }
};

export const resetPassword = async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Saisis une adresse e-mail valide." });
  }
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ message: "Le code doit contenir 6 chiffres." });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ message: "Le nouveau mot de passe doit contenir entre 8 et 128 caractères." });
  }

  try {
    await connectDB();
    const user = await User.findOne({ email }).select(
      "+passwordResetTokenHash +passwordResetExpiresAt +passwordResetAttempts +passwordResetSentAt",
    );
    if (!user) {
      return res.status(404).json({ message: "Cette adresse e-mail n’existe pas dans la base de données." });
    }

    if (!user.passwordResetTokenHash || !user.passwordResetExpiresAt) {
      return res.status(400).json({ message: "Aucun code actif. Demande d’abord un nouveau code." });
    }
    if (user.passwordResetExpiresAt.getTime() <= Date.now()) {
      clearPasswordReset(user);
      await user.save();
      return res.status(400).json({ message: "Le code a expiré. Demande un nouveau code." });
    }
    if (user.passwordResetAttempts >= RESET_CODE_MAX_ATTEMPTS) {
      clearPasswordReset(user);
      await user.save();
      return res.status(429).json({ message: "Trop de tentatives. Demande un nouveau code." });
    }

    const actualHash = Buffer.from(hashPasswordResetCode(user._id.toString(), code), "hex");
    const expectedHash = Buffer.from(user.passwordResetTokenHash, "hex");
    const codeIsValid = actualHash.length === expectedHash.length
      && crypto.timingSafeEqual(actualHash, expectedHash);

    if (!codeIsValid) {
      const attempt = await User.updateOne(
        {
          _id: user._id,
          passwordResetTokenHash: user.passwordResetTokenHash,
          passwordResetExpiresAt: { $gt: new Date() },
          passwordResetAttempts: { $lt: RESET_CODE_MAX_ATTEMPTS },
        },
        { $inc: { passwordResetAttempts: 1 } },
      );
      if (attempt.matchedCount === 0) {
        return res.status(429).json({ message: "Trop de tentatives ou code expiré. Demande un nouveau code." });
      }

      const updatedUser = await User.findById(user._id).select("+passwordResetAttempts +passwordResetTokenHash");
      const attemptsExceeded = updatedUser?.passwordResetTokenHash === user.passwordResetTokenHash
        && updatedUser.passwordResetAttempts >= RESET_CODE_MAX_ATTEMPTS;
      if (attemptsExceeded) {
        await User.updateOne(
          { _id: user._id, passwordResetTokenHash: user.passwordResetTokenHash },
          { $set: {
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
            passwordResetAttempts: 0,
            passwordResetSentAt: null,
          } },
        );
      }
      return res.status(attemptsExceeded ? 429 : 400).json({
        message: attemptsExceeded
          ? "Trop de tentatives. Demande un nouveau code."
          : "Le code saisi est incorrect.",
      });
    }

    const consumedCode = await User.updateOne(
      {
        _id: user._id,
        passwordResetTokenHash: user.passwordResetTokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
        passwordResetAttempts: { $lt: RESET_CODE_MAX_ATTEMPTS },
      },
      { $set: {
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        passwordResetAttempts: 0,
        passwordResetSentAt: null,
      } },
    );
    if (consumedCode.matchedCount === 0) {
      return res.status(400).json({ message: "Le code a expiré ou a déjà été utilisé. Demande un nouveau code." });
    }

    user.motDePasse = newPassword;
    clearPasswordReset(user);
    await user.save();
    return res.status(200).json({ message: "Ton mot de passe a été mis à jour. Tu peux te connecter." });
  } catch (error) {
    console.error("❌ Erreur lors de la réinitialisation du mot de passe :", error.message);
    return res.status(500).json({ message: "Impossible de mettre à jour le mot de passe." });
  }
};

const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN,
  });
};

export const register = async (req, res) => {
  try {
    await connectDB();
    const { email, motDePasse, nom, telephone } = req.body;

    if (!email || !motDePasse || typeof nom !== "string" || !nom.trim() || typeof telephone !== "string" || !telephone.trim()) {
      return res.status(400).json({ message: "❌ Nom, téléphone, email et mot de passe sont obligatoires" });
    }

    const telephoneNettoye = telephone.trim();
    const nombreChiffres = telephoneNettoye.replace(/\D/g, "").length;
    if (telephoneNettoye.length > 25 || nombreChiffres < 7 || nombreChiffres > 15 || !/^\+?[\d\s().-]+$/.test(telephoneNettoye)) {
      return res.status(400).json({ message: "❌ Le numéro de téléphone est invalide" });
    }

    const userExistant = await User.findOne({ email: email.toLowerCase() });
    if (userExistant) {
      return res.status(409).json({ message: "❌ Un compte existe déjà avec cet email" });
    }

    const user = await User.create({ email, motDePasse, nom: nom.trim(), telephone: telephoneNettoye });
    const token = generateToken(user._id);

    await sendSignupNotification(user);

    console.log(`✅ Nouvel utilisateur inscrit : ${user.email}`);
    return res.status(201).json({ message: "✅ Inscription réussie", token, user });
  } catch (error) {
    console.error("❌ Erreur lors de l'inscription :", error.message);
    return res.status(500).json({ message: "❌ Erreur serveur lors de l'inscription", error: error.message });
  }
};

export const login = async (req, res) => {
  try {
    await connectDB();
    const { email, motDePasse } = req.body;

    if (!email || !motDePasse) {
      return res.status(400).json({ message: "❌ Email et mot de passe sont obligatoires" });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(401).json({ message: "❌ Email ou mot de passe incorrect" });
    }

    const motDePasseValide = await user.comparePassword(motDePasse);
    if (!motDePasseValide) {
      return res.status(401).json({ message: "❌ Email ou mot de passe incorrect" });
    }

    const token = generateToken(user._id);

    console.log(`✅ Connexion réussie : ${user.email}`);
    return res.status(200).json({ message: "✅ Connexion réussie", token, user });
  } catch (error) {
    console.error("❌ Erreur lors de la connexion :", error.message);
    return res.status(500).json({ message: "❌ Erreur serveur lors de la connexion", error: error.message });
  }
};

export const getProfile = async (req, res) => {
  try {
    await connectDB();
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: "❌ Utilisateur introuvable" });
    }
    return res.status(200).json(user);
  } catch (error) {
    console.error("❌ Erreur lors de la récupération du profil :", error.message);
    return res.status(500).json({ message: "❌ Erreur serveur", error: error.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    await connectDB();
    const { nom, prenom, telephone, poids, taille } = req.body;

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: "❌ Utilisateur introuvable" });
    }

    const nouveauPoidsFourni = poids !== undefined && poids !== null;
    const poidsAModifie = nouveauPoidsFourni && poids !== user.poids;

    if (nom !== undefined) user.nom = nom;
    if (prenom !== undefined) user.prenom = prenom;
    if (telephone !== undefined) {
      if (typeof telephone !== "string") {
        return res.status(400).json({ message: "❌ Le numéro de téléphone est invalide" });
      }
      const telephoneNettoye = telephone.trim();
      const nombreChiffres = telephoneNettoye.replace(/\D/g, "").length;
      if (telephoneNettoye && (telephoneNettoye.length > 25 || nombreChiffres < 7 || nombreChiffres > 15 || !/^\+?[\d\s().-]+$/.test(telephoneNettoye))) {
        return res.status(400).json({ message: "❌ Le numéro de téléphone est invalide" });
      }
      user.telephone = telephoneNettoye || null;
    }
    if (nouveauPoidsFourni) {
      user.poids = poids;
      if (!user.historiquePoids) {
        user.historiquePoids = [];
      }
      user.historiquePoids.push({ poids, date: new Date() });
    }
    if (taille !== undefined) user.taille = taille;

    await user.save();

    console.log(`✅ Profil mis à jour : ${user.email}`);

    if (poidsAModifie) {
      const { checkGoals } = await import("../utils/goalsChecker.js");
      await checkGoals(user);
    }

    return res.status(200).json({ message: "✅ Profil mis à jour", user });
  } catch (error) {
    console.error("❌ Erreur lors de la mise à jour du profil :", error.message);
    return res.status(500).json({ message: "❌ Erreur serveur", error: error.message });
  }
};
