const fs = require('fs');

// google-services.json (relie l'app à Firebase/FCM pour les push).
// Il n'est pas commité (repo public) : sur les serveurs EAS il arrive par la
// variable d'environnement fichier GOOGLE_SERVICES_JSON, en local on prend le fichier.
module.exports = ({ config }) => {
  // Le fichier local passe en premier : c'est lui qui a servi à calculer l'empreinte de l'APK
  // (la CI l'écrit depuis un secret GitHub avant de publier une OTA).
  const file = fs.existsSync('./google-services.json') ? './google-services.json' : process.env.GOOGLE_SERVICES_JSON ?? null;
  if (file) config.android.googleServicesFile = file;
  return config;
};
