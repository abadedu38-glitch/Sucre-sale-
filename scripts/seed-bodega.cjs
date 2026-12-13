const { initializeApp, cert } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");

const serviceAccountStr = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!serviceAccountStr) {
  console.error("FIREBASE_SERVICE_ACCOUNT not configured");
  process.exit(1);
}

const serviceAccount = JSON.parse(serviceAccountStr);
const app = initializeApp({
  credential: cert(serviceAccount)
});

const auth = getAuth(app);
const db = getFirestore(app);

async function main() {
  const email = "bodega@sucresale.com";
  const password = "Bodega123456!";

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    console.log("User already exists in Auth:", userRecord.uid);
    await auth.updateUser(userRecord.uid, { password });
    console.log("Updated password for", email);
  } catch (err) {
    if (err.code === "auth/user-not-found") {
      userRecord = await auth.createUser({
        email,
        password,
        displayName: "Usuario Bodega",
      });
      console.log("Created user in Auth:", userRecord.uid);
    } else {
      throw err;
    }
  }

  // Ensure Firestore document
  await db.collection("users").doc(email).set({
    email,
    role: "bodega",
    name: "Usuario Bodega",
    status: "Activo",
    areas: [],
    createdAt: new Date().toISOString()
  }, { merge: true });

  console.log("Successfully set Firestore user record for bodega@sucresale.com with role 'bodega'!");
  process.exit(0);
}

main().catch(err => {
  console.error("Error seeding bodega user:", err);
  process.exit(1);
});
