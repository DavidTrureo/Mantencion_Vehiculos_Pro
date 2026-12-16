importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyB6sENEwUDaPlmkAchnUfi1byMMjuJTmwg",
  authDomain: "mantenimiento-vehiculos-pro.firebaseapp.com",
  projectId: "mantenimiento-vehiculos-pro",
  storageBucket: "mantenimiento-vehiculos-pro.firebasestorage.app",
  messagingSenderId: "88453754134",
  appId: "1:88453754134:web:03e027e576e02895d47437"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const notificationTitle = payload?.notification?.title || 'Alerta de VehículosPro';
  const notificationOptions = {
    body: payload?.notification?.body || 'Tienes una nueva notificación de tu flota.',
    icon: '/logo.png',
    badge: '/logo.png',
    data: payload?.data || {}
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow('/dashboard');
      return null;
    })
  );
});
