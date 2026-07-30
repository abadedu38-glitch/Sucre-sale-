import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  projectId: "boreal-future-6x4wp",
  appId: "1:898314719303:web:c9c8fd0b5e0d5a2039a162",
  apiKey: "AIzaSyDplbi2oDQted4tK7upvUMPqi20R50X078",
  authDomain: "boreal-future-6x4wp.firebaseapp.com",
  storageBucket: "boreal-future-6x4wp.firebasestorage.app",
  messagingSenderId: "898314719303",
  measurementId: ""
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
