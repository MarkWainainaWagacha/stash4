import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCvrdDSnPVu7oxaRzXwr2MkHpz3GBMtG9A',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'pakakumi-1b0ff.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'pakakumi-1b0ff',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'pakakumi-1b0ff.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '250523094150',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:250523094150:web:f5b0a21ef4eef640251507',
};

const app = initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app);

if (import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
