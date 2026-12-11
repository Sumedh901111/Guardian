const REQUIRED_FIREBASE_FIELDS = [
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
];

export function firebaseCredentialsFromEnv(env) {
  const missing = REQUIRED_FIREBASE_FIELDS.filter((name) => !env[name]);
  if (missing.length) {
    throw new Error(`Missing Firebase Admin environment variables: ${missing.join(", ")}`);
  }

  return {
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
  };
}
