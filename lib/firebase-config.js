// firebase-config.js — Firebase project settings for customer sign-in.
// Used by the storefront (index.html) and the admin console (admin.html).
// These values are public by design (they identify the project, they are not a password).
// Project: kavogrid-88c4e (console.firebase.google.com, Kavogrid Google account).
window.PPS_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDNkPTHNIwrIPu2iZ1p6B2U6R1hpsdDTDw",
  authDomain: "kavogrid-88c4e.firebaseapp.com",
  projectId: "kavogrid-88c4e",
  storageBucket: "kavogrid-88c4e.firebasestorage.app",
  messagingSenderId: "928113748397",
  appId: "1:928113748397:web:e8fe6647accecd8fc8d924"
};
// Which sign-in buttons to show. Only list providers that are switched on in
// Firebase → Authentication → Sign-in method. Options: 'google', 'instagram', 'twitter'.
window.PPS_SOCIAL_PROVIDERS = ['google'];
