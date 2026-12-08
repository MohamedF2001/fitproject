const BREVO_EMAIL_API = "https://api.brevo.com/v3/smtp/email";
const REQUEST_TIMEOUT_MS = 8000;

const escapeHtml = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

const sendBrevoEmail = async ({ recipientEmail, recipientName, subject, textContent, htmlContent, tags }) => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();

  if (!apiKey || !senderEmail || !recipientEmail) {
    console.warn(
      "⚠️ E-mail Brevo non envoyé : configure BREVO_API_KEY et BREVO_SENDER_EMAIL, ainsi que l’adresse de réception concernée."
    );
    return false;
  }

  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "FitTrack";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(BREVO_EMAIL_API, {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": apiKey,
        "content-type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: recipientEmail, ...(recipientName ? { name: recipientName } : {}) }],
        subject,
        textContent,
        htmlContent,
        tags,
      }),
    });

    if (!response.ok) {
      console.error(`❌ Brevo n’a pas accepté la notification d’inscription (HTTP ${response.status}).`);
      return false;
    }

    console.log("✅ E-mail transactionnel accepté par Brevo");
    return true;
  } catch (error) {
    const reason = error.name === "AbortError" ? "délai dépassé" : "erreur réseau";
    console.error(`❌ Échec de la notification Brevo (${reason}); l’inscription reste enregistrée.`);
    return false;
  } finally {
    clearTimeout(timeout);
  }
};

export const sendSignupNotification = async (user) => {
  const recipientEmail = process.env.BREVO_NOTIFY_EMAIL?.trim();
  if (!recipientEmail) {
    console.warn("⚠️ Notification d’inscription non envoyée : configure BREVO_NOTIFY_EMAIL.");
    return false;
  }

  const fullName = [user.prenom, user.nom].filter(Boolean).join(" ") || "Non renseigné";
  const phone = user.telephone || "Non renseigné";
  const createdAt = user.createdAt
    ? new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(new Date(user.createdAt))
    : new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date());

  return sendBrevoEmail({
    recipientEmail,
    subject: "Nouvelle inscription FitTrack",
    textContent: [
      "Un nouvel utilisateur vient de s’inscrire sur FitTrack.",
      `Nom : ${fullName}`,
      `E-mail : ${user.email}`,
      `Téléphone : ${phone}`,
      `Date d’inscription : ${createdAt} UTC`,
      `Identifiant utilisateur : ${user._id}`,
    ].join("\n"),
    htmlContent: `<!doctype html><html lang="fr"><body style="font-family:Arial,sans-serif;color:#17211d;line-height:1.6"><h1>Nouvelle inscription FitTrack</h1><p>Un nouvel utilisateur vient de créer un compte.</p><table role="presentation" cellpadding="8" style="border-collapse:collapse"><tr><th align="left">Nom</th><td>${escapeHtml(fullName)}</td></tr><tr><th align="left">E-mail</th><td>${escapeHtml(user.email)}</td></tr><tr><th align="left">Téléphone</th><td>${escapeHtml(phone)}</td></tr><tr><th align="left">Inscription</th><td>${escapeHtml(`${createdAt} UTC`)}</td></tr><tr><th align="left">Identifiant</th><td>${escapeHtml(user._id)}</td></tr></table></body></html>`,
    tags: ["fittrack", "nouvelle-inscription"],
  });
};

export const sendPasswordResetCode = async ({ email, name, code }) => {
  const safeName = escapeHtml(name || "utilisateur FitTrack");
  const safeCode = escapeHtml(code);

  return sendBrevoEmail({
    recipientEmail: email,
    recipientName: name,
    subject: "Ton code de réinitialisation FitTrack",
    textContent: `Bonjour ${name || ""},\n\nTon code de réinitialisation FitTrack est : ${code}\nIl expire dans 10 minutes. Si tu n’as pas demandé cette réinitialisation, ignore ce message.`,
    htmlContent: `<!doctype html><html lang="fr"><body style="font-family:Arial,sans-serif;color:#17211d;line-height:1.6"><h1>Réinitialisation du mot de passe</h1><p>Bonjour ${safeName},</p><p>Utilise le code suivant dans l’application FitTrack :</p><p style="font-size:28px;font-weight:700;letter-spacing:8px">${safeCode}</p><p>Ce code expire dans 10 minutes. Si tu n’as pas demandé cette réinitialisation, ignore cet e-mail.</p></body></html>`,
    tags: ["fittrack", "reinitialisation-mot-de-passe"],
  });
};
