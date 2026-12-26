import { initializeApp } from "firebase/app";
import { getMessaging, getToken, onMessage } from "firebase/messaging";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { api } from "./api";

const DEFAULT_WEB_VAPID_KEY =
  "BG9T8CaZN0nTNU2_J8OO0x0YQDdJ4hILTaVB7Gjl6IdWIk2BdjqX56pOPrw6p4L4-tiThzmuGJJahIiPU6whYpE";

const firebaseConfig = {
  apiKey: "AIzaSyB6sENEwUDaPlmkAchnUfi1byMMjuJTmwg",
  authDomain: "mantenimiento-vehiculos-pro.firebaseapp.com",
  projectId: "mantenimiento-vehiculos-pro",
  storageBucket: "mantenimiento-vehiculos-pro.firebasestorage.app",
  messagingSenderId: "88453754134",
  appId: "1:88453754134:web:03e027e576e02895d47437"
};

const app = initializeApp(firebaseConfig);
let messaging = null;
let nativeListenersInitialized = false;
let webForegroundListenerInitialized = false;
let activeUserId = null;

// En navegador web inicializamos Firebase Messaging (en APK nativo usamos @capacitor/push-notifications)
if (!Capacitor.isNativePlatform()) {
  try {
    messaging = getMessaging(app);
  } catch (e) {
    console.warn("FCM web messaging no está disponible en este navegador:", e.message);
  }
}

const emitForegroundPush = (title, body) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vehiculospro:push', {
      detail: {
        title: title || 'Alerta de VehículosPro',
        body: body || ''
      }
    }));
  }
};

const registerNativePushNotifications = async (userId) => {
  activeUserId = userId;

  try {
    // Crear canal de alta prioridad en Android para que las alertas suenen y aparezcan como banner
    if (Capacitor.getPlatform() === 'android') {
      await PushNotifications.createChannel({
        id: 'vehiculospro_alerts',
        name: 'Alertas VehículosPro',
        description: 'Notificaciones de mantenimientos, incidentes y vencimientos de documentos',
        importance: 5,
        visibility: 1,
        vibration: true
      }).catch(() => {});
    }

    if (!nativeListenersInitialized) {
      nativeListenersInitialized = true;

      await PushNotifications.addListener('registration', async (token) => {
        if (token?.value && activeUserId) {
          try {
            await api.actualizarFcmToken(activeUserId, token.value);
            localStorage.setItem('vehiculospro_fcm_token', token.value);
            console.log("FCM Nativo registrado correctamente en el servidor.");
          } catch (err) {
            console.error("Error enviando token FCM nativo al backend:", err);
          }
        }
      });

      await PushNotifications.addListener('registrationError', (err) => {
        console.error("Error en registro FCM nativo:", err);
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        emitForegroundPush(notification?.title, notification?.body);
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        console.log("Usuario tocó notificación push:", action?.notification?.title);
      });
    }

    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
      permStatus = await PushNotifications.requestPermissions();
    }

    if (permStatus.receive === 'granted') {
      await PushNotifications.register();
    } else {
      console.warn("Permiso de notificaciones push no concedido en el dispositivo.");
    }
  } catch (e) {
    console.error("Error configurando notificaciones push nativas:", e);
  }
};

const registerWebPushNotifications = async (userId) => {
  if (!messaging || typeof Notification === 'undefined') return;

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    let swRegistration = undefined;
    if ('serviceWorker' in navigator) {
      swRegistration = await navigator.serviceWorker
        .register('/firebase-messaging-sw.js')
        .catch(() => undefined);
    }

    const vapidKey =
      import.meta.env.VITE_FIREBASE_VAPID_KEY ||
      localStorage.getItem('vehiculospro_vapid_key') ||
      DEFAULT_WEB_VAPID_KEY;

    const tokenOptions = {};
    if (swRegistration) tokenOptions.serviceWorkerRegistration = swRegistration;
    if (vapidKey) tokenOptions.vapidKey = vapidKey;

    const token = await getToken(messaging, Object.keys(tokenOptions).length > 0 ? tokenOptions : undefined)
      .catch(() => {
        console.warn(
          "Web Push requiere clave VAPID (Firebase Console -> Configuración del Proyecto -> Cloud Messaging -> Certificados Push Web)."
        );
        return null;
      });

    if (token) {
      await api.actualizarFcmToken(userId, token);
      localStorage.setItem('vehiculospro_fcm_token', token);
      console.log("FCM Web Token registrado correctamente en el servidor.");
    }

    if (!webForegroundListenerInitialized) {
      webForegroundListenerInitialized = true;
      onMessage(messaging, (payload) => {
        emitForegroundPush(payload?.notification?.title, payload?.notification?.body);
      });
    }
  } catch (e) {
    console.error("Error al configurar notificaciones push en la web:", e);
  }
};

export const requestNotificationPermission = async (userId, userRole) => {
  if (!userId) return;
  // Mantener compatibilidad con parámetro userRole (el backend filtra destinatarios según rol)
  void userRole;

  if (Capacitor.isNativePlatform()) {
    await registerNativePushNotifications(userId);
  } else {
    await registerWebPushNotifications(userId);
  }
};

export const onMessageListener = () =>
  new Promise((resolve) => {
    if (!messaging) return;
    onMessage(messaging, (payload) => {
      resolve(payload);
    });
  });
