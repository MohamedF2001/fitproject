import User from "../models/User.js";

const DEFAULT_ADMIN_USERNAME = "admin";
const DEFAULT_ADMIN_EMAIL = "admin@fittrack.local";

export const ensureDefaultAdmin = async () => {
  await User.init();

  const existing = await User.findOne({ username: DEFAULT_ADMIN_USERNAME });
  if (existing) {
    if (existing.role !== "admin") {
      throw new Error("Le compte username=admin existe sans rôle administrateur.");
    }
    return existing;
  }

  const emailCollision = await User.findOne({ email: DEFAULT_ADMIN_EMAIL });
  if (emailCollision) {
    throw new Error(`${DEFAULT_ADMIN_EMAIL} est déjà utilisé par un compte non administrateur.`);
  }

  // L’utilisateur est créé une seule fois. Le hook pre-save de User hache « admin »;
  // le changement obligatoire du mot de passe est imposé par l’API avant tout accès admin.
  const admin = new User({
    username: DEFAULT_ADMIN_USERNAME,
    email: DEFAULT_ADMIN_EMAIL,
    nom: "Administrateur FitTrack",
    motDePasse: "admin",
    role: "admin",
    mustChangePassword: true,
  });

  try {
    await admin.save({ validateBeforeSave: false });
  } catch (error) {
    if (error?.code === 11000) {
      const concurrentAdmin = await User.findOne({ username: DEFAULT_ADMIN_USERNAME });
      if (concurrentAdmin?.role === "admin") return concurrentAdmin;
    }
    throw error;
  }

  console.log("✅ Compte administrateur initial créé; changement du mot de passe requis");
  return admin;
};
