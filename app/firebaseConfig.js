// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAgz5YgctJfIUcX_jge81bHbn1KMyAP7-g",
  authDomain: "crossword-battle-arena-82433.firebaseapp.com",
  projectId: "crossword-battle-arena-82433",
  storageBucket: "crossword-battle-arena-82433.firebasestorage.app",
  messagingSenderId: "949948379258",
  appId: "1:949948379258:web:267967d0172cf2d56b4bc3",
  measurementId: "G-HN8NZH5T36"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// Analytics sirf client side me initialize hoga
let analytics = null;
if (typeof window !== "undefined") {
  analytics = getAnalytics(app);
}

export { app, analytics };