import { db, getMessagingInstance } from "../lib/firebase.js";
import { getToken } from "firebase/messaging";
import { doc, setDoc, arrayUnion } from "firebase/firestore";

export const VAPID_KEY = "BPf-GV3hSKwd1PQFjThuhf2sB7juEMN6pDo58oPduGUHgdXIU9uEqVprOtZS8CHDvBwz_Uq3OfmUMJdSWeLZzuE";

/**
 * Detecta si el dispositivo es un iPhone, iPad o iPod Touch.
 */
export const isIOSDevice = () => {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
};

/**
 * Detecta si la aplicación se ejecuta como PWA instalada en pantalla completa.
 */
export const isStandaloneMode = () => {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true ||
    (typeof document !== "undefined" && Boolean(document.referrer && document.referrer.includes("android-app://")))
  );
};

/**
 * Diagnóstico exhaustivo de compatibilidad técnica sin basarse en supuestos de versiones.
 */
export const getDeviceCapabilities = () => {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      supported: false,
      status: "unsupported",
      isIOS: false,
      isStandalone: false,
      permission: "unsupported",
      reason: "Entorno no compatible con navegador web."
    };
  }

  const isIOS = isIOSDevice();
  const isStandalone = isStandaloneMode();
  const hasNotification = "Notification" in window;
  const hasServiceWorker = "serviceWorker" in navigator;
  const hasPushManager = "PushManager" in window;

  // En iPhone / iPad fuera de PWA (en Safari u otro navegador en pestaña)
  if (isIOS && !isStandalone) {
    return {
      supported: false,
      status: "ios_pwa_required",
      isIOS,
      isStandalone,
      hasNotification,
      hasServiceWorker,
      hasPushManager,
      permission: hasNotification ? Notification.permission : "unsupported",
      reason: "En iPhone/iPad las notificaciones requieren que la aplicación esté añadida a la pantalla de inicio desde Safari."
    };
  }

  // Si falta cualquiera de las APIs Web Push requeridas
  if (!hasNotification || !hasServiceWorker || !hasPushManager) {
    return {
      supported: false,
      status: "unsupported",
      isIOS,
      isStandalone,
      hasNotification,
      hasServiceWorker,
      hasPushManager,
      permission: hasNotification ? Notification.permission : "unsupported",
      reason: "Este dispositivo o navegador no cuenta con la tecnología Web Push necesaria para recibir alertas en segundo plano."
    };
  }

  return {
    supported: true,
    status: "supported",
    isIOS,
    isStandalone,
    hasNotification: true,
    hasServiceWorker: true,
    hasPushManager: true,
    permission: Notification.permission
  };
};

/**
 * Diagnóstico integral considerando el estado del usuario en Firestore.
 * El estado "active" (Activadas) REQUIERE OBLIGATORIAMENTE:
 * 1. Dispositivo y navegador compatibles con Web Push.
 * 2. Permiso concedido en el sistema ('granted').
 * 3. Token FCM efectivamente registrado en Firestore para esta cuenta (no localStorage).
 */
export const getNotificationDiagnostics = (userEmail, userData) => {
  const caps = getDeviceCapabilities();
  if (!caps.supported) {
    return {
      supported: false,
      status: caps.status, // 'ios_pwa_required' | 'unsupported'
      isIOS: caps.isIOS,
      isStandalone: caps.isStandalone,
      permission: caps.permission,
      reason: caps.reason,
      hasTokenInFirestore: false
    };
  }

  const permission = caps.permission; // 'default' | 'granted' | 'denied'

  if (permission === "denied") {
    return {
      supported: true,
      status: "blocked",
      isIOS: caps.isIOS,
      isStandalone: caps.isStandalone,
      permission: "denied",
      hasTokenInFirestore: false
    };
  }

  // Verificar presencia real del token en el documento Firestore del usuario
  const tokens = Array.isArray(userData?.fcmTokens) ? userData.fcmTokens.filter(Boolean) : [];
  const hasTokenInFirestore = tokens.length > 0;

  // Estado "Activadas" ÚNICAMENTE si hay permiso y token registrado en Firestore
  if (permission === "granted" && hasTokenInFirestore) {
    return {
      supported: true,
      status: "active",
      isIOS: caps.isIOS,
      isStandalone: caps.isStandalone,
      permission: "granted",
      hasTokenInFirestore: true
    };
  }

  // Si el permiso está concedido pero falta token en Firestore, o si el permiso es 'default'
  return {
    supported: true,
    status: "pending",
    isIOS: caps.isIOS,
    isStandalone: caps.isStandalone,
    permission,
    hasTokenInFirestore
  };
};

/**
 * Comprueba si las notificaciones están plenamente configuradas para esta cuenta.
 * NO usa localStorage como prueba definitiva; verifica que Firestore tenga el token.
 */
export const isNotificationConfigured = (userEmail, userData) => {
  if (!userEmail) return false;
  const diag = getNotificationDiagnostics(userEmail, userData);
  return diag.status === "active";
};

/**
 * Ejecuta la activación de notificaciones respetando el gesto del usuario.
 * @param {string} userEmail Correo de la cuenta autenticada.
 * @param {Promise<NotificationPermission>} permissionPromise Promesa iniciada de forma sincrónica en el clic del botón.
 */
export const executePushActivation = async (userEmail, permissionPromise) => {
  if (!userEmail) {
    return { success: false, error: "No hay sesión de usuario activa." };
  }

  const caps = getDeviceCapabilities();
  if (!caps.supported) {
    return {
      success: false,
      status: caps.status,
      error: caps.reason
    };
  }

  try {
    // 1. Esperar la respuesta del permiso iniciado inmediatamente en el clic
    const permission = await permissionPromise;
    if (permission !== "granted") {
      return {
        success: false,
        permission,
        status: permission === "denied" ? "blocked" : "pending",
        error: permission === "denied"
          ? "El permiso de notificaciones fue bloqueado en este navegador."
          : "El permiso no fue concedido."
      };
    }

    // 2. Obtener instancia de Firebase Messaging
    let msg;
    try {
      msg = await getMessagingInstance();
    } catch (msgErr) {
      console.error("[FCM Setup Error]:", msgErr);
      throw new Error("No se pudo conectar con el servicio Firebase Messaging.");
    }

    if (!msg) {
      throw new Error("Firebase Messaging no está disponible en este dispositivo o navegador.");
    }

    // 3. Service Worker
    let registration;
    try {
      registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        registration = await navigator.serviceWorker.ready;
      }
    } catch (swErr) {
      console.error("[Service Worker Error]:", swErr);
      throw new Error("Error al inicializar el Service Worker en segundo plano.");
    }

    // 4. Obtener token con la VAPID Key
    let token;
    try {
      token = await getToken(msg, {
        serviceWorkerRegistration: registration,
        vapidKey: VAPID_KEY
      });
    } catch (tokenErr) {
      console.error("[FCM Token Error]:", tokenErr);
      const msgStr = (tokenErr && tokenErr.message) || "";
      if (msgStr.includes("network") || msgStr.includes("offline")) {
        throw new Error("Error de conexión a internet al solicitar el token FCM.");
      }
      throw new Error(`Fallo al generar el token FCM: ${msgStr || "error de servicio"}`);
    }

    if (!token) {
      throw new Error("Firebase no devolvió un token de registro válido.");
    }

    // 5. Guardar en Firestore para este usuario específico
    const cleanEmail = userEmail.toLowerCase().trim();
    try {
      const userRef = doc(db, "users", cleanEmail);
      await setDoc(userRef, {
        fcmTokens: arrayUnion(token),
        notificationsEnabled: true,
        lastFcmRegistration: new Date().toISOString()
      }, { merge: true });
    } catch (fsErr) {
      console.error("[Firestore Token Save Error]:", fsErr);
      throw new Error("No se pudo guardar el token en la base de datos de Firestore. Comprueba la conexión.");
    }

    console.log("[FCM Push Activation] Token registrado con éxito en Firestore para:", cleanEmail);
    return {
      success: true,
      permission: "granted",
      status: "active",
      token
    };
  } catch (err) {
    console.error("[Push Activation Execution Error]:", err);
    return {
      success: false,
      error: err.message || "Error al completar la activación de notificaciones."
    };
  }
};

/**
 * Sincroniza silenciosamente el token FCM en Firestore SOLO si el permiso ya está concedido.
 * NUNCA invoca requestPermission() automáticamente.
 */
export const syncTokenIfGranted = async (userEmail) => {
  if (!userEmail || typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return; // NUNCA solicitar permiso aquí

  try {
    const caps = getDeviceCapabilities();
    if (!caps.supported) return;

    const cleanEmail = userEmail.toLowerCase().trim();
    const msg = await getMessagingInstance();
    if (!msg) return;

    let registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      registration = await navigator.serviceWorker.ready;
    }

    const token = await getToken(msg, {
      serviceWorkerRegistration: registration,
      vapidKey: VAPID_KEY
    });

    if (token) {
      const userRef = doc(db, "users", cleanEmail);
      await setDoc(userRef, {
        fcmTokens: arrayUnion(token),
        notificationsEnabled: true,
        lastFcmSync: new Date().toISOString()
      }, { merge: true });
    }
  } catch (e) {
    console.warn("[FCM Sync Warning]:", e);
  }
};

/**
 * Inicialización no intrusiva de utilidades de notificación.
 * NUNCA solicita permiso de forma automática.
 */
export const initNotifications = () => {
  // No-op: no solicitar permisos automáticamente
};

export const playNotificationSound = () => {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.frequency.value = 600; // Hz
    oscillator.type = 'sine';
    
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.4);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.4);
  } catch (err) {
    console.log('Audio error:', err);
  }
};

export const vibrateDevice = (pattern = [200, 100, 200]) => {
  if (navigator.vibrate) {
    navigator.vibrate(pattern);
  }
};

export const showNotification = (title, options) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, options);
    playNotificationSound();
  }
};

export const updateAppBadge = (count) => {
  if ('setAppBadge' in navigator && typeof navigator.setAppBadge === 'function') {
    if (count > 0) {
      navigator.setAppBadge(count).catch(console.error);
    } else {
      if ('clearAppBadge' in navigator && typeof navigator.clearAppBadge === 'function') {
        navigator.clearAppBadge().catch(console.error);
      }
    }
  }
};
