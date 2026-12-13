import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const app = initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth(app);
const db = getFirestore(app);

async function run() {
  console.log("Fetching Firebase Auth users...");
  const listUsersResult = await auth.listUsers(1000);
  const authUsers = listUsersResult.users;
  
  console.log("Fetching Firestore users...");
  const usersSnapshot = await db.collection("users").get();
  const firestoreUsers = [];
  usersSnapshot.forEach(doc => {
    firestoreUsers.push({ id: doc.id, ...doc.data() });
  });

  console.log(JSON.stringify({
    authUsers: authUsers.map(u => ({
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      disabled: u.disabled,
      customClaims: u.customClaims
    })),
    firestoreUsers
  }, null, 2));
}

run().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
