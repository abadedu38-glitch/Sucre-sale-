require("dotenv").config();
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

const adminApp = initializeApp({
  credential: cert(serviceAccount)
});
const db = getFirestore(adminApp);

async function check() {
  const docSnap = await db.collection("users").doc("abadedu38@gmail.com").get();
  if (docSnap.exists) {
    const data = docSnap.data();
    console.log("Status:", data.status);
    console.log("Tokens:", data.fcmTokens ? data.fcmTokens.length : 0);
  } else {
    console.log("No doc");
  }
}
check().catch(console.error);
