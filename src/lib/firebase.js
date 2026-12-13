import { initializeApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getMessaging, isSupported } from "firebase/messaging";

export const firebaseConfig = {
  apiKey: "AIzaSyAHeQs07eC5ciuBjaQggdsrG5GMsXr2bNw",
  authDomain: "sucre-sale-2ae0f.firebaseapp.com",
  projectId: "sucre-sale-2ae0f",
  storageBucket: "sucre-sale-2ae0f.firebasestorage.app",
  messagingSenderId: "140184597797",
  appId: "1:140184597797:web:5dacd50f2b958cb0bd16cc",
  measurementId: "G-51MPD6F530"
};

const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})
});
export const auth = getAuth(app);

export const getMessagingInstance = async () => {
  try {
    if (await isSupported()) {
      return getMessaging(app);
    }
  } catch (e) {
    console.warn("FCM no está soportado en este entorno:", e);
  }
  return null;
};
