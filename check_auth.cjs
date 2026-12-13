require("dotenv").config();
const { initializeApp, cert } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const adminApp = initializeApp({
  credential: cert(serviceAccount)
});

async function checkEmails() {
  const auth = getAuth(adminApp);
  const emails = ["elvisvacu@gmail.com", "elvisvacu@gmail.con"];
  
  for (const email of emails) {
    try {
      const userRecord = await auth.getUserByEmail(email);
      console.log("Found: " + userRecord.email);
    } catch (e) {
      console.log("Not found: " + email);
    }
  }
}
checkEmails().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
