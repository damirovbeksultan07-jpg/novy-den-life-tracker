const config = window.NEW_DAY_FIREBASE_CONFIG || {};
const required = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
const configured = required.every(key => typeof config[key] === "string" && config[key].trim() && !config[key].includes("PASTE_"));
const emit = detail => queueMicrotask(() => window.dispatchEvent(new CustomEvent("newdayfirebase-ready", { detail })));

if (!configured) {
  queueMicrotask(() => emit({ enabled: false, configured: false }));
} else {
  try {
    const version = "13.4.0";
    const [appSdk, authSdk, databaseSdk] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${version}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${version}/firebase-database.js`)
    ]);
    const app = appSdk.initializeApp(config);
    const auth = authSdk.getAuth(app);
    await authSdk.setPersistence(auth, authSdk.browserLocalPersistence);
    await auth.authStateReady();
    const database = databaseSdk.getDatabase(app);
    const pathFor = uid => databaseSdk.ref(database, `users/${uid}/appState`);
    const api = {
      auth,
      onAuthStateChanged: callback => authSdk.onAuthStateChanged(auth, callback),
      currentUser: () => auth.currentUser,
      loadState: async uid => {
        const snapshot = await databaseSdk.get(pathFor(uid));
        return snapshot.exists() ? snapshot.val() : null;
      },
      saveState: async (uid, state) => databaseSdk.set(pathFor(uid), JSON.parse(JSON.stringify(state))),
      signOut: () => authSdk.signOut(auth),
      signInGoogle: async () => {
        const provider = new authSdk.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) return authSdk.signInWithRedirect(auth, provider);
        return authSdk.signInWithPopup(auth, provider);
      },
      signInEmail: (email, password) => authSdk.signInWithEmailAndPassword(auth, email, password),
      createEmailAccount: (email, password) => authSdk.createUserWithEmailAndPassword(auth, email, password),
      resetPassword: email => authSdk.sendPasswordResetEmail(auth, email)
    };
    window.NewDayFirebase = api;
    emit({ enabled: true, configured: true, api });
  } catch (error) {
    console.error("Firebase setup error", error);
    emit({ enabled: false, configured: true, error });
  }
}

const errorText = code => ({
  "auth/invalid-email": "Проверь адрес электронной почты.",
  "auth/invalid-credential": "Почта или пароль не подходят.",
  "auth/account-exists-with-different-credential": "Эта почта уже привязана к другому способу входа. Войди тем способом, которым регистрировался(ась).",
  "auth/email-already-in-use": "Аккаунт с этой почтой уже есть. Войди или выбери Google.",
  "auth/weak-password": "Придумай пароль не короче 6 символов.",
  "auth/too-many-requests": "Слишком много попыток. Попробуй позже.",
  "auth/popup-closed-by-user": "Окно входа закрыто. Попробуй ещё раз.",
  "auth/unauthorized-domain": "Добавь домен приложения в разрешённые домены Firebase.",
  "auth/network-request-failed": "Нет соединения. Проверь интернет и попробуй ещё раз.",
  "PERMISSION_DENIED": "Правила базы Firebase пока не настроены. Сверь database.rules.json."
}[code] || "Не удалось войти. Проверь настройки аккаунта и попробуй снова.");

const showError = text => {
  const error = document.getElementById("authError");
  if (error) error.textContent = text;
};
const runAuth = async action => {
  const buttons = ["googleAuth", "authSubmit", "authModeToggle", "authReset"];
  buttons.forEach(id => { const button = document.getElementById(id); if (button) button.disabled = true; });
  showError("");
  try { await action(); }
  catch (error) { showError(errorText(error.code || error.message)); }
  finally { buttons.forEach(id => { const button = document.getElementById(id); if (button) button.disabled = false; }); }
};

const authForm = document.getElementById("emailAuth");
let createMode = false;
if (authForm) {
  document.getElementById("googleAuth").addEventListener("click", () => { if (!document.getElementById("cloudConsent").checked) { showError("Отметь согласие на облачное сохранение, чтобы войти."); return; } localStorage.setItem("newDayCloudConsentPending", "yes"); runAuth(() => window.NewDayFirebase?.signInGoogle()); });
  document.getElementById("authModeToggle").addEventListener("click", () => {
    createMode = !createMode;
    document.getElementById("authSubmit").textContent = createMode ? "Создать аккаунт" : "Войти";
    document.getElementById("authModeToggle").textContent = createMode ? "У меня уже есть аккаунт" : "Создать аккаунт по почте";
    document.getElementById("authPassword").autocomplete = createMode ? "new-password" : "current-password";
    showError("");
  });
  authForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!document.getElementById("cloudConsent").checked) { showError("Отметь согласие на облачное сохранение, чтобы войти."); return; }
    localStorage.setItem("newDayCloudConsentPending", "yes");
    event.preventDefault();
    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;
    runAuth(() => createMode ? window.NewDayFirebase?.createEmailAccount(email, password) : window.NewDayFirebase?.signInEmail(email, password));
  });
  document.getElementById("authReset").addEventListener("click", () => {
    const email = document.getElementById("authEmail").value.trim();
    if (!email) { showError("Сначала укажи почту — пришлю ссылку для сброса пароля."); return; }
    runAuth(() => window.NewDayFirebase?.resetPassword(email).then(() => showError("Письмо для сброса пароля отправлено.")));
  });
}
window.addEventListener("newdayfirebase-ready", event => {
  if (event.detail.configured) document.documentElement.classList.add("auth-configured");
  if (event.detail.enabled) {
    document.getElementById("authGate").hidden = false;
    ["googleAuth", "authSubmit", "authModeToggle", "authReset"].forEach(id => {
      document.getElementById(id).disabled = false;
    });
  } else if (event.detail.configured) {
    document.getElementById("authGate").hidden = false;
    showError("Сервис входа не загрузился. Проверь настройки Firebase и интернет.");
  }
});
